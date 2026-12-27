import test from "node:test";
import assert from "node:assert/strict";
import { modifyGeometry, inspectTopology } from "@revinous/foundry/geometry";
import { compileStudio, studioGuide } from "@revinous/foundry/studio";
import { exportGLB, importGLB } from "@revinous/foundry";
import { verify } from "../tools/verify.mjs";
const panel = {
  id: "foil",
  name: "curved foil",
  positions: [0, 0, 2, 1, 0, 2, 1, 1, 2, 0, 1, 2],
  indices: [0, 1, 2, 0, 2, 3],
  uv: [0, 0, 1, 0, 1, 1, 0, 1],
};
// The front face is wound clockwise, behind-center and rear layers must be ignored.
const target = {
  id: "wall",
  positions: [
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 0.5, 0, 1, 0.5, 0, 0, 3, 1, 0, 3, 1, 1, 3, 0,
    1, 3,
  ],
  indices: [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 8, 9, 10, 8, 10, 11],
};
const op = { kind: "shrinkwrap", target, direction: [0, 0, -2], distance: 1.5, offset: 0.125 };
test("first forward hit across seams and windings keeps UVs, name and inputs", () => {
  const before = structuredClone({ panel, op });
  const out = modifyGeometry(panel, [op]);
  assert.deepEqual(out.positions, [0, 0, 1.125, 1, 0, 1.125, 1, 1, 0.625, 0, 1, 0.625]);
  for (const key of ["id", "name", "indices", "uv"]) assert.deepEqual(out[key], panel[key]);
  assert.deepEqual(before, { panel, op });
  assert.deepEqual(modifyGeometry(panel, [{ ...op, direction: [0, 0, -1] }]), out);
});
test("projection handles slanted rays and signed clearance", () => {
  const out = modifyGeometry({ ...panel, positions: [0.5, 0.2, 2, 0.8, 0.2, 2, 0.8, 0.4, 2, 0.5, 0.4, 2] }, [
    { ...op, direction: [-1, 0, -4], offset: -0.01 },
  ]);
  const [x, y, z] = out.positions;
  assert.ok(Math.abs(z - (1 - y / 2 - 0.04 / Math.sqrt(17))) < 1e-6);
  assert.ok(Math.abs(x - (0.5 - (2 - z) / 4)) < 1e-6);
});
test("invalid, edge-on, partially missing, over-budget and clipped projections fail atomically", () => {
  const before = structuredClone(panel);
  for (const v of [
    { distance: 1.49 },
    { distance: 0 },
    { direction: [1, 0, 0] },
    { direction: [0, 0, 0] },
    { offset: Infinity },
    { target: null },
    { target: { ...target, indices: [99, 0, 1] } },
  ]) {
    assert.throws(() => modifyGeometry(panel, [{ ...op, ...v }]));
  }
  assert.throws(() => modifyGeometry(panel, [op], { samples: 25 }), /budget/);
  assert.throws(() => modifyGeometry(panel, [op], { triangles: 4 }), /budget/);
  assert.throws(
    () => modifyGeometry({ ...panel, positions: [...panel.positions.slice(0, 9), 0, 1.1, 2] }, [op]),
    /misses/,
  );
  assert.deepEqual(panel, before);
});
const plate = [
  "mesh",
  [
    [-18, -7, 50],
    [18, -7, 50],
    [18, 7, 50],
    [-18, 7, 50],
  ],
  [
    [0, 1, 2],
    [0, 2, 3],
  ],
];
const recipe = {
  version: 1,
  materials: { blue: ["#113d78", 0.2, 0.2], gold: ["#efa34e", 0.74, 0.19] },
  parts: [
    ["case", "blue", ["ellipsoid", [0, 0, 0], [40, 30, 35]], "rocker"],
    [
      "foil",
      "gold",
      [
        "stack",
        plate,
        [
          ["subdivide", 4, "linear"],
          ["shrinkwrap", "case", [0, 0, -1], 50, 0.5],
          ["solidify", 0.4, 1],
        ],
      ],
      "rocker",
    ],
  ],
  joints: [["rocker", [0, 0, 0], [0, 1, 0], 4, 8]],
};
test("a fitted solid inlay follows its host on recompile, moves on the same joint and survives GLB", async () => {
  assert.match(studioGuide, /shrinkwrap/);
  const scene = compileStudio(recipe),
    foil = scene.meshes[1];
  const depth = foil.positions.filter((_, i) => i % 3 === 2);
  assert.ok(Math.max(...depth) - Math.min(...depth) > 0.003);
  const top = inspectTopology(foil);
  for (const key of ["boundaryEdges", "inconsistentEdges", "nonManifoldEdges", "degenerateFaces"])
    assert.equal(top[key], 0);
  const altered = structuredClone(recipe);
  altered.parts[0][2][2][2] = 38;
  assert.notDeepEqual(compileStudio(altered).meshes[1].positions, foil.positions);
  const bytes = exportGLB(scene).bytes;
  assert.deepEqual(exportGLB(compileStudio(JSON.parse(JSON.stringify(recipe)))).bytes, bytes);
  const reopened = importGLB(bytes).scene;
  assert.equal(reopened.nodes.find((n) => n.id === "foil").parentId, "rocker");
  assert.equal(reopened.nodes.find((n) => n.id === "foil").materialId, "gold");
  assert.deepEqual(reopened.meshes[1].positions, foil.positions);
  await verify(scene);
});
test("Studio rejects cross-joint drift, self-reference, unknown and forward references", () => {
  const other = structuredClone(recipe);
  other.parts[1].pop();
  assert.throws(() => compileStudio(other), /same joint/);
  for (const ref of ["foil", "absent"]) {
    const bad = structuredClone(recipe);
    bad.parts[1][2][2][1][1] = ref;
    assert.throws(() => compileStudio(bad), /earlier part/);
  }
  assert.throws(() => compileStudio({ ...recipe, parts: recipe.parts.slice().reverse() }), /earlier part/);
});
