import test from "node:test";
import assert from "node:assert/strict";
import { buildGeometry, inspectTopology } from "@revinous/foundry/geometry";
import { compileStudio } from "@revinous/foundry/studio";
import { exportGLB } from "@revinous/foundry";
import { verify } from "../tools/verify.mjs";

// U with two inward corners. A fan rooted at the first vertex would cover the opening.
const notch = [
  [0, 0],
  [8, 0],
  [8, 8],
  [6, 8],
  [6, 3],
  [2, 3],
  [2, 8],
  [0, 8],
];
const build = (profile, radius, limits) =>
  buildGeometry(
    {
      id: "notch",
      shape: { kind: "extrude", profile, height: 6, ...(radius ? { bevel: { segments: 4, radius } } : {}) },
    },
    limits,
  );
test("concave extrusion keeps the opening clear for every starting corner", () => {
  for (let start = 0; start < notch.length; start++) {
    const m = build([...notch.slice(start), ...notch.slice(0, start)]);
    const topo = inspectTopology(m);
    assert.equal(
      topo.boundaryEdges + topo.nonManifoldEdges + topo.inconsistentEdges + topo.degenerateFaces,
      0,
    );
    const areas = [0, 0];
    for (let i = 0; i < m.indices.length; i += 3) {
      const [a, b, c] = m.indices.slice(i, i + 3).map((k) => m.positions.slice(k * 3, k * 3 + 3));
      if (a[1] !== b[1] || a[1] !== c[1]) continue;
      const area = ((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) / 2;
      assert(a[1] === 0 ? area > 0 : area < 0);
      areas[a[1] / 6] += area;
    }
    assert.deepEqual(areas, [44, -44]);
  }
});
test("beveled concavity survives stack edits and GLB export", async () => {
  const data = {
    version: 1,
    parts: [
      [
        "notch",
        "steel",
        ["stack", ["extrude", [0, 0, 0], notch, 6, 0.5], [["rotate", 90, [0, 0, 0], [1, 0, 0]]]],
      ],
    ],
    materials: { steel: ["#aabbcc", 0.6, 0.36] },
    joints: [],
  };
  const scene = compileStudio(data);
  await verify(scene);
  assert.deepEqual(exportGLB(scene).bytes, exportGLB(compileStudio(structuredClone(data))).bytes);
});
test("a bevel cannot bridge a thin neck, or admit an ambiguous outline", () => {
  const neck = [
    [0, 0],
    [6, 0],
    [6, 2.5],
    [10, 2.5],
    [10, 0],
    [16, 0],
    [16, 6],
    [10, 6],
    [10, 3.5],
    [6, 3.5],
    [6, 6],
    [0, 6],
  ];
  assert.ok(build(neck, 0.4));
  assert.throws(() => build(neck, 0.6), /channel/);
  assert.throws(() => build([...notch].reverse()));
  assert.throws(() =>
    build([
      [0, 0],
      [5, 0],
      [5, 5],
      [2, -1],
      [0, 5],
    ]),
  );
  assert.throws(() => build([...notch, notch[0]]));
  assert.throws(() => build(notch, 0, { samples: 63 }), /budget/);
  assert.throws(() => build(notch, 1.3), /collapsed/);
});
