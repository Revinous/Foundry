import { vesper } from "../examples/vesper.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { buildGeometry, modifyGeometry, inspectTopology } from "@revinous/foundry/geometry";
import { compileStudio, studioGuide } from "@revinous/foundry/studio";
import { exportGLB, importGLB } from "@revinous/foundry";
import { verify } from "../tools/verify.mjs";
const sheet = {
  id: "panel",
  positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
  indices: [0, 1, 2, 0, 2, 3],
  uv: [0, 0, 1, 0, 1, 1, 0, 1],
};
const wall = { kind: "solidify", thickness: 0.125 };
function closed(mesh, n) {
  const t = inspectTopology(mesh);
  assert.equal(t.triangles, n);
  for (const key of ["boundaryEdges", "inconsistentEdges", "nonManifoldEdges", "degenerateFaces"])
    assert.equal(t[key], 0, key);
}
const nets = [0, 1, 2, 3];
const rows = nets.map((y) => nets.map((x) => [x * 10, y * 8, x === 1 || x === 2 ? y * 3 : 0]));
const shape = { kind: "patch", rows, segments: [12, 16], thickness: 0.4 };
const recipe = {
  version: 1,
  materials: { bronze: ["#9d5b20", 0.7, 0.4] },
  parts: [
    ["foil", "bronze", ["patch", rows, shape.segments, shape.thickness], "hinge"],
    [
      "plate",
      "bronze",
      [
        "stack",
        [
          "mesh",
          [
            [1, 0, 0],
            [11, 0, 0],
            [11, 10, 0],
            [1, 10, 0],
          ],
          [
            [0, 1, 2],
            [0, 2, 3],
          ],
        ],
        [
          ["solidify", 0.5, 1],
          ["translate", [0, 0, -3]],
        ],
      ],
    ],
  ],
  joints: [["hinge", [0, 0, 0], [0, 1, 0], 4, 7]],
};
test("solidify preserves front, back and UVs while closing every boundary", () => {
  const base = structuredClone(sheet);
  for (const offset of [-1, 0, 1]) {
    const m = modifyGeometry(sheet, [{ ...wall, offset }]);
    closed(m, 12);
    assert.equal(m.id, sheet.id);
    assert.deepEqual(m.uv, sheet.uv.concat(sheet.uv));
    assert.equal(m.positions[2], ((1 + offset) * wall.thickness) / 2);
    assert.equal(m.positions[14], ((offset - 1) * wall.thickness) / 2);
    assert(m.normals[2] > 0 && m.normals[14] < 0);
  }
  assert.deepEqual(sheet, base);
});
test("solidify closes the outer rim and the rim of a hole without filling it", () => {
  const m = {
    id: "ring",
    positions: [-2, -2, 0, 2, -2, 0, 2, 2, 0, -2, 2, 0, -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
    indices: [],
  };
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    m.indices.push(i, j, j + 4, i, j + 4, i + 4);
  }
  const out = modifyGeometry(m, [wall]);
  closed(out, 32);
  assert.throws(() => modifyGeometry(out, [wall]), /open indexed/);
});
test("solidify rejects bad topology, folds, precision loss and excess cost atomically", () => {
  const m = structuredClone(sheet);
  const split = {
    id: "split",
    positions: [...sheet.positions, 0, 0, 0, 1, 1, 0],
    indices: [0, 1, 2, 4, 5, 3],
  };
  assert.throws(() => modifyGeometry(split, [wall]), /weld/);
  for (const op of [
    { offset: 2 },
    { offset: null },
    { thickness: 0 },
    { thickness: NaN },
    { thickness: 1e-80 },
    { bad: true },
  ]) {
    assert.throws(() => modifyGeometry(sheet, [{ ...wall, ...op }]));
  }
  const bow = {
    id: "bow",
    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, -1, 0, 0, 0, -1, 0],
    indices: [0, 1, 2, 0, 3, 4],
  };
  assert.throws(() => modifyGeometry(bow, [wall]), /fan/);
  assert.throws(() => modifyGeometry({ ...sheet, indices: [0, 1, 2, 0, 3, 2] }, [wall]), /winding/);
  assert.throws(() => modifyGeometry(sheet, [wall], { triangles: 11 }), /budget/);
  assert.throws(() => modifyGeometry(sheet, [wall], { samples: 9 }), /budget/);
  assert.deepEqual(sheet, m);
});
test("bicubic sheet interpolates the corners and bows at the centre", () => {
  const mesh = buildGeometry({ id: "panel", shape });
  closed(mesh, 4 * (12 * 16 + 12 + 16));
  const mid = (8 * 13 + 6) * 3,
    n = mesh.positions.length / 2;
  for (const [i, q] of [
    [0, [0, 0, 0]],
    [mid, [15, 12, 3.375]],
    [n - 3, [30, 24, 0]],
  ]) {
    for (let j = 0; j < 3; j++)
      assert(Math.abs((mesh.positions[i + j] + mesh.positions[n + i + j]) / 2 - q[j]) < 1e-5);
  }
  for (const change of [
    { segments: [2, 3] },
    { rows: rows.slice(1) },
    { segments: [1e6, 1e6] },
    { rows: rows.map(() => rows[0]) },
  ]) {
    assert.throws(() => buildGeometry({ id: "panel", shape: { ...shape, ...change } }));
  }
});
test("Studio converts millimetres once and keeps the editable panel in motion through GLB", async () => {
  assert(studioGuide.includes('["patch"') && studioGuide.includes('["solidify"'));
  const model = compileStudio(recipe);
  const foil = model.meshes[0];
  assert(Math.abs(Math.max(...foil.positions) - 0.03) < 0.0003);
  closed(foil, 4 * (12 * 16 + 12 + 16));
  closed(model.meshes[1], 12);
  const saved = exportGLB(model).bytes;
  assert.deepEqual(saved, exportGLB(compileStudio(JSON.parse(JSON.stringify(recipe)))).bytes);
  const restored = importGLB(saved).scene;
  assert.equal(restored.meshes[0].id, foil.id);
  assert.equal(restored.clips.length, 1);
  await verify(model);
});

