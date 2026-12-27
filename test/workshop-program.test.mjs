import test from "node:test";
import assert from "node:assert/strict";
import { compileStudio, fingerprint } from "../dist/studio.js";
import { exportGLB, importGLB } from "../dist/index.js";
import { expandProgram, programExample } from "../tools/workshop/program.mjs";
import { Session } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";

const variable = ($var) => ({ $var });
const op = (...$op) => ({ $op });
const group = (index, repeat, ...parts) => ({ index, repeat, parts });
const part = (x = 0) => ["small", "brass", ["box", [x, 0, 0], [1, 1, 1]]];
const program = (...parts) => ({ version: 1, parts });

test("program parameters vary one editable assembly deterministically through Studio and GLB", async () => {
  const input = structuredClone(programExample);
  const source = expandProgram(input);
  const first = compileStudio(source);
  const bytes = exportGLB(first).bytes;
  const reopened = importGLB(bytes).scene;
  assert.deepEqual(reopened.nodes.map((n) => n.id), first.nodes.map((n) => n.id));
  assert.equal(reopened.meshes.length, 9);
  assert.equal(reopened.clips.length, 1);
  assert.deepEqual(source.parts.slice(1, 4).map((p) => p[1]), ["enamel", "brass", "enamel"]);
  assert.deepEqual(input, programExample);
  assert.deepEqual(JSON.parse(JSON.stringify(source)), source);
  const repeated = expandProgram(JSON.parse(JSON.stringify(input)));
  assert.equal(await fingerprint(repeated), await fingerprint(source));
  assert.deepEqual(exportGLB(compileStudio(repeated)).bytes, bytes);

  input.params.pitch = 12;
  input.params.blades = 6;
  const changed = compileStudio(expandProgram(input));
  assert.equal(changed.meshes.length, 7);
  assert.deepEqual(changed.meshes[0], first.meshes[0]);
  assert.notDeepEqual(changed.meshes[1].positions, first.meshes[1].positions);
  assert.deepEqual(changed.materials, first.materials);
  assert.deepEqual(changed.clips, first.clips);
});

test("nested counts, polar coordinates, shape choices, material options and joint templates", () => {
  const i = variable("ring"), j = variable("step");
  const count = op("+", 3, i);
  const angle = op("rad", op("/", op("*", 360, j), count));
  const radius = op("*", op("+", 1, i), variable("spacing"));
  const center = [op("*", radius, op("cos", angle)), 2, op("*", radius, op("sin", angle))];
  const data = {
    version: 1,
    params: { spacing: 10 },
    materials: { tile: ["#228899", 0.1, 0.35, [], { clearcoat: op("/", 1, 2) }] },
    joints: [["pivot", [0, 0, 0], [0, 1, 0], op("sqrt", 4), 15]],
    parts: [group("ring", 2, group("step", count, [
      { $id: ["stud-", i, "-", j] },
      "tile",
      { $pick: [i, ["box", center, [2, 2, 2]], ["ellipsoid", center, [1, 1, 1]]] },
      "pivot",
    ]))],
  };
  const source = expandProgram(data);
  assert.deepEqual(source.parts.map((p) => p[0]), [
    "stud-0-0", "stud-0-1", "stud-0-2", "stud-1-0", "stud-1-1", "stud-1-2", "stud-1-3",
  ]);
  assert.deepEqual(source.parts[0][2], ["box", [10, 2, 0], [2, 2, 2]]);
  assert.equal(source.parts[4][2][0], "ellipsoid");
  assert.ok(Math.abs(source.parts[4][2][1][0]) < 1e-10);
  assert.equal(source.parts[4][2][1][2], 20);
  assert.equal(source.materials.tile[4].clearcoat, 0.5);
  assert.equal(compileStudio(source).clips[0].durationMs, 2000);
});

