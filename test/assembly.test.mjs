import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { PNG } from "pngjs";
import {
  createAssembly, openAssembly, createProduction, openProduction, sceneDigest, exportGLB, importGLB,
} from "@revinous/foundry";
import { balance } from "../examples/balance.mjs";
import { buildModel } from "../viewer/resources.mjs";
import { verify } from "../tools/verify.mjs";
import { frame } from "../tools/offline/frame.mjs";

function stage() {
  return {
    assets: [{ id: "mobile", provenance: "examples/balance.mjs r1", source: balance() }],
    collections: [{ id: "props" }],
    instances: [
      { id: "left", parentId: "rig", assetId: "mobile", clip: "rock",
        transform: { translation: [-1, 0, 0] }, overrides: [{ id: "copper", roughness: .125 }] },
      { id: "right", parentId: "rig", assetId: "mobile", clip: "rock", transform: { translation: [1, 0, 0] } },
      { id: "rig", collection: "props", transform: { translation: [0, 2, 0] } },
    ],
  };
}
function binding(work, id, part, detail) {
  const scene = work.scene(detail);
  const path = work.paths.find(p => p.id === id);
  const node = scene.nodes.find(n => n.id === path.nodes[part]);
  const material = scene.materials.find(m => m.id === node.materialId);
  const mesh = scene.meshes.find(m => m.id === node.meshId);
  return { node, material, mesh };
}
test("two nested animated actors share one mesh, retain a finish override and approve one source update", async () => {
  const input = stage();
  const before = structuredClone(input), work = await createAssembly(input), saved = work.save();
  const scene = work.scene(), first = binding(work, "left", "weight"), second = binding(work, "right", "weight");
  assert.equal(work.catalog[0].source, await sceneDigest(input.assets[0].source));
  assert.equal(work.paths[0].path, "rig/left");
  assert.equal(first.node.meshId, second.node.meshId);
  assert.equal(scene.meshes.length, before.assets[0].source.meshes.length);
  assert.equal(first.material.roughness, .125);
  assert.equal(second.material.roughness, .27);
  const at = t => work.sample(t).nodes.find(n => n.id === first.node.id).worldMatrix;
  assert.notDeepEqual(at(1500), at(0));
  assert.equal(at(0)[12], -1.115);
  assert.ok(at(0)[13] > 2);
  const nextAsset = structuredClone(input.assets[0]);
  nextAsset.provenance = "locally edited r2";
  nextAsset.source.materials[0].metallic = .5;
  nextAsset.source.meshes.find(m => m.id === "coin").positions[0] = .001;
  const review = await work.previewUpdate(nextAsset);
  assert.deepEqual(review.affected, ["left", "right"]);
  assert.notEqual(review.before.source, review.after.source);
  const next = await work.applyUpdate(nextAsset, review);
  assert.equal(next.revision, review.next);
  for (const id of ["left", "right"]) {
    const result = binding(next, id, "weight");
    assert.equal(result.material.roughness, id === "left" ? .125 : .27);
    assert.equal(result.material.metallic, .5);
    assert.equal(result.mesh.positions[0], .001);
  }
  assert.deepEqual(next.paths, work.paths);
  const reopened = await openAssembly(next.save());
  assert.deepEqual(reopened.sample(1500), next.sample(1500));
  assert.equal(reopened.save(), next.save());
  assert.deepEqual(input, before);
  assert.equal(work.save(), saved);
  await assert.rejects(next.applyUpdate(nextAsset, review), /stale/);
  await assert.rejects(work.applyUpdate(nextAsset, { ...review, affected: ["left"] }), /stale/);
  nextAsset.provenance = "different proposal";
  await assert.rejects(work.applyUpdate(nextAsset, review), /stale/);
  const film = await createProduction(scene), newer = await createProduction(next.scene());
  assert.throws(() => newer.compile(film.start()), /revision/);
});

