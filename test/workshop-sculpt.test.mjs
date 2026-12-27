import test from "node:test";
import assert from "node:assert/strict";
import { compileStudio, fingerprint } from "@revinous/foundry/studio";
import { exportGLB, importGLB, sceneDigest } from "@revinous/foundry";
import { discover } from "../tools/workshop/catalog.mjs";
import { sculpt } from "../tools/workshop/sculpt.mjs";

test("every advertised Studio technique supplies a small executable, isolated recipe", () => {
  const list = discover();
  assert.deepEqual(discover("*"), list);
  assert.equal(new Set(list.map((row) => row.name)).size, list.length);
  assert.ok(list.length >= 30);
  for (const { name, purpose } of list) {
    const results = discover(name);
    assert.equal(results.length, 1);
    const [item] = results;
    assert.equal(item.purpose, purpose);
    assert.ok(item.signature.length && item.name === name);
    assert.ok(compileStudio(item.example).meshes.length);
    item.example.parts.length = 0;
    assert.ok(discover(name)[0].example.parts.length);
  }
});

test("discovery ranks relevant operations from intent without guessing an unknown name", () => {
  for (const [prompt, name] of [
    ["wrap a badge onto a curved surface", "shrinkwrap"],
    ["give the wings thickness", "solidify"],
    ["add spokes around a wheel", "radial"],
    ["sculpt a small dent", "brush"],
    ["make the windmill turn continuously", "rotor"],
    ["soften edges", "box"],
    ["bend the body with a cage", "lattice"],
    ["sweep", "sweep"],
  ]) {
    const items = discover(prompt);
    assert.equal(items[0]?.name, name, prompt);
    assert.ok(items.length <= 3);
  }
  assert.deepEqual(discover("do you know about watercolor?"), []);
  assert.throws(() => discover({}), /name or artistic intent/);
});

const spec = {
  part: "piece",
  brush: "inflate",
  points: [[6, 10, 8]],
  radius: 4,
  strength: 0.15,
  refine: true,
  symmetry: "x",
};

function fixture() {
  const model = discover("ellipsoid")[0].example;
  model.parts[0].push("pivot");
  model.parts.push(["anchor", "bronze", ["box", [0, 0, 0], [30, 1, 30]]]);
  model.joints.push(["pivot", [0, 10, 0], [0, 1, 0], 3, 20]);
  return model;
}

test("mirrored local refinement moves original vertices on both sides, outside vertices stay put", async () => {
  const original = fixture();
  const snapshot = JSON.stringify(original);
  const before = compileStudio(original);
  const { source, report } = await sculpt(original, spec);
  assert.equal(JSON.stringify(original), snapshot);
  assert.equal(report.samples, 2);
  assert.equal(report.previous, await fingerprint(original));
  assert.equal(report.revision, await fingerprint(source));
  assert.ok(report.afterTriangles > report.beforeTriangles);
  const after = compileStudio(JSON.parse(JSON.stringify(source)));
  assert.equal(report.scene, await sceneDigest(after));
  assert.deepEqual(after.clips, before.clips);
  assert.deepEqual(after.materials, before.materials);
  assert.deepEqual(after.meshes[1], before.meshes[1]);
  const positions = before.meshes[0].positions;
  let left = 0,
    right = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.slice(i, i + 3).map((mm) => mm * 1000);
    const delta = Math.hypot(
      ...positions.slice(i, i + 3).map((v, k) => v - after.meshes[0].positions[i + k]),
    );
    if (delta > 1e-9) {
      assert.ok(Math.hypot(Math.abs(x) - 6, y - 10, z - 8) < spec.radius);
      if (x < 0) left++;
      else right++;
    }
  }
  assert.ok(left > 0 && left === right);
  const bytes = exportGLB(after).bytes;
  assert.deepEqual(exportGLB(importGLB(bytes).scene).bytes, bytes);
});

test("every brush appends to an existing stack and on-plane or repeated samples apply once", async () => {
  const parent = (await sculpt(fixture(), spec)).source;
  const previous = structuredClone(parent.parts[0][2][2]);
  for (const brush of ["inflate", "smooth", "carve", "pinch"]) {
    const { source, report } = await sculpt(parent, {
      ...spec,
      brush,
      symmetry: "y",
      plane: 10,
      points: [
        [6, 10, 8],
        [6, 10, 8],
      ],
      refine: false,
    });
    assert.equal(report.samples, 1);
    assert.equal(report.beforeTriangles, report.afterTriangles);
    const ops = source.parts[0][2][2];
    assert.equal(ops.at(-1)[1], brush);
    assert.deepEqual(ops.slice(0, -1), previous);
  }
});

test("failed strokes leave the recipe and dependent parts intact", async () => {
  const source = fixture(),
    bytes = JSON.stringify(source);
  for (const patch of [
    { part: "gone" },
    { part: "pivot" },
    { strength: 2 },
    { plane: NaN },
    { symmetry: "xy" },
    { points: [[99, 99, 99]] },
    { points: [[1, NaN, 2]] },
    { points: [] },
    { radius: 0 },
    { unknown: true },
  ])
    await assert.rejects(sculpt(source, { ...spec, ...patch }));
  assert.equal(JSON.stringify(source), bytes);
  const fitted = discover("shrinkwrap")[0].example;
  const original = JSON.stringify(fitted);
  await assert.rejects(
    sculpt(fitted, {
      part: "host",
      brush: "inflate",
      points: [[0, 10, 10]],
      radius: 4,
      strength: 0.15,
    }),
    /dependent part piece/,
  );
  assert.equal(JSON.stringify(fitted), original);
});
