import test from "node:test";
import assert from "node:assert/strict";
import { buildGeometry, modifyGeometry, inspectTopology } from "@revinous/foundry/geometry";
import { compileStudio, studioGuide } from "@revinous/foundry/studio";
import { verify } from "../tools/verify.mjs";
import { exportGLB } from "@revinous/foundry";
const origin = [0, 0, 0],
  cage = {
    kind: "lattice",
    min: [-1, -1, -1],
    max: [1, 1, 1],
    offsets: [
      [
        [1, 1, 1],
        [0, 0, 0.4],
      ],
    ],
  };
const panel = (id, start, end) => ({
  id,
  positions: [start, 0, 0, end, 0, 0, start, 1, 0, end, 1, 0],
  indices: [0, 1, 2, 1, 3, 2],
  uv: [0, 0, 1, 0, 0, 1, 1, 1],
});

test("a common quadratic lattice keeps separate panels joined without welding their UVs", () => {
  const left = panel("left", -1, 0),
    right = panel("right", 0, 1);
  const a = modifyGeometry(left, [cage]),
    b = modifyGeometry(right, [cage]);
  assert.deepEqual(a.positions.slice(3, 6), b.positions.slice(0, 3));
  assert.deepEqual(a.positions.slice(9, 12), b.positions.slice(6, 9));
  assert.equal(a.positions[5], Math.fround(0.4 / 8));
  assert.deepEqual(a.uv, left.uv);
  assert.deepEqual(b.indices, right.indices);
  assert.equal(left.positions[5], 0);
  assert.deepEqual(cage.offsets[0][1], [0, 0, 0.4]);
  const edge = modifyGeometry(panel("edge", 1, 2), [
    {
      ...cage,
      offsets: [
        [
          [2, 1, 1],
          [0, 0, 0.16],
        ],
      ],
    },
  ]);
  assert.equal(edge.positions[2], Math.fround(0.04));
  assert.equal(edge.positions[5], edge.positions[2]);
});

test("cage survives rest-space rigging, mm conversion and GLB replay", async () => {
  const min = [-10, -10, -10],
    max = [10, 10, 10],
    control = [
      [
        [1, 2, 1],
        [0, 0, 3],
      ],
    ];
  const post = [
    "extrude",
    [0, -10, 0],
    [
      [-5, -5],
      [5, -5],
      [5, 5],
      [-5, 5],
    ],
    20,
  ];
  const op = ["lattice", min, max, control];
  const input = {
    version: 1,
    materials: { bronze: ["#cf8945", 0.65, 0.35] },
    parts: [["face", "bronze", ["stack", post, [["subdivide", 2, "linear"], op]], "pivot"]],
    joints: [["pivot", origin, [1, 0, 0], 4, 30]],
  };
  const scene = compileStudio(input),
    mesh = scene.meshes[0];
  const exact = buildGeometry({
    id: "probe",
    shape: {
      kind: "extrude",
      height: 0.02,
      profile: [
        [-0.005, -0.005],
        [0.005, -0.005],
        [0.005, 0.005],
        [-0.005, 0.005],
      ],
    },
    modifiers: [
      { kind: "subdivide", levels: 2, scheme: "linear" },
      {
        kind: "lattice",
        min: [-0.01, 0, -0.01],
        max: [0.01, 0.02, 0.01],
        offsets: [
          [
            [1, 2, 1],
            [0, 0, 0.003],
          ],
        ],
      },
    ],
  });
  const maxZ = (m) => Math.max(...m.positions.filter((_, i) => i % 3 === 2));
  assert.ok(Math.abs(maxZ(exact) - maxZ(mesh)) < 1e-8);
  assert.ok(maxZ(mesh) > 0.005);
  const t = inspectTopology(mesh);
  assert.equal(t.boundaryEdges + t.nonManifoldEdges + t.degenerateFaces, 0);
  const copy = JSON.parse(JSON.stringify(input));
  assert.deepEqual(exportGLB(scene).bytes, exportGLB(compileStudio(copy)).bytes);
  await verify(scene);
  assert.ok(studioGuide.includes('"lattice"'));
  copy.parts[0][2][2][1][3] = [
    [
      [1, 2, 1],
      [0, 0, 30],
    ],
  ];
  assert.throws(() => compileStudio(copy), /cage/);
});
test("simple shear can be strong, opposing shears that collapse a plane fail", () => {
  const mesh = panel("probe", -1, 0);
  const x = [],
    y = [];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++) {
        x.push([
          [i, j, k],
          [2 * (j - 1), 0, 0],
        ]);
        y.push([
          [i, j, k],
          [j - 1, i - 1, 0],
        ]);
      }
  assert.equal(modifyGeometry(mesh, [{ ...cage, offsets: x }]).positions[6], 1);
  assert.throws(() => modifyGeometry(mesh, [{ ...cage, offsets: y }]), /unsafe cage/);
});

test("invalid, repeated, unsafe and over-budget lattice edits cannot replace input", () => {
  const mesh = panel("probe", -1, 0),
    original = structuredClone(mesh);
  for (const overrides of [
    { offsets: [] },
    { offsets: [...cage.offsets, ...cage.offsets] },
    { min: cage.max },
    { offsets: [[[0.5, 0, 1], origin]] },
    { offsets: [[[3, 0, 1], origin]] },
    { offsets: [[origin, [Infinity, 0, 0]]] },
    { offsets: [[origin, [3, 0, 0]]] },
    { offsets: [[origin, [0, 0, 0], 1]] },
  ]) {
    assert.throws(() => modifyGeometry(mesh, [{ ...cage, ...overrides }]));
  }
  assert.throws(() => modifyGeometry(mesh, [cage, cage], { samples: 7 }), /budget/);
  assert.deepEqual(mesh, original);
});
