import assert from "node:assert/strict";
import test from "node:test";
import { exportGLB, sceneDigest } from "@revinous/foundry";
import { inspectTopology } from "@revinous/foundry/geometry";
import { compileStudio, fingerprint } from "@revinous/foundry/studio";
import { verify } from "../tools/verify.mjs";
import { Session } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";

// Skewed triangular fin. Face 1 looks along +Z, face 0 along -Z.
const points = [
  [0, 0, 0],
  [24, 1, 0],
  [4, 19, 0],
  [2, 1, 9],
  [18, 3, 9],
  [6, 17, 9],
];
const faces = [
  [0, 2, 1],
  [3, 4, 5],
  [0, 1, 4],
  [0, 4, 3],
  [1, 2, 5],
  [1, 5, 4],
  [2, 0, 3],
  [2, 3, 5],
];
const fin = ["poly", points, faces];
const raise = ["extrudeFace", 1, 4];
const design = (shape) => ({
  version: 1,
  materials: { bronze: ["#bf7132", 0.8, 0.33] },
  joints: [["rock", [1, 0, 0], [0, 1, 0], 3, 20]],
  parts: [
    ["fin", "bronze", shape, "rock"],
    ["mount", "bronze", ["box", [0, -5, 0], [24, 5, 6]]],
  ],
});
const build = (shape) => compileStudio(design(shape)).meshes[0];
const stack = (...ops) => ["stack", fin, ops];

test("poly Workshop edit keeps sibling, finish, joint, source and GLB receipts through replay and undo", async (t) => {
  const session = new Session();
  t.after(() => session.close());
  const api = workshop(session);
  const recipe = design(fin);
  const original = structuredClone(recipe);
  const first = await api.call("create", { base: 0, request: "create", recipe });
  const before = await session.read();
  const edit = { base: 1, request: "extend", id: "fin", steps: [raise] };
  const receipt = await api.call("edit", edit);
  assert.deepEqual(await api.call("edit", edit), { ...receipt, replayed: true });
  assert.equal(receipt.parent, first.revision);
  assert.notEqual(receipt.recipe, first.recipe);
  assert.notEqual(receipt.scene, first.scene);
  const after = await session.read();
  assert.deepEqual(after.source, design(stack(raise)));
  assert.deepEqual(recipe, original);
  assert.deepEqual(after.scene.meshes[1], before.scene.meshes[1]);
  for (const key of ["materials", "nodes", "clips"]) assert.deepEqual(after.scene[key], before.scene[key]);
  assert.equal(receipt.recipe, await fingerprint(after.source));
  assert.equal(receipt.scene, await sceneDigest(after.scene));
  await assert.rejects(
    api.call("edit", { ...edit, base: 2, request: "bad", steps: [["extrudeFace", 14, 4]] }),
    /face index/,
  );
  assert.deepEqual(await session.read(), after);
  const { bytes } = await verify(after.scene);
  const undo = await api.call("restore", { base: 2, request: "undo", revision: 1 });
  assert.equal(undo.recipe, first.recipe);
  assert.equal(undo.scene, first.scene);
  const reopened = await session.read(2);
  assert.deepEqual(reopened, after);
  assert.deepEqual(exportGLB(compileStudio(JSON.parse(JSON.stringify(reopened.source)))).bytes, bytes);
});

test("poly keeps the selected cap, original vertex IDs and all other faces stable at preview density", () => {
  const recipe = design(stack(raise, raise));
  const before = build(fin),
    first = build(stack(raise)),
    twice = compileStudio(recipe).meshes[0];
  assert.deepEqual(compileStudio(recipe, 0.25).meshes[0], twice);
  for (const [prior, next, z] of [
    [before, first, 13],
    [first, twice, 17],
  ]) {
    const start = prior.positions.length / 3;
    assert.deepEqual(next.positions.slice(0, start * 3), prior.positions);
    assert.deepEqual(next.indices.slice(0, 3), [0, 2, 1]);
    assert.deepEqual(next.indices.slice(3, 6), [start, start + 1, start + 2]);
    assert.deepEqual(next.indices.slice(6, prior.indices.length), prior.indices.slice(6));
    for (let i = start; i < start + 3; i++) {
      assert.ok(Math.abs(next.positions[i * 3 + 2] * 1000 - z) < 1e-5);
      assert.ok(next.normals[i * 3 + 2] > 0);
    }
    assert.deepEqual(inspectTopology(next), {
      vertices: start + 3,
      positions: start + 3,
      triangles: prior.indices.length / 3 + 6,
      boundaryEdges: 0,
      inconsistentEdges: 0,
      nonManifoldEdges: 0,
      degenerateFaces: 0,
    });
  }
  const side = build(stack(raise, ["extrudeFace", 8, 1]));
  assert.deepEqual(side.indices.slice(24, 27), [9, 10, 11]);
  assert.deepEqual(side.indices.slice(3, 6), [6, 7, 8]);
  assert.equal(build(stack(raise, ["subdivide", 1, "linear"])).indices.length, first.indices.length * 4);
});

