import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { exportGLB, importGLB } from "../dist/index.js";
import { workshop } from "../tools/workshop/actions.mjs";
import { expandProgram, graphExample } from "../tools/workshop/program.mjs";
import { Session } from "../tools/workshop/session.mjs";

const ref = ($node) => ({ $node });
const variable = ($var) => ({ $var });
const unary = (out) => ({ inputs: [["a", "vec3"]], graph: { out } });
const point = (graph, subgraphs = {}) => ({
  version: 1, graph, subgraphs,
  parts: [["post", "iron", ["box", ref("position"), [2, 2, 2]]]],
});
const position = (p) => expandProgram(p).parts[0][2][1];

test("discovered curve, seeded grain and subgraph survive closing, parameter editing and GLB", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "foundry-graph-"));
  const db = join(dir, "beads.db");
  const open = () => new Session(db, { allowModeling: true });
  let session = open();
  t.after(async () => {
    session.close();
    await rm(dir, { recursive: true, force: true });
  });
  const { example: program, guide } = await workshop(session).call("discover", { query: "graph" });
  assert.match(guide, /bezier/);
  assert.deepEqual(program, graphExample);
  await workshop(session).call("create", { request: "beads", base: 0, program });
  const original = await session.read();
  const old = exportGLB(original.scene).bytes;
  session.close();
  session = open();
  const api = workshop(session);
  assert.deepEqual((await api.call("source")).programs[0].program, program);
  assert.deepEqual(exportGLB((await session.read()).scene).bytes, old);
  const change = { request: "rise", base: 1, id: "bead-5", params: { rise: 40 } };
  const edit = await api.call("edit", change);
  assert.deepEqual(edit.report.changed, Array.from({ length: 11 }, (_, i) => "bead-" + (i + 1)));
  assert.equal((await api.call("edit", change)).replayed, true);
  const next = await session.read();
  const xyz = (r) => r.source.parts[6][2][1];
  assert.equal(xyz(next)[1] - xyz(original)[1], 7.5);
  assert.equal(xyz(next)[2], xyz(original)[2]);
  for (const i of [0, 12]) assert.deepEqual(next.scene.meshes[i], original.scene.meshes[i]);
  const asset = exportGLB(next.scene).bytes;
  assert.notDeepEqual(asset, old);
  assert.equal(importGLB(asset).scene.meshes.length, 13);
  await assert.rejects(api.call("edit", { ...change, request: "bad", base: 2, params: { seed: 1.5 } }), /uint32/);
  assert.equal(session.head(), 2);
  await api.call("restore", { base: 2, revision: 1, request: "undo" });
  assert.deepEqual(exportGLB((await session.read()).scene).bytes, old);
});

test("graph order does not affect seeded variation or measured curve samples", () => {
  const p = structuredClone(graphExample);
  p.graph = Object.fromEntries(Object.entries(p.graph).reverse());
  const a = expandProgram(p);
  assert.deepEqual(a, expandProgram(graphExample));
  assert.deepEqual(a.parts[6][2][1], [0, 3.75, 0.566509221913293]);
  p.params.seed++;
  const b = expandProgram(p);
  for (const [i, row] of a.parts.entries()) {
    const x = row[2][1], y = b.parts[i][2][1];
    assert.deepEqual(x.slice(0, 2), y.slice(0, 2));
    assert.notEqual(x[2], y[2]);
  }
});

test("artist adjusts the influence of a guide segment without moving or re-seeding the ribbon", async (t) => {
  const session = new Session();
  t.after(() => session.close());
  const api = workshop(session);
  const { example: program, guide } = await api.call("discover", { query: "graph" });
  assert.match(guide, /closestSegment/);
  assert.match(guide, /falloff/);
  await api.call("create", { base: 0, request: "ribbon", program });
  const before = await session.read();
  const edit = { id: "bead-5", base: 1, params: { reach: 6 }, request: "thin" };
  const { report } = await api.call("edit", edit);
  assert.deepEqual(report.changed, ["bead-4", "bead-5", "bead-7", "bead-8"]);
  const after = await session.read();
  assert.deepEqual(after.scene.materials, before.scene.materials);
  for (const [i, [id, , shape]] of after.source.parts.entries()) {
    const old = before.source.parts[i][2];
    assert.deepEqual(shape[1], old[1]);
    assert.deepEqual(shape[2].slice(1), old[2].slice(1));
    if (report.changed.includes(id)) assert.ok(shape[2][0] < old[2][0]);
    else assert.deepEqual(after.scene.meshes[i], before.scene.meshes[i]);
  }
  await assert.rejects(api.call("edit", {
    ...edit, request: "invalid", base: 2, params: { reach: 0 },
  }), /positive radius/);
  assert.equal(session.head(), 2);
  assert.equal((await session.read()).digest, after.digest);
});

test("nearest-point query clamps both ends and the smooth field uses Euclidean distance", () => {
  const nearest = (p, a, b) => position(point({ position: ["closestSegment", p, a, b] }));
  assert.deepEqual(nearest([-1, 9, 1], [0, 3, 1], [10, 3, 1]), [0, 3, 1]);
  assert.deepEqual(nearest([12, 9, 1], [0, 3, 1], [10, 3, 1]), [10, 3, 1]);
  const [x, y, z] = nearest([2, 1, 7], [0, 0, 0], [3, 4, 0]);
  assert.ok(Math.hypot(x - 1.2, y - 1.6, z) < 1e-12);
  assert.deepEqual(nearest([1, 2, 3], [-6, 3, -1], [1, 2, 3]), [1, 2, 3]);
  const weight = (p) => position(point({
    influence: ["falloff", p, [1, 2, 3], 10],
    position: ["vec", ref("influence"), 0, 0],
  }))[0];
  assert.equal(weight([1, 2, 3]), 1);
  assert.equal(weight([1, 2, 5.5]), 0.84375);
  assert.equal(weight([1, -1, 7]), 0.5);
  assert.equal(weight([1, 2, -7]), 0);
  assert.equal(weight([300, 0, 0]), 0);
});

