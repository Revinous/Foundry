import assert from "node:assert/strict";
import test from "node:test";
import { exportGLB } from "@revinous/foundry";
import { inspectTopology } from "@revinous/foundry/geometry";
import { compileStudio } from "@revinous/foundry/studio";
import { verify } from "../tools/verify.mjs";
import { Session } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";

const cube = [
  "poly",
  [
    [0, 0, 0],
    [10, 0, 0],
    [10, 10, 0],
    [0, 10, 0],
    [0, 0, 10],
    [10, 0, 10],
    [10, 10, 10],
    [0, 10, 10],
  ],
  [
    [0, 2, 1],
    [0, 3, 2],
    [4, 5, 6],
    [4, 6, 7],
    [0, 1, 5],
    [0, 5, 4],
    [1, 2, 6],
    [1, 6, 5],
    [2, 3, 7],
    [2, 7, 6],
    [3, 0, 4],
    [3, 4, 7],
  ],
];
const recipe = (shape) => ({
  version: 1,
  materials: { bronze: ["#bf7132", 0.8, 0.33] },
  joints: [["rock", [1, 0, 0], [0, 1, 0], 3, 20]],
  parts: [
    ["tip", "bronze", shape, "rock"],
    ["stand", "bronze", ["box", [0, -5, 0], [24, 5, 6]]],
  ],
});
const mesh = (...steps) => compileStudio(recipe(steps.length ? ["stack", cube, steps] : cube)).meshes[0];

test("loop cut shares each split edge, keeps IDs and changes the ring only", () => {
  const before = mesh(),
    flat = mesh(["loopCut", [0, 0, 1], 5]),
    waist = mesh(["loopCut", [0, 0, 2], 5, 0.6]);
  for (const m of [flat, waist]) {
    assert.deepEqual(m.positions.slice(0, 24), before.positions);
    assert.deepEqual(m.indices.slice(0, 12), before.indices.slice(0, 12));
    assert.deepEqual(inspectTopology(m), {
      vertices: 16,
      positions: 16,
      triangles: 28,
      boundaryEdges: 0,
      inconsistentEdges: 0,
      nonManifoldEdges: 0,
      degenerateFaces: 0,
    });
    for (let i = 24; i < 48; i++) {
      const p = flat.positions[i] * 1000;
      if (i % 3 === 2) assert.ok(Math.abs(p - 5) < 0.00001);
      assert.ok(Math.abs(waist.positions[i] * 1000 - (5 + (p - 5) * 0.6)) < 0.00001);
    }
  }
  assert.deepEqual(flat.indices, waist.indices);
  assert.deepEqual(flat.indices.slice(12, 15), [5, 8, 9]);
  assert.deepEqual(flat.indices.slice(36, 42), [8, 0, 1, 8, 1, 9]);
});

test("bevel cuts convex features on a true plane, inset and lift keep selectable caps", () => {
  const edge = mesh(["bevelEdge", 0, 1, 1]);
  assert.equal(inspectTopology(edge).triangles, 26);
  for (let i = 0; i < edge.positions.length / 3; i++) {
    if (i >= 2 && i < 8) continue;
    const d = ((edge.positions[i * 3 + 1] + edge.positions[i * 3 + 2]) * 1000) / Math.SQRT2;
    assert.ok(Math.abs(d - 1) < 1e-5);
  }
  const inset = mesh(["insetFace", 2, 0.8], ["bevelFace", 2, 2, 0.5]);
  assert.deepEqual(inset.indices.slice(6, 9), [11, 12, 13]);
  for (const i of [11, 12, 13]) assert.ok(Math.abs(inset.positions[3 * i + 2] * 1000 - 12) < 1e-5);
  assert.ok(Math.abs((inset.positions[36] - inset.positions[33]) * 1000 - 4) < 1e-5);
});

test("discovered corner and loop edits survive inspection, GLB verification, restore and replay", async (t) => {
  const session = new Session();
  t.after(() => session.close());
  const api = workshop(session);
  const example = async (query) => (await api.call("discover", { query }))[0].example.parts[0][2];
  await api.call("create", { base: 0, request: "make", recipe: recipe(await example("poly")) });
  const old = await session.read();
  const steps = [(await example("bevelVertex"))[2][0], (await example("loopCut"))[2][0]];
  const edit = { base: 1, request: "cut", id: "tip", steps };
  const receipt = await api.call("edit", edit);
  const saved = await session.read();
  const detail = await api.call("inspect", { id: "tip", face: 0 });
  assert.deepEqual(detail.selection.vertices, [0, 2, 1]);
  assert.equal(detail.selection.face, 0);
  assert.ok(Math.abs(detail.selection.restMm[1][1] - 12) < 1e-5);
  assert.equal(detail.topology.triangles, 22);
  assert.deepEqual(await api.call("edit", edit), { ...receipt, replayed: true });
  for (const key of ["materials", "nodes", "clips"]) assert.deepEqual(saved.scene[key], old.scene[key]);
  assert.deepEqual(saved.scene.meshes[1], old.scene.meshes[1]);
  const { bytes } = await verify(saved.scene);
  await assert.rejects(api.call("inspect", { face: 0 }), /part by id/);
  await assert.rejects(api.call("inspect", { face: 0, id: "stand" }), /poly face/);
  await assert.rejects(api.call("inspect", { face: 22, id: "tip" }), /face index/);
  await assert.rejects(
    api.call("edit", { ...edit, request: "bad", base: 2, steps: [["bevelEdge", 0, 1, 60]] }),
  );
  assert.deepEqual(await session.read(), saved);
  await api.call("restore", { base: 2, request: "undo", revision: 1 });
  assert.deepEqual((await session.read()).scene, old.scene);
  const reopened = await session.read(2);
  assert.deepEqual(exportGLB(compileStudio(reopened.source, 0.25)).bytes, bytes);
});

test("invalid, ambiguous, flat, overdeep and remapped selections fail closed", () => {
  for (const bad of [
    ["loopCut", [0, 0, 1], 10],
    ["loopCut", [0, 0, 0], 1],
    ["loopCut", [0, 0, 1], -1],
    ["loopCut", [0, 0, 1], 5, 0],
    ["loopCut", [0, 0, 1], 5, NaN],
    ["loopCut", [0, 0, 1], 5, 1, 1],
    ["bevelVertex", 0, 20],
    ["bevelVertex", 8, 1],
    ["bevelVertex", 1.2, 1],
    ["bevelVertex", 0, 1e-100],
    ["bevelEdge", 0, 2, 1],
    ["bevelEdge", 0, 0, 1],
    ["bevelEdge", 0, 6, 1],
    ["bevelEdge", 0, 1, -1],
    ["insetFace", 2, 1],
    ["insetFace", 2, 0],
    ["bevelFace", 2, 3, 2],
    ["bevelFace", 2, -1, 0.5],
  ])
    assert.throws(() => mesh(bad), JSON.stringify(bad));
  assert.throws(() => mesh(["subdivide", 1, "linear"], ["bevelEdge", 0, 1, 1]), /before other modifiers/);
});
