import assert from "node:assert/strict";
import test from "node:test";
import { applyEdits, compileSampler, parseScene, sceneDigest, serializeScene } from "@revinous/foundry";
import { balance } from "../examples/balance.mjs";

test("a client can change a pivot and clip without touching the master mesh", async () => {
  const original = balance();
  const hinge = original.nodes.find(n => n.id === "hinge");
  const old = compileSampler(original, "rock");
  const clip = original.clips[0];
  const slower = {
    ...clip, durationMs: clip.durationMs * 2,
    tracks: clip.tracks.map(t => ({
      ...t, keys: t.keys.map(k => ({ ...k, timeMs: k.timeMs * 2 })),
    })),
  };
  const pivot = [.015, 0, 0];
  const result = await applyEdits(original, {
    base: await sceneDigest(original),
    edits: [
      { op: "replace", table: "clips", value: slower },
      { op: "replace", table: "nodes", value: { ...hinge, transform: { ...hinge.transform, pivot } } },
    ],
  });
  const edited = parseScene(serializeScene(result.scene));
  const sample = compileSampler(edited, "rock");
  const part = (pose, id) => pose.nodes.find(n => n.id === id);
  const before = old(1500), after = sample(3000);
  assert.deepEqual(part(before,"base"),part(after,"base"));
  assert.deepEqual(part(before,"hinge").local.rotation,part(after,"hinge").local.rotation);
  assert.notDeepEqual(part(before,"weight").worldMatrix,part(after,"weight").worldMatrix);
  assert.deepEqual(edited.meshes,original.meshes);
  assert.deepEqual(edited.materials,original.materials);
  assert.deepEqual(old(1500),before);
  assert.deepEqual(sample(0).nodes,sample(12000).nodes);
});

test("a shared finish can be split for one instance", async () => {
  const source = balance();
  const instance = source.nodes.find(n => n.id === "rivet");
  const brass = source.materials.find(m => m.id === "brass");
  const next = await applyEdits(source, {
    base: await sceneDigest(source),
    edits: [
      { op:"add", table:"materials", value:{ ...brass, id:"polished", roughness:.1 } },
      { op:"replace", table:"nodes", value:{ ...instance, materialId:"polished" } },
    ],
  });
  const stored = parseScene(serializeScene(next.scene));
  const nodes = stored.nodes.filter(n => n.meshId === "stud");
  assert.equal(nodes.length,3);
  assert.equal(nodes.filter(n => n.materialId === "brass").length,2);
  assert.equal(nodes.find(n => n.materialId === "polished").id,"rivet");
  assert.deepEqual(stored.meshes,source.meshes);
});