test("spatial fields refuse malformed sockets, zero-length guides and numeric overflow", () => {
  const origin = [0, 0, 0], start = [-1e308, 0, 0], end = [1e308, 0, 0];
  for (const [op, reason] of [
    [["closestSegment", end, origin, origin], /distinct/],
    [["closestSegment", 5, start, origin], /socket/],
    [["closestSegment", origin, start, end], /finite/],
    [["closestSegment", end, start, origin], /projection overflow/],
    [["falloff", origin, end, -1], /positive radius/],
    [["falloff", origin, end, origin], /socket/],
    [["falloff", start, end, 1], /distance overflow/],
  ]) assert.throws(() => position(point({ position: op })), reason);
});

test("private vector sockets, nested subgraphs, repeated calls and unaliased outputs", () => {
  const p = point({
    position: ["add", ref("m"), ref("n")],
    m: ["call", "direction", [0, 3, 0]],
    n: ["call", "direction", [0, 0, 4]],
  }, {
    direction: unary(["call", "perpendicular", variable("a")]),
    perpendicular: {
      inputs: [["v", "vec3"]],
      graph: {
        plane: ["cross", [1, 0, 0], variable("v")],
        out: ["unit", ref("plane")],
      },
    },
  });
  p.parts[0][2][2] = ref("position");
  const shape = expandProgram(p).parts[0][2];
  assert.deepEqual(shape[1], [0, -1, 1]);
  assert.deepEqual(shape[2], shape[1]);
  assert.notEqual(shape[2], shape[1]);
  p.graph.m = ["call", "direction", 3];
  assert.throws(() => position(p), /socket/);
});

test("typed graph respects loop scope, count evaluation and legacy expressions", () => {
  const p = {
    version: 1,
    graph: {
      count: ["+", variable("i"), 1],
      height: ["+", ref("count"), variable("j")],
      center: ["vec", variable("i"), ref("height"), 0],
    },
    parts: [{
      repeat: 2, index: "i",
      parts: [{
        repeat: ref("count"), index: "j",
        parts: [[{ $id: ["post-", variable("i"), "-", variable("j")] }, "iron",
          ["box", ref("center"), [1, { $op: ["*", 2, ref("height")] }, 1]]]],
      }],
    }],
  };
  const rows = expandProgram(p).parts;
  assert.deepEqual(rows.map((row) => row[2][1]), [[0, 1, 0], [1, 2, 0], [1, 3, 0]]);
  assert.deepEqual(rows.map((row) => row[2][2][1]), [2, 4, 6]);
  p.parts[0].repeat = ref("count");
  assert.throws(() => expandProgram(p), /unknown variable i/);
});

test("preflight rejects disconnected cycles, malformed sockets, bad domains and recursive calls", () => {
  const ok = ["vec", 0, 0, 0];
  for (const [p, message] of [
    [point({ position: ok, a: ["sin", ref("b")], b: ["cos", ref("a")] }), /cycle/],
    [point({ position: ok }, { loop: unary(["call", "loop", variable("a")]) }), /cycle/],
    [point({ position: ok }, { local: unary(["abs", variable("outside")]) }), /undeclared/],
    [point({ position: ["add", ref("no"), [0, 0, 0]] }), /unknown node/],
    [point({ position: ["unit", [0, 0, 0]] }), /nonzero/],
    [point({ position: ["*", [0, 1, 0], 2] }), /socket/],
    [point({ position: ["vec", 0] }), /input count/],
    [point({ position: ["scale", [1e200, 1, 1], 1e200] }), /finite/],
    [point({ position: ["bezier", [0,0,0], [0,0,1], [0,1,1], [1,1,1], 2] }), /bezier/],
    [point({ position: ["constructor", 1] }), /unknown operation/],
    [point({ position: ["call", "missing"] }), /unknown subgraph/],
    [point({ position: ["call", "x"] }, { x: { inputs: [], graph: {} } }), /missing out/],
  ]) assert.throws(() => position(p), message);
});

test("memoization permits wide fan-out while expanding subgraph calls consumes the work budget", () => {
  const dag = { v0: ["vec", 1, 2, 3] };
  for (let i = 1; i <= 60; i++) dag["v" + i] = ["add", ref("v" + (i - 1)), ref("v" + (i - 1))];
  assert.deepEqual(position(point({ ...dag, position: ["scale", ref("v60"), 2 ** -60] })), [1, 2, 3]);
  const groups = { g0: unary(["unit", variable("a")]) };
  for (let i = 1; i <= 25; i++) {
    const call = ["call", "g" + (i - 1), variable("a")];
    groups["g" + i] = {
      inputs: [["a", "vec3"]],
      graph: { x: call, y: call, out: ["add", ref("x"), ref("y")] },
    };
  }
  const p = point({ position: ["call", "g25", [1, 0, 0]] }, groups);
  assert.throws(() => position(p), /budget/);
  Object.assign(p.graph, dag);
  assert.throws(() => position(p), /too many nodes/);
});