test("discovered program creates, appends, retries, fails atomically and restores via Workshop", async (t) => {
  const session = new Session();
  t.after(() => session.close());
  const api = workshop(session);
  const { guide, example } = await api.call("discover", { query: "program" });
  assert.match(guide, /\$op/);
  const create = { base: 0, request: "wheel", program: example };
  await assert.rejects(api.call("create", { ...create, recipe: {} }), /either/);
  const first = await api.call("create", create);
  assert.deepEqual((await api.call("source")).source, expandProgram(example));
  assert.deepEqual(await api.call("create", create), { ...first, replayed: true });

  const add = {
    base: 1, request: "append",
    program: program(group("i", 2, [
      { $id: ["foot-", variable("i")] }, "brass",
      ["box", [op("-", op("*", 12, variable("i")), 6), 1, 0], [4, 2, 2]],
    ])),
  };
  await assert.rejects(api.call("add", { ...add, materials: {} }), /mixed/);
  await assert.rejects(api.call("add", { ...add, program: program(part(op("/", 1, 0))) }), /finite/);
  const bad = program(["extra", "absent", ["box", [0, 0, 0], [1, 1, 1]]]);
  await assert.rejects(api.call("add", { ...add, program: bad }), /unknown material/);
  assert.equal(session.head(), 1);
  assert.equal((await session.read()).digest, first.scene);
  const next = await api.call("add", add);
  assert.deepEqual(next.report.added, ["foot-0", "foot-1"]);
  assert.deepEqual(await api.call("add", add), { ...next, replayed: true });
  await assert.rejects(api.call("add", { ...add, program: program(part()) }), /already used/);
  assert.equal(session.head(), 2);
  const after = await session.read();
  const before = await session.read(1);
  assert.deepEqual(after.scene.meshes.slice(0, 9), before.scene.meshes);
  assert.deepEqual(after.scene.clips[0].motion.fixed, ["foot-0", "foot-1"]);
  assert.deepEqual(after.scene.clips[0].motion.joints, before.scene.clips[0].motion.joints);
  assert.deepEqual(after.scene.clips[0].tracks, before.scene.clips[0].tracks);
  const restored = await api.call("restore", { base: 2, request: "undo", revision: 1 });
  assert.equal(restored.scene, first.scene);
  assert.equal(restored.recipe, first.recipe);
  assert.deepEqual((await session.read()).source, before.source);
});

test("unknown syntax, malformed numeric expressions, conflicting names and IDs are rejected", () => {
  for (const [expr, reason] of [
    [op("constructor", 0), /unknown operation/],
    [op("random"), /unknown operation/],
    [op("+", 1), /operand count/],
    [op("sqrt", -1), /finite/],
    [op("*", Number.MAX_VALUE, 2), /finite/],
    [op("+", "1", 1), /finite/],
    [Infinity, /finite/],
    [NaN, /finite/],
    [variable("process"), /unknown variable/],
    [{ $eval: ["process.exit()"] }, /unknown expression/],
    [{ $var: "i", extra: 1 }, /one expression/],
    [{ $pick: [-1, 0] }, /invalid choice/],
    [{ $pick: [0, 1, op("/", 0, 0)] }, /finite/],
    [{ $id: ["constructor"] }, /invalid ID/],
    [{ $id: ["a", {}] }, /invalid ID/],
  ]) assert.throws(() => expandProgram(program(part(expr))), reason);
  assert.throws(() => expandProgram({ ...program(part()), script: "run" }), /unknown field/);
  assert.throws(() => expandProgram(program({ ...group("i", 1, part()), extra: 0 })), /invalid repeat/);
  assert.throws(() => expandProgram(program(group("i", 1, group("i", 1, part())))), /duplicate variable/);
  assert.throws(() => expandProgram({ ...program(group("i", 1, part())), params: { i: 2 } }), /duplicate variable/);
  assert.throws(() => expandProgram(program(group("i", 2, part()))), /duplicate node/);
  assert.throws(() => expandProgram({ ...program(part()), joints: [["small", [], [], 1, 1]] }), /duplicate node/);
});

test("accepts only plain data and never calls getters, proxies, iterators or conversions", () => {
  const trap = () => assert.fail("executed input");
  const hostile = [
    Object.create({ $var: "i" }),
    Object.defineProperty({}, "x", { get: trap, enumerable: true }),
    new Proxy({}, { ownKeys: trap, getPrototypeOf: trap }),
    { [Symbol.iterator]: trap },
    { toJSON: trap },
    { toString: trap },
    { valueOf: trap },
    { constructor: "x" },
    { prototype: 1 },
    JSON.parse('{"__proto__":{"injected":1}}'),
    Object.assign([], { extra: trap }),
    new Array(3),
    trap,
  ];
  for (const value of hostile) assert.throws(() => expandProgram(program(part(value))), /^Error: Program:/);
  assert.equal({}.injected, undefined);
});

test("input depth, repeat counts and aggregate work are bounded before row generation", () => {
  const cyclic = program();
  cyclic.parts.push(cyclic);
  assert.throws(() => expandProgram(cyclic), /cycle/);
  let deep = 1;
  for (let i = 0; i < 40; i++) deep = [deep];
  assert.throws(() => expandProgram(program(part(deep))), /deep/);
  assert.throws(() => expandProgram(program(part(new Array(1e8)))), /array too large/);
  for (const count of [0, -1, 1.1, 513, 1e20])
    assert.throws(() => expandProgram(program(group("i", count, part()))), /repeat count/);
  const row = [{ $id: ["a-", variable("i")] }, ...part().slice(1)];
  assert.equal(expandProgram(program(group("i", 512, row))).parts.length, 512);
  assert.throws(() => expandProgram(program(group("i", 32, group("j", 32, row)))), /repeat count/);
  const large = ["fixed", "brass", ["mesh", Array(300).fill([0, 0, 0]), []]];
  assert.throws(() => expandProgram(program(group("i", 512, large))), /output budget/);
});
