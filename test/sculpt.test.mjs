import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { authorMotion, exportGLB, sceneDigest } from "@revinous/foundry";
import { buildDesign, buildGeometry, inspectTopology, modifyGeometry } from "@revinous/foundry/geometry";
import { createModeler, geometryAdapter, reopenModel } from "@revinous/foundry/modeling";
import { mochiDesign } from "../examples/mochi.mjs";
import { iris } from "../examples/iris.mjs";
import { sceneCode } from "../examples/playground.mjs";
import { verify } from "../tools/verify.mjs";

test("Mochi keeps a closed blended coat and all its selectable glaze details through GLB", async () => {
  const scene = buildDesign(mochiDesign());
  assert.equal(scene.nodes.length, 19);
  for (const mesh of scene.meshes) clean(mesh);
  await verify(scene);
});
const seed = { kind: "ellipsoid", radii: [1, 0.64, 0.7], center: [0, 0, 0] };
const solid = { kind: "capsule", center: [0.11, 0.77, 0], halfAxis: [0.2, 0.5, 0], radius: 0.26 };
function form(step) {
  return buildGeometry({ id: "clay", shape: { kind: "boolean", seed, resolution: 24, steps: [step] } });
}
function clean(mesh, boundary = 0) {
  const t = inspectTopology(mesh);
  assert.equal(t.boundaryEdges, boundary);
  assert.equal(t.nonManifoldEdges + t.inconsistentEdges + t.degenerateFaces, 0);
  return t.triangles;
}
test("soft unions produce a closed organic surface and refine only the brushed area", () => {
  const mesh = form({ op: "blend", solid, width: 0.31 });
  clean(mesh);
  assert.notDeepEqual(mesh.positions, form({ op: "union", solid }).positions);
  const triangles = clean(mesh);
  const refined = modifyGeometry(mesh, [
    { kind: "refine", radius: 0.16, centers: [mesh.positions.slice(0, 3)] },
  ]);
  assert(clean(refined) > triangles && clean(refined) < 2 * triangles);
  assert.throws(() => form({ op: "blend", solid, width: 0 }));
  assert.throws(() => form({ op: "blend", solid: { ...solid, halfAxis: [0, 0, 0] }, width: 0.2 }));
});

// Two triangles share a positional edge with separate vertex indices and UV charts.
const split = {
  id: "seam",
  positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0],
  indices: [0, 1, 2, 3, 4, 5],
  uv: [0, 0, 0.5, 0, 0.5, 1, 1, 1, 0.5, 1, 0.5, 0],
};
const region = { centers: [[0.8, 0.1, 0]], radius: 0.03 };
test("refinement reaches the face interior and splits each chart without a T-junction", () => {
  const mesh = modifyGeometry(split, [{ kind: "refine", ...region }]);
  assert.equal(clean(mesh, 6), 6);
  assert.equal(inspectTopology(mesh).positions, 7);
  assert.equal(mesh.uv.length, 20);
  assert.deepEqual(mesh.uv.slice(-4), [0.25, 0.5, 0.75, 0.5]);
  const op = { kind: "sculpt", brush: "inflate", centers: [[0.5, 0.5, 0]], radius: 0.3, strength: 1 };
  const next = modifyGeometry(mesh, [op]);
  assert.equal(next.positions[26], next.positions[29]);
  assert(next.positions[26] > 0);
  assert.deepEqual(next.uv, mesh.uv);
  clean(next, 6);
});
const grid = { id: "panel", positions: [], indices: [], normals: [] };
for (let y = 0; y < 5; y++)
  for (let x = 0; x < 5; x++) {
    grid.positions.push(x - 2, y - 2, 0);
    grid.normals.push(0.6, 0, 0.8);
    const i = y * 5 + x;
    if (x && y) grid.indices.push(i - 6, i - 5, i, i - 6, i, i - 1);
  }
