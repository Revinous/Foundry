import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  applyEdits, compileSampler, ConflictError, parseScene, SceneError,
  sceneDigest, serializeScene, validateScene,
} from "@revinous/foundry";
import { balance, finishEdit } from "../examples/balance.mjs";

test("canonical storage ignores object key order and retains array order", async () => {
  const scene = balance();
  const reordered = Object.fromEntries(Object.entries(scene).reverse());
  const saved = serializeScene(scene);
  assert.equal(serializeScene(reordered), saved);
  assert.equal(serializeScene(parseScene(saved)), saved);
  assert.equal(await sceneDigest(scene), createHash("sha256").update(saved).digest("hex"));
  scene.nodes.reverse();
  assert.notEqual(serializeScene(scene), saved);
});

test("invalid documents fail closed", () => {
  for (const mutate of [
    s => s.version++, s => s.units = "ft", s => s.up = "Z",
    s => s.nodes[1].id = s.nodes[0].id, s => s.nodes[0].parentId = "missing",
    s => s.nodes[0].parentId = "base", s => s.nodes[4].parentId = "inlay",
    s => s.nodes[0].meshId = "unknown", s => delete s.nodes[0].meshId,
    s => s.nodes[0].materialId = "unknown", s => s.materials[0].metallic = 1.2,
    s => s.materials[1].baseColor[2] = -1, s => s.meshes[0].indices[0] = 9000,
    s => s.meshes[0].indices.pop(), s => s.meshes[0].positions[0] = Infinity,
    s => s.meshes[0].uv = [0,1], s => s.meshes[0].normals = [0,1,0],
    s => s.nodes[0].transform.scale[1] = 0, s => s.nodes[0].transform.rotation = [1,1,0,0],
    s => s.clips[0].durationMs = -10, s => s.clips[0].tracks[0].keys[1].timeMs = 7000,
    s => s.clips[0].tracks[0].nodeId = "ghost", s => s.clips[0].tracks[0].keys.length = 0,
    s => s.clips[0].tracks.push(s.clips[0].tracks[0]), s => s.clips[0].tracks[0].channel = "foo",
    s => s.clips[0].tracks[0].interpolation = "cubic", s => s.extra = "discard me",
  ]) {
    const scene = balance();
    mutate(scene);
    assert.throws(() => validateScene(scene), SceneError, String(mutate));
  }
});

test("transaction resolves references after the last operation", async () => {
  const scene = balance(), base = await sceneDigest(scene);
  const node = scene.nodes[0];
  const edits = [
    { op: "add", table: "nodes", value: { ...node, id: "child", parentId: "new" } },
    { op: "add", table: "nodes", value: { ...node, id: "new" } },
  ];
  const next = await applyEdits(scene, { base, edits });
  assert.equal(next.parent, base);
  assert.equal(next.scene.nodes.at(-2).parentId, "new");
  const remove = id => ({ op: "remove", table: "nodes", id });
  const restored = await applyEdits(next.scene, {base: next.digest, edits: [remove("new"),remove("child")]});
  assert.equal(restored.digest, base);
});

test("rejection never mutates the input or leaves a partial update", async () => {
  const scene = balance(), base = await sceneDigest(scene);
  const change = finishEdit(scene, base, [1,1,0]).edits[0];
  for (const edit of [
    change, { op: "remove", table: "nodes", id: "weight" },
    { op: "remove", table: "meshes", id: "coin" }, { op: "remove", table: "clips", id: "absent" },
    { op: "add", table: "nodes", value: scene.nodes[0] },
    { op: "replace", table: "__proto__", value: scene.nodes[0] },
    { op: "remove", table: "clips", id: "rock", value: null },
  ]) {
    await assert.rejects(applyEdits(scene, {base, edits: [change, edit]}), SceneError);
    assert.equal(await sceneDigest(scene), base);
  }
  await assert.rejects(applyEdits(scene, finishEdit(scene, base, scene.materials[0].baseColor)), /no content change/);
});

test("one finish changes despite identical siblings, reopening preserves motion and rejects replay", async () => {
  const scene = balance();
  scene.materials.push({...scene.materials[0], id: "other"});
  const base = await sceneDigest(scene);
  const change = finishEdit(scene, base, [.03,.7,.34]);
  const next = await applyEdits(scene, change);
  assert.notEqual(next.digest, base);
  const loaded = parseScene(serializeScene(next.scene));
  assert.deepEqual(loaded.meshes, scene.meshes);
  assert.deepEqual(loaded.materials.slice(1), scene.materials.slice(1));
  assert.deepEqual(loaded.materials[0].baseColor, [.03,.7,.34]);
  const sample = compileSampler(loaded, "rock"), original = compileSampler(scene, "rock");
  for (const t of [0,1500,3000,4500,6000]) assert.deepEqual(sample(t),original(t));
  const y = (t,id) => sample(t).nodes.find(n => n.id === id).worldMatrix[13];
  assert.ok(y(4500,"weight") - y(1500,"weight") > .06);
  assert.equal(y(1500,"base"), y(4500,"base"));
  await assert.rejects(applyEdits(loaded, change), ConflictError);
});

test("mutation while hashing cannot change pending edits or base", async () => {
  const source = balance(), base = await sceneDigest(source);
  const request = finishEdit(source, base, [.2,.3,.4]);
  const pending = applyEdits(source, request);
  request.edits[0].value.baseColor[0] = 1;
  source.nodes.length = 0;
  const result = await pending;
  assert.deepEqual(result.scene.materials[0].baseColor, [.2,.3,.4]);
  assert.equal(result.scene.nodes.length, 12);
});

test("hierarchy validation and sampling are iterative", () => {
  const s = balance();
  const transform = s.nodes[4].transform;
  s.nodes = Array.from({length: 10000}, (_, i) => ({
    id: String(i), parentId: i === 9999 ? null : String(i+1), transform,
  }));
  s.clips = [];
  assert.equal(compileSampler(s, null)(0).nodes.length, 10000);
});