test("Vesper keeps the same components while the camber and both hinge tracks change", () => {
  const a = compileStudio(vesper({ camber: 3, lift: 10 }));
  const b = compileStudio(vesper({ camber: 15, lift: 68 }));
  assert.equal(a.meshes.length, 178);
  assert.equal(a.nodes.filter((n) => n.parentId).length, 148);
  assert.deepEqual(a.nodes, b.nodes);
  assert.deepEqual(a.materials, b.materials);
  assert.notDeepEqual(a.clips, b.clips);
  const bent = a.meshes.filter((m, i) => m.positions.some((v, j) => v !== b.meshes[i].positions[j]));
  assert(bent.length > 100);
  assert(bent.every((m) => a.nodes.some((n) => n.meshId === m.id && n.parentId)));
});
test("one bounded diagnostic identifies independently folded patches only", () => {
  const coords = [0, 1, 2, 3];
  const grid = coords.map((y) =>
    coords.map((x) => [x * 10, y * 10 - (x === 3 && y === 3 ? 15 : 0), x * y * 0.3]),
  );
  const bad = ["patch", grid, [8, 8], 0.2];
  const good = ["patch", rows, [10, 10], 0.2];
  const doc = {
    version: 1,
    materials: { ink: ["#112233", 0, 0.4] },
    joints: [],
    parts: [
      ["front", "ink", bad],
      ["side", "ink", good],
      ["back", "ink", ["stack", bad, [["translate", [3, 0, 0]]]]],
    ],
  };
  const snapshot = structuredClone(doc);
  assert.throws(() => compileStudio(doc), { message: 'Folded panels ["front","back"]' });
  assert.deepEqual(snapshot, doc);
  assert.throws(() => compileStudio({ ...doc, parts: doc.parts.slice(0, 2) }), /front: solidify/);
  const many = Array.from({ length: 120 }, (_, i) => ["bent-panel-" + i, "ink", bad]);
  assert.throws(
    () => compileStudio({ ...doc, parts: many }),
    (e) => {
      const list = JSON.parse(e.message.slice("Folded panels ".length));
      return e.message.length <= 280 && list.length > 1 && list.every((id, i) => id === many[i][0]);
    },
  );
});