test("visibility inherited from parent, collection and actor survives seeks, editor reopen, Three and GLB", async () => {
  const input = stage();
  input.instances[2].transform.scale = [2, 2, 2];
  input.collections[0].visibility = [{ timeMs: 500, visible: false }, { timeMs: 1000, visible: true }];
  input.instances[2].visibility = [{ timeMs: 750, visible: false }, { timeMs: 1250, visible: true }];
  input.instances[0].visibility = [{ timeMs: 1250, visible: false }, { timeMs: 2000, visible: true }];
  const work = await createAssembly(input), scene = work.scene();
  const editor = await createProduction(scene), cut = editor.start("assembly", 24);
  const { production, cut: recovered } = await openProduction(editor.save(cut));
  const film = production.compile(recovered);
  const model = await buildModel(T, scene, editor.revision);
  for (const [frame, left, right] of [[48, false, false], [12, true, true], [24, true, true],
    [30, true, false], [11, false, false], [47, true, false]]) {
    const { pose } = film.sample(frame);
    model.transform(pose);
    for (const [i, hidden] of [left, right].entries()) {
      const id = work.paths[i].nodes.weight;
      assert.equal(!!pose.nodes.find(n => n.id === id).hidden, hidden);
      assert.equal(model.parts.get(id).userData.hidden, hidden);
    }
  }
  model.dispose();
  const glow = { nodeId: work.paths[0].nodes.weight, rgb: [1, 1, 0] };
  const offline = timeMs => frame(scene, editor.revision, { clip: "assembly", timeMs, emission: [glow] });
  const shown = await offline(499);
  const hidden = await offline(500);
  const partial = await offline(1250);
  assert.deepEqual(hidden.camera, shown.camera);
  assert.deepEqual(partial.camera, shown.camera);
  assert.equal(hidden.parts.length, 0);
  assert.equal(partial.parts.length * 2, shown.parts.length);
  assert.ok(shown.parts.length > 0);
  await verify(scene);
  const broken = structuredClone(scene);
  broken.clips[0].tracks.find(t => t.channel === "visibility").interpolation = "linear";
  assert.throws(() => exportGLB(broken), /stepped/);
});

test("visibility without actor motion requires a clock and retains the final hold after GLB", async () => {
  const draft = stage();
  for (const item of draft.instances) delete item.clip;
  draft.instances[0].visibility = [{ timeMs: 100, visible: false }];
  await assert.rejects(createAssembly(draft), /duration/);
  draft.durationMs = 4000;
  const work = await createAssembly(draft);
  const scene = work.scene(), { bytes } = await verify(scene);
  assert.deepEqual(importGLB(bytes).scene.clips, scene.clips);
  const bad = structuredClone(scene);
  bad.clips[0].tracks.push({ nodeId: bad.clips[0].tracks[0].nodeId, channel: "scale", interpolation: "step",
    keys: [{ timeMs: 0, value: [1, 1, 1] }] });
  assert.throws(() => exportGLB(bad), /separate wrapper/);
});

test("source, proxy and render use independent mesh sets without dropping painted bindings", async () => {
  const draft = stage(), asset = draft.assets[0], { source } = asset;
  const pixels = new PNG({ width: 1, height: 1 });
  pixels.data.fill(255);
  source.materials[0].baseColorPng = [...PNG.sync.write(pixels, { colorType: 2 })];
  for (const m of source.meshes) m.uv = Array(m.positions.length / 3 * 2).fill(0);
  for (const [i, purpose] of ["proxy", "render"].entries()) {
    asset[purpose] = structuredClone(source.meshes).reverse();
    asset[purpose].find(m => m.id === "coin").positions[0] = i + 1;
  }
  const work = await createAssembly(draft);
  assert.notEqual(work.catalog[0].proxy, work.catalog[0].render);
  for (const [i, detail] of ["source", "proxy", "render"].entries()) {
    const { material, mesh } = binding(work, "left", "weight", detail);
    assert.equal(mesh.positions[0], i);
    assert.deepEqual(material.baseColorPng, source.materials[0].baseColorPng);
  }
  const bad = structuredClone(asset);
  delete bad.source.materials[0].baseColorPng;
  await assert.rejects(work.previewUpdate(bad), /drops a texture/);
  delete asset.proxy.find(m => m.id === "coin").uv;
  await assert.rejects(work.previewUpdate(asset), /UVs/);
  assert.equal(binding(work, "right", "weight").mesh.positions[0], 2);
});

test("bad references, cycles, stale receipts and invalid overrides stop before sampling", async () => {
  const original = stage(), work = await createAssembly(original), saved = work.save();
  for (const change of [
    s => s.instances[2].parentId = "left", s => s.instances[2].parentId = "gone",
    s => s.instances[2].collection = "typo", s => s.instances[1].assetId = "typo",
    s => s.instances[0].clip = "absent", s => s.instances[0].overrides[0].id = "missing",
    s => s.instances[0].overrides[0].roughness = 1.1, s => s.instances.push(s.instances[0]),
    s => s.instances[0].visibility = [{ timeMs: 6100, visible: true }],
    s => s.assets[0].provenance = "", s => s.assets[0].proxy = null,
    s => s.assets[0].render = s.assets[0].source.meshes.slice(1),
    s => s.collections = null, s => s.durationMs = 400,
  ]) {
    const copy = structuredClone(original);
    change(copy);
    await assert.rejects(createAssembly(copy));
  }
  const tampered = JSON.parse(saved);
  tampered.draft.assets[0].source.materials[0].roughness = .5;
  await assert.rejects(openAssembly(JSON.stringify(tampered)), /stale/);
  work.catalog[0].source = "invalid";
  work.paths[0].nodes = {};
  work.draft().instances.pop();
  original.assets[0].source.meshes.pop();
  assert.equal(work.save(), saved);
  assert.equal((await createAssembly(JSON.parse(saved))).save(), saved);
});
