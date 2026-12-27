import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { compileSampler, createProduction, openProduction } from "@revinous/foundry";
import { compileRig, authorMotion } from "@revinous/foundry";
import { buildModel } from "../viewer/resources.mjs";

const transform = (translation) => ({
  translation,
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
  pivot: [0, 0, 0],
});
const node = (id, parentId, xyz, meshId) => ({
  id,
  parentId,
  transform: transform(xyz),
  ...(meshId ? { meshId, materialId: "brass" } : {}),
});
const curve = (a, b) => [
  { timeMs: 0, value: a },
  { timeMs: 1000, value: b },
];
const reach = (nodeId, a, b) => ({
  nodeId,
  channel: "translation",
  interpolation: "linear",
  keys: curve(a, b),
});
const close = (a, b, tolerance = 1e-8) => assert.ok(Math.abs(a - b) < tolerance, a + " != " + b);
const tip = (pose) => pose.nodes.find((n) => n.id === "tip").worldMatrix.slice(12, 15);
const only = (bone) => [{ bone, weight: 1 }];
function fixture() {
  // The skin's origin is deliberately offset, so world and mesh bind coordinates differ.
  const mesh = {
    id: "sleeve",
    positions: [-1, -0.1, 0, -1, 0.1, 0, 0, -0.1, 0, 0, 0.1, 0, 1, 0, 0],
    indices: [0, 2, 1, 1, 2, 3, 2, 4, 3],
  };
  const scene = {
    version: 1,
    units: "m",
    up: "Y",
    materials: [{ id: "brass", baseColor: [0.8, 0.65, 0.08], metallic: 0.9, roughness: 0.3 }],
    nodes: [
      node("tip", "elbow", [1, 0, 0]),
      node("elbow", "shoulder", [1, 0, 0]),
      node("shoulder", null, [0, 0, 0]),
      node("arm", null, [1, 0, 0], "sleeve"),
      node("prop", null, [3, 0, 0], "coin"),
      node("screen", null, [0, 0, 2], "slate"),
    ],
    meshes: [
      mesh,
      { id: "coin", positions: [-0.04, -0.04, 0, 0.04, -0.04, 0, 0, 0.04, 0], indices: [0, 1, 2] },
      { id: "slate", positions: [-5, -4, 0, 5, -4, 0, 0, 4, 0], indices: [0, 1, 2] },
    ],
    clips: [
      {
        id: "carry",
        durationMs: 1000,
        loop: false,
        tracks: [
          reach("prop", [3, 0, 0], [1, 0, 0]),
          {
            nodeId: "screen",
            channel: "visibility",
            interpolation: "step",
            keys: [
              { timeMs: 0, value: true },
              { timeMs: 500, value: false },
            ],
          },
        ],
      },
      {
        id: "lift",
        durationMs: 1000,
        loop: false,
        tracks: [reach("prop", [3, 0, 0], [1, 2, 0]), reach("arm", [9, 8, 7], [7, 8, 9])],
      },
    ],
  };
  const spec = {
    base: "carry",
    layers: [{ clip: "lift", weight: curve(0, 0.5), mask: ["prop"] }],
    chains: [
      {
        root: "shoulder",
        middle: "elbow",
        tip: "tip",
        target: "prop",
        pole: [0, 5, 0],
        bend: [0, Math.PI / 2],
      },
    ],
    deform: [
      {
        nodeId: "arm",
        weights: [
          only("shoulder"),
          only("shoulder"),
          [
            { bone: "shoulder", weight: 0.75 },
            { bone: "elbow", weight: 0.25 },
          ],
          [
            { bone: "shoulder", weight: 0.25 },
            { bone: "elbow", weight: 0.75 },
          ],
          only("tip"),
        ],
        shapes: [
          { id: "cuff", weight: curve(0, 1), delta: mesh.positions.map((_, i) => (i === 11 ? 0.1 : 0)) },
        ],
      },
    ],
  };
  return { scene, spec };
}

test("masked layer follows a moving prop, obeys elbow limits and accounts for obstruction", () => {
  const { scene, spec } = fixture();
  const rig = compileRig(scene, spec);
  const far = rig.sample(0);
  close(far.contacts[0].gap, 1);
  assert.equal(far.contacts[0].limited, true);
  assert.deepEqual(rig.occluders(480, [0, 0, 5], "prop"), ["screen"]);
  assert.deepEqual(rig.occluders(500, [0, 0, 5], "prop"), []);
  const mid = rig.sample(750);
  close(tip(mid)[0], 1.5);
  close(tip(mid)[1], 0.5625);
  close(mid.contacts[0].gap, 0);
  assert.deepEqual(mid.nodes.find((n) => n.id === "arm").local.translation, [1, 0, 0]);
  const end = rig.sample(1000);
  close(tip(end)[0], 1);
  close(tip(end)[1], 1);
  close(end.contacts[0].bend, Math.PI / 2);
  close(end.contacts[0].gap, 0);
  assert.equal(end.contacts[0].limited, false);
  spec.chains[0].bend = [0, Math.PI / 4];
  const limited = compileRig(scene, spec).sample(1000);
  close(limited.contacts[0].bend, Math.PI / 4);
  close(limited.contacts[0].gap, 2 * Math.cos(Math.PI / 8) - Math.SQRT2);
  assert.equal(limited.contacts[0].limited, true);
  assert.deepEqual(end, rig.sample(1000));
});

