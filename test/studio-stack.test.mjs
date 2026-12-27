import { heliotrope } from "../examples/heliotrope.mjs";
import { verify } from "../tools/verify.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { compileStudio, proposeStudio, fingerprint, studioGuide } from "@revinous/foundry/studio";
import { exportGLB, importGLB, sceneDigest } from "@revinous/foundry";
import { inspectTopology } from "@revinous/foundry/geometry";

test("editable brass orrery survives a full Studio recipe and delivery round trip", async () => {
  const original = heliotrope();
  const archived = JSON.stringify(original);
  const scene = compileStudio(JSON.parse(archived));
  assert.equal(scene.nodes.length, original.parts.length + original.joints.length);
  assert.equal(scene.clips[0].durationMs, 6000);
  await verify(scene);
  const bytes = exportGLB(scene).bytes;
  assert.deepEqual(exportGLB(compileStudio(original)).bytes, bytes);
  assert.equal(JSON.stringify(original), archived);
});

const O = [0, 0, 0],
  Y = [0, 1, 0];
const profile = [
  [-2, -1],
  [2, -1],
  [2, 1],
  [-2, 1],
];
const solid = [
  "revolve",
  O,
  [
    [0, 0],
    [5, 0],
    [6, 3],
    [4, 5],
    [0, 5],
  ],
  32,
];
const rim = [
  "revolve",
  O,
  [
    [3, 0],
    [5, 0],
    [5, 2],
    [3, 2],
  ],
  24,
];
const post = ["extrude", [10, 0, 0], profile, 15, 0.25];
const curve = [
  "sweep",
  profile,
  [
    [10, 0, 0],
    [10, 6, 0],
    [15, 12, 2],
    [17, 14, 4],
  ],
  [1, 0, 0],
  0.5,
];
const model = (shape) => ({
  version: 1,
  parts: [["piece", "brass", shape]],
  materials: { brass: ["#cf893e", 0.8, 0.24] },
  joints: [],
});
const build = (shape) => compileStudio(model(shape)).meshes[0];
function closed(m) {
  const t = inspectTopology(m);
  assert.equal(t.degenerateFaces + t.boundaryEdges + t.inconsistentEdges + t.nonManifoldEdges, 0);
  let volume = 0;
  for (let i = 0; i < m.indices.length; i += 3) {
    const [[a, b, c], [d, e, f], [g, h, j]] = m.indices
      .slice(i, i + 3)
      .map((k) => m.positions.slice(3 * k, 3 * k + 3));
    volume += a * (e * j - f * h) + b * (f * g - d * j) + c * (d * h - e * g);
  }
  assert.ok(volume > 0);
  return volume;
}
test("lathe closes poles and bores with consistently wound triangles", () => {
  const capped = build(solid),
    ring = build(rim);
  assert.equal(capped.positions.length / 3, 3 * 32 + 2);
  assert.equal(ring.positions.length / 3, 4 * 24);
  closed(capped);
  closed(ring);
  assert.ok(Math.abs((closed(ring) / 6) * 1e9 - 24 * Math.sin(Math.PI / 12) * 16) < 0.01);
});
test("profile sweep and extrusion support mirrored and radial copies with no winding inversion", () => {
  for (const shape of [post, curve]) {
    const mesh = build(shape);
    const repeated = build([
      "stack",
      shape,
      [
        ["mirror", [1, 0, 0], 0],
        ["array", 3, [0, 40, 0]],
      ],
    ]);
    assert.equal(repeated.indices.length, mesh.indices.length * 6);
    assert.ok(Math.abs(closed(repeated) / closed(mesh) - 6) < 1e-4);
    const wheel = build(["stack", shape, [["radial", 5, O, Y]]]);
    assert.ok(Math.abs(closed(wheel) / closed(mesh) - 5) < 1e-4);
  }
});
test("ordered deformation, subdivision and local brushes stay editable through save and GLB delivery", async () => {
  const ops = [
    ["subdivide", 1, "loop"],
    ["taper", 0.85],
    ["twist", 18],
    ["bend", 6],
    ["rotate", 15, O, Y],
    ["translate", [3, 2, 0]],
  ];
  const original = model(["stack", solid, ops]);
  original.parts[0].push("rock");
  original.parts.push(["anchor", "brass", post]);
  original.joints.push(["rock", O, Y, 3, 20]);
  const before = JSON.stringify(original);
  const scene = compileStudio(original);
  const patch = {
    parts: [
      [
        "piece",
        "brass",
        ["stack", solid, [...ops, ["refine", [[3, 7, 0]], 3], ["brush", "inflate", [[3, 7, 0]], 3, 0.08]]],
        "rock",
      ],
    ],
    materials: {},
  };
  const edited = await proposeStudio(original, patch, {
    parts: ["piece"],
    materials: [],
    source: await fingerprint(original),
  });
  const reopened = compileStudio(JSON.parse(JSON.stringify(edited.source)));
  assert.equal(JSON.stringify(original), before);
  assert.ok(reopened.meshes[0].indices.length > scene.meshes[0].indices.length);
  closed(reopened.meshes[0]);
  assert.deepEqual(reopened.meshes[1], scene.meshes[1]);
  assert.deepEqual(reopened.clips, scene.clips);
  const bytes = exportGLB(reopened).bytes;
  assert.deepEqual(bytes, exportGLB(edited.scene).bytes);
  const restored = importGLB(bytes).scene;
  assert.deepEqual(exportGLB(restored).bytes, bytes);
  await verify(reopened);
  assert.deepEqual(
    restored.meshes.map((m) => m.positions),
    reopened.meshes.map((m) => m.positions),
  );
  assert.equal(await sceneDigest(edited.scene), await sceneDigest(reopened));
});
test("malformed, self-intersecting, excessive or nested stacks fail before delivery", () => {
  for (const shape of [
    [
      "revolve",
      O,
      [
        [1, 0],
        [3, 4],
        [2, 4],
        [3, 0],
      ],
      16,
    ],
    [
      "revolve",
      O,
      [
        [1, 0],
        [0, 1],
        [3, 3],
      ],
      16,
    ],
    [
      "revolve",
      O,
      [
        [0, 0],
        [3, 1],
        [3, 3],
      ],
      16,
    ],
    ["stack", rim, [["array", Number.MAX_SAFE_INTEGER, Y]]],
    ["stack", rim, [["radial", 4, O, O]]],
    ["stack", rim, [["subdivide", 40, "linear"]]],
    ["stack", ["stack", post, [["translate", Y]]], [["translate", Y]]],
    ["stack", rim, [["brush", "unknown", [O], 5, 0.1]]],
    ["sweep", profile, [O, O, O, O], Y, 1],
    ["extrude", O, profile, 1, 4],
  ])
    assert.throws(() => build(shape));
  for (const op of ["revolve", "stack", "sweep", "extrude", "radial", "mirror", "brush"])
    assert.ok(studioGuide.includes('"' + op + '"'));
});
