import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { compileSampler } from "@revinous/foundry";
import { sampleMotion, compareMotion } from "@revinous/foundry/viewer";
import { buildModel } from "../viewer/resources.mjs";
import { balance } from "../examples/balance.mjs";

test("two swings return to rest at every quarter but probes find both extremes", () => {
  const s = balance(),
    clip = s.clips[0];
  const track = clip.tracks[0];
  const original = track.keys;
  track.keys = Array.from({ length: 65 }, (_, i) => ({
    ...original[i % 32],
    timeMs: (i * clip.durationMs) / 64,
  }));
  // Force exact rest at the half-turns, avoiding roundoff from sin(pi).
  for (let k = 0; k <= 64; k += 16) track.keys[k].value = [0, 0, 0, 1];
  const at = compileSampler(s, clip.id);
  for (let q = 1; q <= 4; q++) assert.deepEqual(at(1500 * q).nodes, at(0).nodes);
  const { peak, samples } = sampleMotion(s, clip, at);
  assert.ok(samples >= 65);
  assert.equal(peak.id, "tip");
  assert.equal(peak.axis, "y");
  assert.equal(peak.high, 750);
  assert.equal(peak.low, 2250);
  assert.ok(peak.travel > 0.1);
  assert.equal(sampleMotion(s, clip, () => at(0)).peak, null);
});

test("instances use one geometry, remain independently addressable and release it once", async () => {
  const s = balance();
  const model = await buildModel(T, s, "first");
  const a = model.parts.get("tip"),
    b = model.parts.get("rivet");
  assert.equal(a.geometry, b.geometry);
  assert.equal(a.userData.id, "tip");
  assert.equal(b.userData.id, "rivet");
  const at = compileSampler(s, "rock");
  model.transform(at(1500));
  assert.notDeepEqual(a.matrixWorld.elements, b.matrixWorld.elements);
  assert.throws(() => model.transform({ nodes: [] }), /Pose/);
  let geometries = 0,
    materials = 0;
  a.geometry.addEventListener("dispose", () => geometries++);
  a.material.addEventListener("dispose", () => materials++);
  model.dispose();
  assert.deepEqual([geometries, materials], [1, 1]);
});

test("motion needs matching views, target visibility, changed transforms and actual changed pixels", () => {
  const first = {
    ok: true,
    id: "a",
    clip: "swing",
    revision: "v1",
    view: "front",
    frame: 1,
    time: 0,
    width: 2,
    height: 1,
    mask: [255, 0, 0, 255, 0, 0, 0, 255],
    visible: 1,
    rgba: [0, 0, 0, 255, 0, 0, 0, 255],
    matrix: new T.Matrix4().toArray(),
  };
  const last = {
    ...first,
    frame: 2,
    time: 1200,
    rgba: [255, 0, 0, 255, 0, 0, 0, 255],
    matrix: new T.Matrix4().makeTranslation(0.1, 0, 0).toArray(),
  };
  assert.equal(compareMotion(first, last).valid, true);
  for (const patch of [
    { frame: 1 },
    { ok: false },
    { visible: 0 },
    { view: "back" },
    { time: 0 },
    { matrix: first.matrix },
    { rgba: first.rgba },
    { rgba: [0, 0, 0, 255, 255, 255, 255, 255] },
    { revision: "v2" },
    { mask: [] },
    { clip: "other" },
  ])
    assert.equal(compareMotion(first, { ...last, ...patch }).valid, false);
});

test("motion probes separate a fast tip from a larger readable surface and preserve scope", () => {
  const small = { id: "tip", positions: [0, 0, 0, 0.001, 0, 0, 0, 0.001, 0], indices: [0, 1, 2] };
  const sheet = { id: "cloth", positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] };
  const meshes = [small, sheet];
  const scene = { meshes, nodes: meshes.map((m) => ({ id: m.id, meshId: m.id })) };
  const clip = { tracks: [], durationMs: 1000 };
  const sample = (ms) => ({
    nodes: [0.4, 0.1].map((d) => ({
      worldMatrix: new T.Matrix4().makeTranslation((d * ms) / 1000, 0, 0).toArray(),
    })),
  });
  const all = sampleMotion(scene, clip, sample);
  assert.equal(all.peak.id, "tip");
  assert.equal(all.featured.id, "cloth");
  assert.equal(sampleMotion({ ...scene, meshes: [small] }, clip, sample).featured.id, "tip");
  assert.equal(sampleMotion(scene, clip, () => sample(0)).featured, null);
});