const op = {
  kind: "sculpt",
  brush: "inflate",
  strength: 0.7,
  radius: 1.15,
  centers: [[1, 0, 0]],
  mirrorX: true,
};
const edit = (patch, mesh = grid) => modifyGeometry(mesh, [{ ...op, ...patch }]);
test("brushes have a local falloff, mirrored strokes and reproducible spatial detail", () => {
  const up = edit({});
  assert(up.positions[35] > 0 && up.positions[35] === up.positions[41]);
  assert(up.positions[38] > 0 && up.positions[38] < up.positions[35]);
  assert.deepEqual(edit({ radius: 0.9 }).normals.slice(0, 3), grid.normals.slice(0, 3));
  assert.equal(edit({ brush: "carve" }).positions[41], -up.positions[41]);
  assert(edit({ brush: "pinch" }).positions[42] < 2);
  assert.equal(edit({ brush: "pinch" }).positions[36], 0);
  assert(edit({ brush: "smooth" }, up).positions[41] < up.positions[41]);
  const grain = { brush: "detail", spacing: 0.81, seed: 81 };
  const pattern = edit(grain);
  assert.deepEqual(pattern, edit(grain));
  assert.equal(pattern.positions[35], pattern.positions[41]);
  assert.notDeepEqual(pattern.positions, edit({ ...grain, seed: 82 }).positions);
  assert.equal(grid.positions[41], 0);
  clean(pattern, 16);
});
test("rejects invalid, empty, folded and over-budget strokes without mutating input", () => {
  const original = structuredClone(grid);
  for (const patch of [
    { radius: 0 },
    { strength: 1.1 },
    { brush: "script" },
    { centers: [] },
    { centers: [[7, 7, 7]] },
    { brush: "detail", seed: 1.2, spacing: 1 },
    { script: true },
  ])
    assert.throws(() => edit(patch));
  assert.throws(() => modifyGeometry(split, [{ kind: "refine", ...region }], { triangles: 4 }), /budget/);
  assert.throws(() => modifyGeometry(grid, [op, op], { samples: 75 }), /budget/);
  assert.throws(
    () =>
      edit(
        { brush: "smooth", mirrorX: false, radius: 0.2, centers: [[0, 0, 0]], strength: 1 },
        { id: "tip", positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] },
      ),
    /folded/,
  );
  assert.deepEqual(grid, original);
});
test("animated Iris stroke survives journal reopen, retry, executable recipe and GLB interchange", async (t) => {
  const scene = iris({ buildDesign, authorMotion });
  const directory = await mkdtemp(join(tmpdir(), "sculpt-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const target = "petal-0",
    mesh = scene.meshes.find((m) => m.id === target);
  const modifiers = [
    { ...op, mirrorX: false, centers: [mesh.positions.slice(0, 3)], radius: 0.006, strength: 0.09 },
  ];
  const grant = { base: await sceneDigest(scene), capability: "revise", target };
  const source = Buffer.from(JSON.stringify({ version: 1, modifiers }));
  const assets = new Map([["stroke", { ...grant, source }]]);
  const request = { ...grant, asset: "stroke", operation: "brush" };
  const result = await createModeler({ directory, assets, adapter: geometryAdapter() }).run(request, scene);
  const saved = await reopenModel(directory, "brush");
  assert.deepEqual(saved.original, new Uint8Array(source));
  assert.deepEqual(saved.scene, result.scene);
  const retry = createModeler({
    directory,
    assets,
    adapter: {
      ...geometryAdapter(),
      evaluate() {
        assert.fail("reran");
      },
    },
  });
  assert((await retry.run(request, scene)).replayed);
  for (const key of ["nodes", "clips", "materials"]) assert.deepEqual(saved.scene[key], scene[key]);
  const other = (s) => s.meshes.filter((m) => m.id !== target);
  assert.deepEqual(other(scene), other(saved.scene));
  assert.notDeepEqual(saved.scene.meshes.find((m) => m.id === target).positions, mesh.positions);
  const code = sceneCode(scene, saved.scene, scene.clips[0], 0, new Map([[target, modifiers]]))
    .replace("@revinous/foundry/geometry", new URL("../dist/geometry.js", import.meta.url).href)
    .replace("@revinous/foundry", new URL("../dist/index.js", import.meta.url).href);
  const { replay } = await import("data:text/javascript," + encodeURIComponent(code));
  assert.deepEqual((await replay(scene)).glb, exportGLB(saved.scene).bytes);
  assert.equal((await verify(saved.scene)).stats.poses, 194);
});
