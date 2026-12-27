import assert from "node:assert/strict";
import test from "node:test";
import { inspectTopology, modifyGeometry } from "@revinous/foundry/geometry";
import { compileStudio } from "@revinous/foundry/studio";
import { discover } from "../tools/workshop/catalog.mjs";
import { Session } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";
import { verify } from "../tools/verify.mjs";

// Independent chart indices on the shared diagonal exercise the welded falloff.
const panel = {
  id: "panel",
  positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0],
  indices: [0, 1, 2, 3, 4, 5],
  uv: [0, 0, 0.5, 0, 0.5, 1, 1, 1, 0.5, 1, 0.5, 0],
};
const patch = { centers: [[0, 0, 0]], radius: 2 };
const stroke = { kind: "sculpt", brush: "inflate", ...patch, strength: 0.1 };
const shield = { centers: [[0, 0, 0]], radius: 0.5 };

test("stroke masks preserve split seams, feather displacement and invert a union exactly once", () => {
  const input = structuredClone(panel);
  const open = modifyGeometry(panel, [stroke]);
  const mask = {
    ...shield,
    centers: [
      [0, 0, 0],
      [0, 0, 0],
    ],
    feather: 1,
  };
  const soft = modifyGeometry(panel, [{ ...stroke, mask }]);
  const inverse = modifyGeometry(panel, [{ ...stroke, mask: { ...mask, invert: true } }]);
  assert.equal(soft.positions[2], 0);
  assert.equal(soft.positions[5], open.positions[5] / 2);
  for (let i = 2; i < panel.positions.length; i += 3)
    assert(Math.abs(soft.positions[i] + inverse.positions[i] - open.positions[i]) < 1e-8);
  for (const result of [soft, inverse]) {
    assert.deepEqual(result.uv, panel.uv);
    assert.deepEqual(result.indices, panel.indices);
    assert.equal(result.positions[8], result.positions[11]);
    assert.equal(result.positions[2], result.positions[17]);
  }
  const union = modifyGeometry(panel, [
    {
      ...stroke,
      mask: {
        ...shield,
        centers: [
          [0, 0, 0],
          [1, 1, 0],
        ],
      },
    },
  ]);
  assert.equal(union.positions[8], 0);
  assert.equal(union.positions[2], 0);
  assert.equal(union.positions[5], open.positions[5]);
  assert.deepEqual(panel, input);
});

test("re-evaluation protects new vertices after refinement across every sculpt brush", () => {
  const mesh = modifyGeometry(panel, [{ kind: "refine", ...patch }]);
  const mask = { centers: [[0.5, 0.5, 0]], radius: 0.2 };
  for (const brush of ["inflate", "carve", "smooth", "pinch", "detail"]) {
    const op = { ...stroke, brush, mask, ...(brush === "detail" ? { seed: 5, spacing: 0.3 } : {}) };
    const result = modifyGeometry(mesh, [op]);
    assert.notDeepEqual(result.positions, mesh.positions);
    assert.deepEqual(inspectTopology(result), inspectTopology(mesh));
    let protectedCorners = 0;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      if (mesh.positions[i] === 0.5 && mesh.positions[i + 1] === 0.5) {
        assert.deepEqual(result.positions.slice(i, i + 3), [0.5, 0.5, 0]);
        protectedCorners++;
      }
    }
    assert.equal(protectedCorners, 2);
  }
});

test("a mirrored brush can leave just one side protected", () => {
  const across = { id: "across", positions: [-1, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] };
  const op = { ...stroke, centers: [[1, 0, 0]], radius: 0.5, mirrorX: true };
  const open = modifyGeometry(across, [op]);
  const partial = modifyGeometry(across, [{ ...op, mask: { ...shield, centers: [[-1, 0, 0]] } }]);
  assert.equal(partial.positions[2], 0);
  assert(partial.positions[5] > 0);
  assert.equal(partial.positions[5], open.positions[5]);
});

test("invalid masks cannot silently unmask a stroke or bypass sampling limits", () => {
  for (const mask of [
    null,
    undefined,
    [],
    {},
    { ...shield, radius: 0 },
    { ...shield, radius: "2" },
    { ...shield, centers: [] },
    { ...shield, centers: [[0, 0, NaN]] },
    { ...shield, centers: new Array(1) },
    { ...shield, invert: "false" },
    { ...shield, feather: -1 },
    { ...shield, feather: null },
    { ...shield, surprise: true },
  ])
    assert.throws(() => modifyGeometry(panel, [{ ...stroke, mask }]));
  assert.throws(
    () => modifyGeometry(panel, [{ ...stroke, mask: { ...shield, radius: 4 } }]),
    /no vertices moved/,
  );
  assert.throws(() => modifyGeometry(panel, [{ kind: "refine", ...patch, mask: shield }]), /unknown field/);
  assert.throws(() => modifyGeometry(panel, [{ ...stroke, mask: shield }], { samples: 11 }), /budget/);
  assert.doesNotThrow(() => modifyGeometry(panel, [{ ...stroke, mask: shield }], { samples: 12 }));
});

test("Workshop keeps the masked edit in mm, rejects invalid revisions and exports its baked result", async (t) => {
  const session = new Session();
  t.after(() => session.close());
  const api = workshop(session);
  const recipe = discover("poly")[0].example;
  await api.call("create", { base: 0, request: "initial", recipe });
  const before = await session.read();
  const mask = { centers: [[0, 0, 0]], radius: 6, feather: 12 };
  const step = ["brush", "inflate", [[0, 0, 0]], 20, 0.1, mask];
  const edit = { base: 1, request: "shade", id: "piece", steps: [step] };
  const applied = await api.call("edit", edit);
  assert.deepEqual(await api.call("edit", edit), { ...applied, replayed: true });
  const after = await session.read();
  const modified = after.scene.meshes[0];
  const direct = modifyGeometry(before.scene.meshes[0], [
    { ...stroke, radius: 0.02, mask: { ...mask, radius: 0.006, feather: 0.012 } },
  ]);
  assert.deepEqual(modified.positions, direct.positions);
  assert.deepEqual(modified.positions.slice(0, 3), [0, 0, 0]);
  assert.notDeepEqual(before.scene.meshes[0].positions, modified.positions);
  assert.deepEqual(compileStudio(JSON.parse(JSON.stringify(after.source))), after.scene);
  await verify(after.scene);
  await assert.rejects(
    api.call("edit", {
      ...edit,
      base: 2,
      request: "unknown",
      steps: [step.with(-1, { ...mask, invert: 1 })],
    }),
  );
  assert.deepEqual(await session.read(), after);
  await api.call("restore", { base: 2, request: "undo", revision: 1 });
  assert.deepEqual((await session.read()).scene, before.scene);
});