test("shape before skin, per-vertex interpolation, and bind-space offsets", () => {
  const { scene, spec } = fixture();
  const rig = compileRig(scene, spec);
  const points = rig.sample(1000).meshSamples[0].positions;
  // Elbow is (0,1,0), upper segment is vertical, forearm horizontal.
  close(points[6], -0.925);
  close(points[7], 0.975);
  close(points[9], -1.025);
  close(points[10], 1.075);
  close(points[11], 0.1);
  close(points[12], 0);
  close(points[13], 1);
  points[12] = 130;
  scene.meshes[0].positions[12] = 500;
  close(rig.sample(1000).meshSamples[0].positions[12], 0);
  close(rig.sample(0).meshSamples[0].positions[12], 1);
});

test("baked deformation reopens, seeks in arbitrary order and updates the actual viewer mesh", async () => {
  const { scene, spec } = fixture();
  const rig = compileRig(scene, spec);
  const result = rig.bake(
    "reaching",
    Array.from({ length: 21 }, (_, n) => n * 50),
  );
  assert.match(result.losses.join(" "), /interpolation/);
  assert.equal(scene.clips.length, 2);
  const p = await createProduction(result.scene);
  const { production, cut } = await openProduction(p.save(p.start("reaching", 20)));
  const film = production.compile(cut);
  const view = await buildModel(T, production.scene(), production.revision);
  try {
    for (const frame of [15, 0, 19, 9, 10, 15]) {
      const actual = film.sample(frame).pose;
      const expected = rig.sample(frame * 50);
      assert.deepEqual(actual.meshSamples, expected.meshSamples);
      assert.deepEqual(tip(actual), tip(expected));
      view.transform(actual);
      const gpu = view.parts.get("arm").geometry.getAttribute("position").array;
      expected.meshSamples[0].positions.forEach((v, i) => close(gpu[i], v, 1e-6));
      assert.equal(view.parts.get("screen").userData.hidden, frame >= 10);
    }
    view.transform(production.rest());
    close(view.parts.get("arm").geometry.getAttribute("position").array[12], 1);
  } finally {
    view.dispose();
  }
  const at = compileSampler(result.scene, "reaching");
  close(at(925).meshSamples[0].positions[11], 0.0925);
});

test("limits, dependent target, shared geometry, weights and stale bake rejection", () => {
  const { scene, spec } = fixture();
  for (const change of [
    (x) => (x.chains[0].target = "tip"),
    (x) => (x.chains[0].bend = [1, 0]),
    (x) => (x.deform[0].weights[0][0].weight = 0.73),
    (x) => x.deform[0].shapes[0].delta.pop(),
    (x) => (x.deform[0].weights[0][0].bone = "lost"),
    (x) => (x.layers[0].mask = ["lost"]),
    (x) => (x.layers[0].weight[0].value = Infinity),
    (x) => x.chains.push(x.chains[0]),
  ]) {
    const changed = structuredClone(spec);
    change(changed);
    assert.throws(() => compileRig(scene, changed));
  }
  const rig = compileRig(scene, spec);
  assert.throws(() => rig.bake("carry", [0, 1000]), /already exists/);
  assert.throws(() => rig.bake("other", [0, 500, 500, 1000]), /increasing/);
  scene.nodes.push(node("duplicate", null, [0, 0, 0], "sleeve"));
  assert.throws(() => compileRig(scene, spec), /unshared/);
});
test("weighted rotation, offset world-space chain, singular pole and protected motion support", () => {
  const { scene, spec } = fixture();
  const root = node("root", null, [3, 0, 0]);
  scene.nodes.push(root);
  scene.nodes.find((n) => n.id === "shoulder").parentId = root.id;
  scene.nodes.find((n) => n.id === "prop").parentId = root.id;
  scene.clips[1].tracks.push({
    nodeId: "root",
    channel: "rotation",
    interpolation: "linear",
    keys: curve([0, 0, 0, 1], [0, 0, 1, 0]),
  });
  spec.layers[0].mask.push("root");
  spec.chains[0].pole = [3, 0, 0];
  const rig = compileRig(scene, spec);
  const end = rig.sample(1000);
  close(tip(end)[0], 2);
  close(tip(end)[1], 1);
  close(tip(end)[2], 0);
  close(end.contacts[0].gap, 0);
  close(end.nodes.find((n) => n.id === "root").local.rotation[2], Math.SQRT1_2);
  scene.clips.push(
    authorMotion(scene, {
      id: "protected",
      durationMs: 1000,
      loop: false,
      motion: {
        version: 1,
        driver: "timeline",
        fixed: ["tip"],
        joints: [
          {
            id: "needle",
            nodeId: "screen",
            kind: "hinge",
            axis: [1, 0, 0],
            min: -1,
            max: 1,
            easing: "linear",
            keys: [
              { timeMs: 0, value: 0 },
              { timeMs: 500, value: 0.5 },
              { timeMs: 1000, value: 0 },
            ],
          },
        ],
      },
    }),
  );
  assert.throws(() => compileRig(scene, { ...spec, base: "protected" }), /protected motion binding/);
});

test("seeking a closed rig through a negative time never replaces its last pre-wrap sample", () => {
  const { scene, spec } = fixture();
  scene.clips[0].loop = true;
  const rig = compileRig(scene, spec);
  const { scene: baked } = rig.bake("closed", [0, 750, 1000]);
  const at = compileSampler(baked, "closed");
  assert.deepEqual(at(-250).meshSamples, rig.sample(750).meshSamples);
  assert.deepEqual(rig.sample(-250), rig.sample(750));
  assert.deepEqual(rig.sample(1000), rig.sample(0));
  close(at(999).meshSamples[0].positions[11], 0.0999);
  close(at(1000).meshSamples[0].positions[11], 0);
  assert.throws(() => rig.sample(NaN));
});
