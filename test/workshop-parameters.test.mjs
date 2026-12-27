import assert from "node:assert/strict";
import test from "node:test";
import { compileStudio } from "../dist/studio.js";
import { edit } from "../tools/workshop/model.mjs";
import { reparameterize } from "../tools/workshop/parameters.mjs";
import { expandProgram, programExample } from "../tools/workshop/program.mjs";

test("pitch changes retain a local finish, edited hub, extra parts and re-keyed motion on reopen", async () => {
  const program = structuredClone(programExample);
  const { source } = await edit(expandProgram(program), {
    id: "vane-0",
    finish: ["#663322", 0.7, 0.3, [], { clearcoat: 0.6, clearcoatRoughness: 0.1 }],
  });
  assert.notEqual(source.parts[1][1], "enamel");
  source.parts[0][2][3] = 7;
  source.parts.splice(2, 0, ["stand", "brass", ["box", [0, -2, 0], [10, 4, 10]]]);
  source.joints[0][4].easing = "smoothstep";
  const original = structuredClone(source);
  const before = compileStudio(source);
  const result = reparameterize(source, program, { pitch: 12 });
  assert.deepEqual(source, original);
  assert.deepEqual(program, programExample);
  assert.deepEqual(result.program.params, { blades: 8, pitch: 12 });
  assert.deepEqual(result.changed, Array.from({ length: 8 }, (_, i) => "vane-" + i));
  const reopened = JSON.parse(JSON.stringify(result));
  const after = compileStudio(reopened.source);
  assert.deepEqual(after.nodes, before.nodes);
  assert.deepEqual(after.materials, before.materials);
  assert.deepEqual(after.clips, before.clips);
  for (const [i, mesh] of before.meshes.entries()) {
    if (result.changed.includes(mesh.id)) assert.notDeepEqual(after.meshes[i].positions, mesh.positions);
    else assert.deepEqual(after.meshes[i], mesh);
  }
  const undo = reparameterize(reopened.source, reopened.program, { pitch: program.params.pitch });
  assert.deepEqual(undo.source, original);
  assert.deepEqual(undo.program, program);
});

test("an added program can use external materials and a manually attached joint", () => {
  const program = {
    version: 1,
    params: { width: 4 },
    parts: [["badge", "brass", ["box", [0, 25, 5], [{ $var: "width" }, 3, 1]]]],
  };
  const source = expandProgram(programExample);
  source.parts.push([...expandProgram(program).parts[0], "wheel"]);
  const result = reparameterize(source, program, { width: 5 });
  assert.deepEqual(result.changed, ["badge"]);
  assert.deepEqual(result.source.parts.at(-1), ["badge", "brass", ["box", [0, 25, 5], [5, 3, 1]], "wheel"]);
  assert.deepEqual(compileStudio(result.source).clips, compileStudio(source).clips);
  assert.deepEqual(reparameterize(result.source, result.program, { width: 5 }).changed, []);
});

test("a late manual geometry conflict blocks the whole update without losing the manual stack", () => {
  const source = expandProgram(programExample);
  source.parts.at(-1)[2][2].push(["translate", [1, 0, 0]]);
  const original = structuredClone(source);
  assert.throws(() => reparameterize(source, programExample, { pitch: 8 }), /conflict at vane-7/);
  assert.deepEqual(source, original);
});

test("binding requires the original output membership, IDs and relative order", () => {
  const source = expandProgram(programExample);
  assert.throws(() => reparameterize(source, programExample, { blades: 7 }), /membership/);
  for (const parts of [source.parts.slice(1), [...source.parts, source.parts[0]], source.parts.toReversed()]) {
    assert.throws(() => reparameterize({ ...source, parts }, programExample, { pitch: 7 }), /membership|order/);
  }
  const program = structuredClone(programExample);
  program.parts[0][0] = { $id: ["hub-", { $var: "pitch" }] };
  assert.throws(() => reparameterize(expandProgram(program), program, { pitch: 7 }), /part ID/);
});

test("a geometric parameter cannot also replace a finish, track or binding", () => {
  const pitch = { $var: "pitch" };
  for (const [replace, reason] of [
    [(p) => p.materials.brass[1] = { $op: ["/", pitch, 100] }, /materials/],
    [(p) => p.joints[0][3] = pitch, /timing/],
    [(p) => p.parts[0][1] = { $pick: [pitch, "brass", "enamel"] }, /material or joint binding/],
    [(p) => p.parts[0][3] = { $pick: [pitch, "wheel", "other"] }, /material or joint binding/],
  ]) {
    const program = structuredClone(programExample);
    program.params.pitch = 0;
    replace(program);
    assert.throws(() => reparameterize(expandProgram(program), program, { pitch: 1 }), reason);
  }
});

test("overrides must be named finite scalar data and never invoke input code", () => {
  const source = expandProgram(programExample);
  const trap = () => assert.fail("executed input");
  for (const params of [
    null, {}, [], { unknown: 1 }, { pitch: "3" }, { pitch: NaN }, { pitch: Infinity },
    { pitch: { $var: "blades" } }, JSON.parse('{"__proto__":1}'),
    Object.defineProperty({}, "pitch", { get: trap, enumerable: true }),
    new Proxy({}, { ownKeys: trap, getPrototypeOf: trap }),
  ]) assert.throws(() => reparameterize(source, programExample, params), /^Error: Program:/);
});
