import test from "node:test";
import assert from "node:assert/strict";
import { balance, finishEdit } from "../examples/balance.mjs";
import { sceneDigest, applyEdits, samplePose } from "../dist/index.js";
import { frame } from "../tools/offline/frame.mjs";

test("offline frame freezes the input and uses the same camera across sampled times", async () => {
  const scene = balance();
  const index = scene.nodes.findIndex(n => n.id === "weight");
  scene.nodes[index].name = "private/path";
  const revision = await sceneDigest(scene);
  const options = { clip: "rock", timeMs: 1500, zoom: 1.3, width: 640, height: 400 };
  const pending = frame(scene, revision, options);
  options.timeMs = 4500;
  const first = await pending, next = await frame(scene, revision, options);
  assert.equal(first.revision, revision);
  assert.deepEqual(first.camera, next.camera);
  const part = scene.nodes.slice(0, index).filter(n => n.meshId).length;
  assert.deepEqual(first.parts[part].matrix, samplePose(scene, "rock", 1500).nodes[index].worldMatrix);
  assert.notDeepEqual(first.parts[part].matrix, next.parts[part].matrix);
  assert.ok(!JSON.stringify(first).includes("private/path"));
  scene.meshes[0].positions[0] = 100;
  assert.notDeepEqual(first.parts[0].positions, scene.meshes[0].positions);
  await assert.rejects(frame(scene, revision), /Stale/);
});

test("bad pose, settings or target fail before publishing and leave the model editable", async () => {
  const scene = balance(), revision = await sceneDigest(scene);
  for (const opts of [
    { clip: "missing" }, { timeMs: 75 }, { pitch: NaN }, { width: 0 },
    { path: "outside" }, { emission: [{ nodeId: "absent", rgb: [1, 2, 3] }] },
    { emission: [{ nodeId: "weight", rgb: [1, -1, 0] }] },
  ]) await assert.rejects(frame(scene, revision, opts));
  const lit = await frame(scene, revision, { emission: [{ nodeId: "weight", rgb: [2, 0, 0] }] });
  assert.equal(lit.parts.filter(p => p.emission[0]).length, 1);
  assert.equal(await sceneDigest(scene), revision);
  const changed = await applyEdits(scene, finishEdit(scene, revision, [.1,.2,.3]));
  assert.notEqual(changed.digest, revision);
  await assert.rejects(frame(changed.scene, revision), /Stale/);
});