test("discovered poly and extrudeFace recipes agree with Workshop add and edit on a sloped face", async (t) => {
  const session = new Session();
  t.after(() => session.close());
  const api = workshop(session);
  const [base] = await api.call("discover", { query: "poly" });
  const [raised] = await api.call("discover", { query: "extrudeFace" });
  assert.equal(base.name, "poly");
  assert.equal(raised.name, "extrudeFace");
  const recipe = design(fin);
  await api.call("create", { request: "start", base: 0, recipe });
  const [id, material, shape] = base.example.parts[0];
  const steps = raised.example.parts[0][2][2];
  await api.call("add", { request: "place", base: 1, parts: [[id, material, shape]] });
  await api.call("edit", { base: 2, request: "push", id, steps });
  const result = await session.read();
  const expected = compileStudio(raised.example).meshes[0];
  assert.deepEqual(result.scene.meshes[2], expected);
  const [, face, distance] = steps[0];
  const original = shape[2][face];
  for (const [i, from] of original.entries()) {
    const to = expected.indices[3 * face + i];
    const offset = shape[1][from].map((v, k) => expected.positions[to * 3 + k] * 1000 - v);
    assert.ok(Math.abs(Math.hypot(...offset) - distance) < 1e-5);
    for (const other of original) {
      const edge = shape[1][other].map((v, k) => v - shape[1][from][k]);
      assert.ok(Math.abs(offset.reduce((s, v, k) => s + v * edge[k], 0)) < 1e-4);
    }
  }
});

test("poly rejects malformed, open, inverted, pinched, disconnected and intersecting shells", () => {
  const reject = (p, f, pattern) => assert.throws(() => build(["poly", p, f]), pattern);
  reject(points, faces.slice(1), /open|fan/);
  reject(points, faces.with(1, [3, 5, 4]), /winding/);
  reject(
    points,
    faces.map((f) => f.toReversed()),
    /outward/,
  );
  reject(points, [...faces, faces[1]], /non-manifold/);
  reject(points, faces.with(1, [3, 4, 4]), /degenerate/);
  reject(points, faces.with(1, [3, 4, 5.5]), /vertex index/);
  reject(points, faces.with(1, [3, 4, 6]), /vertex index/);
  reject(points, faces.with(1, [3, 4, 5, 0]), /vector/);
  reject(points.with(1, [1, NaN, 0]), faces, /finite/);
  reject(points.with(2, [12, 0.5, 0]), faces, /degenerate/);
  reject(points.with(5, [18, 3, 9 + 1e-10]), faces, /coincident/);
  reject(points.with(3, [2, 1, -2]), faces, /self-intersecting/);
  reject(points.with(3, [2, 1, 0]), faces, /self-intersecting/);
  reject([...points, [12, 1, 0]], faces, /unused/);
  const other = points.map(([x, y, z]) => [x - 40, y, z]);
  for (const pinch of [false, true]) {
    const remap = (i) => (pinch && !i ? 0 : i + points.length - Number(pinch));
    reject(
      points.concat(other.slice(Number(pinch))),
      faces.concat(faces.map((f) => f.map(remap))),
      pinch ? /fan/ : /connected/,
    );
  }
});

test("extrudeFace fails before guessing selections, growing beyond limits or crossing the shell", () => {
  for (const index of [-1, 8, 0.5, [1], "1", null])
    assert.throws(() => build(stack(["extrudeFace", index, 2])), /face index/);
  for (const distance of [-1, 0, 1e-10, NaN, Infinity, "1", 1e100])
    assert.throws(() => build(stack(["extrudeFace", 1, distance])));
  assert.throws(() => build(stack([...raise, 3])), /face index/);
  assert.throws(() => build(stack(["subdivide", 1, "linear"], raise)), /before other modifiers/);
  const open = ["mesh", points.slice(0, 3), [[0, 1, 2]]];
  assert.equal(inspectTopology(build(open)).boundaryEdges, 3);
  assert.throws(() => build(["stack", open, [raise]]), /poly face/);
  assert.throws(() => build(["stack", ["poly", points, new Array(249995)], [raise]]), /budget/);
  const recessed = ["poly", points.with(3, [4, 8, 1]), faces];
  assert.equal(build(["stack", recessed, [raise]]).indices.length, 42);
  assert.throws(() => build(["stack", recessed, [raise, ["extrudeFace", 8, 4]]]), /self-intersecting/);
});
