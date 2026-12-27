import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { applyEdits, authorMotion, exportGLB, importGLB, sceneDigest } from "@revinous/foundry";
import { buildDesign, buildGeometry, bezierPoint, modifyGeometry } from "@revinous/foundry/geometry";
import { createModeler, geometryAdapter, reopenModel } from "@revinous/foundry/modeling";
import { iris, irisDesign } from "../examples/iris.mjs";
import { sceneCode } from "../examples/playground.mjs";
import { siteFile } from "../tools/playground-site.mjs";
import { verify } from "../tools/verify.mjs";

const square = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
const box = { kind: "extrude", profile: square, height: 2 };
const curve = [
  [0, 0, 0],
  [0, 1, 0],
  [0, 2, 0],
  [0, 3, 0],
];
const sweep = { kind: "sweep", curve, profile: square, reference: [1, 0, 0], segments: 8 };
const loft = {
  kind: "loft",
  sections: [
    { y: 0, profile: square },
    { y: 2, profile: square },
  ],
};
const make = (shape, modifiers = []) => buildGeometry({ id: "part", shape, modifiers });
function volume({ positions, indices, normals }) {
  const edges = new Set();
  for (let i = 0; i < normals.length; i += 3)
    assert(Math.abs(Math.hypot(...normals.slice(i, i + 3)) - 1) < 1e-6);
  let v = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const face = indices.slice(i, i + 3);
    const [[a, b, c], [d, e, f], [g, h, j]] = face.map((k) => positions.slice(k * 3, k * 3 + 3));
    const area = Math.hypot(
      (e - b) * (j - c) - (f - c) * (h - b),
      (f - c) * (g - a) - (d - a) * (j - c),
      (d - a) * (h - b) - (e - b) * (g - a),
    );
    assert(area > 0);
    v += a * (e * j - f * h) + b * (f * g - d * j) + c * (d * h - e * g);
    for (let k = 0; k < 3; k++) {
      const key = face[k] + ":" + face[(k + 1) % 3];
      assert(!edges.has(key));
      edges.add(key);
    }
  }
  for (const key of edges) assert(edges.has(key.split(":").reverse().join(":")));
  return v / 6;
}
test("curve, transport frame, loft and inset bevel preserve outward closed surfaces", () => {
  assert.deepEqual(bezierPoint(curve, 0.5), [0, 1.5, 0]);
  assert.equal(volume(make(sweep)), 12);
  assert.equal(volume(make(loft)), 8);
  assert.equal(volume(make(box)), 8);
  const rim = make({ ...box, bevel: { radius: 0.2, segments: 5 } });
  assert(volume(rim) < 8 && volume(rim) > 7);
  assert.deepEqual(rim, make({ ...box, bevel: { radius: 0.2, segments: 5 } }));
  assert.equal(buildGeometry({ id: "facets", shape: box, shading: "flat" }).positions.length, 108);
  assert(
    volume(
      make({
        ...sweep,
        curve: [
          [0, 0, 0],
          [0, 3, 0],
          [2, 5, 0],
          [4, 6, 1],
        ],
        endScale: 0.5,
      }),
    ) > 0,
  );
});
const cube = { kind: "box", center: [0, 0, 0], size: [2, 2, 2] };
const boolean = (op, solid, resolution = 16) => ({
  kind: "boolean",
  seed: cube,
  steps: [{ op, solid }],
  resolution,
});
test("Boolean fields add, remove and intersect real volumes including a through-hole", () => {
  const right = { ...cube, center: [1, 0, 0] };
  for (const [op, expected] of [
    ["union", 12],
    ["subtract", 4],
    ["intersect", 4],
  ]) {
    const value = volume(make(boolean(op, right, 20)));
    assert(Math.abs(value - expected) < 0.2, op + " volume " + value);
  }
  const drilled = make(boolean("subtract", { kind: "cylinder", center: [0, 0, 0], radius: 0.5, height: 4 }));
  assert(Math.abs(volume(drilled) - (8 - Math.PI / 2)) < 0.2);
  assert.equal(drilled.positions.length / 3 - drilled.indices.length / 6, 0); // genus one
  const sphere = make(boolean("intersect", { kind: "sphere", center: [0, 0, 0], radius: 0.8 }));
  assert(Math.abs(volume(sphere) - (4 / 3) * Math.PI * 0.8 ** 3) < 0.12);
});
test("subdivision and ordered deformations preserve sources, connectivity and individual UVs", () => {
  const raw = make(box),
    before = structuredClone(raw);
  const split = modifyGeometry(raw, [{ kind: "subdivide", scheme: "linear", levels: 2 }]);
  assert.equal(volume(split), 8);
  assert.equal(split.indices.length, raw.indices.length * 16);
  const round = modifyGeometry(raw, [{ kind: "subdivide", scheme: "loop", levels: 1 }]);
  assert(volume(round) > 0 && volume(round) < 8);
  const stack = [
    { kind: "twist", radians: 0.42 },
    { kind: "bend", radians: 0.5 },
    { kind: "taper", factor: 1.15 },
  ];
  assert.notDeepEqual(modifyGeometry(split, stack), modifyGeometry(split, stack.slice().reverse()));
  assert.deepEqual(raw, before);
  const tri = { id: "uv", positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], uv: [0, 0, 1, 0, 0, 1] };
  assert.deepEqual(modifyGeometry(tri, [{ kind: "subdivide", scheme: "linear", levels: 1 }]).uv, [
    ...tri.uv,
    0.5,
    0,
    0.5,
    0.5,
    0,
    0.5,
  ]);
  assert.throws(() => modifyGeometry(tri, [{ kind: "subdivide", scheme: "loop", levels: 1 }]), /closed/);
});
test("a simple inward corner now extrudes with the exact signed volume", () => {
  const profile = [[0, 0], [2, 0], [0.3, 0.3], [0, 2]];
  assert(Math.abs(volume(make({ ...box, profile })) - 1.2) < 1e-6);
  assert.throws(() => make({ ...sweep, profile }));
});
test("ambiguous profiles, degenerate curves, empty solids and over-budget jobs fail explicitly", () => {
  for (const bad of [
    { ...box, profile: square.slice().reverse() },
    {
      ...box,
      profile: [
        [0, 0],
        [2, 0],
        [-0.3, 0.3],
        [0, 2],
      ],
    },
    { ...box, bevel: { radius: 2, segments: 3 } },
    { ...box, height: 5, bevel: { radius: 1.5, segments: 3 } },
    { ...sweep, reference: [0, 1, 0] },
    { ...sweep, segments: 1e9 },
    { ...sweep, curve: [[0, 0, 0], [0, 0, 0], ...curve.slice(2)] },
    { ...loft, sections: loft.sections.slice().reverse() },
    boolean("subtract", cube),
    boolean("union", cube, 1e6),
    { ...box, script: "unexpected" },
    { ...box, kind: "unknown" },
  ])
    assert.throws(() => make(bad));
  const bore = { kind: "cylinder", radius: 0.05, height: 3, center: [0, 0, 0] };
  assert.throws(() => make(boolean("subtract", bore, 8)), /no resolved change/);
  assert(volume(make(boolean("subtract", bore, 36))) > 7);
  assert.throws(() => make(box, [{ kind: "bend", radians: 3 }]), /folds/);
  assert.throws(() => make(box, [{ kind: "subdivide", levels: 24, scheme: "linear" }]), /budget/);
  assert.throws(() => buildGeometry({ id: "tiny", shape: box }, { triangles: 10 }), /budget/);
});
test("native modeler creates, revises one animated part, reopens and replays without rerunning", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "native-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const design = irisDesign();
  const original = iris({ buildDesign, authorMotion });
  design.clips = original.clips;
  const create = { capability: "create", base: null, target: null };
  const revise = { capability: "revise", base: await sceneDigest(original), target: "petal-0" };
  const geometry = structuredClone(design.meshes.find((m) => m.id === revise.target));
  geometry.shape.endScale = 0.35;
  const encode = (o) => Buffer.from(JSON.stringify(o));
  const source = encode({ version: 1, geometry });
  const adapter = geometryAdapter();
  const assets = new Map([
    ["design", { ...create, source: encode(design) }],
    ["petal", { ...revise, source }],
    ["wrong", { ...revise, source: encode({ version: 1, geometry: design.meshes[0] }) }],
  ]);
  const model = createModeler({ directory, assets, adapter });
  const first = await model.run({ ...create, asset: "design", operation: "create" });
  assert.deepEqual(first.scene, original);
  assert.deepEqual((await reopenModel(directory, "create")).original, new Uint8Array(encode(design)));
  await assert.rejects(model.run({ ...revise, asset: "wrong", operation: "mismatch" }, original), /identity/);
  const req = { ...revise, asset: "petal", operation: "revise" };
  const result = await model.run(req, first.scene);
  const unchanged = (s) => s.meshes.filter((m) => m.id !== revise.target);
  assert.deepEqual(unchanged(result.scene), unchanged(original));
  for (const part of ["nodes", "materials", "clips"]) assert.deepEqual(result.scene[part], original[part]);
  const saved = await reopenModel(directory, "revise");
  assert.deepEqual(saved.scene, result.scene);
  assert.deepEqual(saved.original, new Uint8Array(source));
  let calls = 0;
  const restarted = createModeler({
    directory,
    assets,
    adapter: {
      ...adapter,
      evaluate() {
        calls++;
        throw Error();
      },
    },
  });
  assert((await restarted.run(req, original)).replayed);
  assert.equal(calls, 0);
  await assert.rejects(restarted.run(req, saved.scene), /Stale/);
  assert.equal((await verify(saved.scene)).stats.poses, 194);
});
test("Playground modifier recipes replay without serializing vertices or changing UVs", async () => {
  for (const [sample, id] of [
    ["fox", "head"],
    ["kinetic", "counterweight"],
  ]) {
    const scene = importGLB(gunzipSync(await siteFile("models/" + sample + ".glb.gz"))).scene;
    const part = scene.nodes.find((n) => n.id === id),
      mesh = scene.meshes.find((m) => m.id === part.meshId);
    const stack = [{ kind: "taper", factor: 0.9 }];
    const value = modifyGeometry(mesh, stack);
    assert.deepEqual(value.uv, mesh.uv);
    const { scene: after } = await applyEdits(scene, {
      base: await sceneDigest(scene),
      edits: [{ op: "replace", table: "meshes", value }],
    });
    const code = sceneCode(scene, after, scene.clips[0], 0, new Map([[mesh.id, stack]]));
    assert(!code.includes("positions"));
    const script = code
      .replace("@revinous/foundry/geometry", new URL("../dist/geometry.js", import.meta.url).href)
      .replace("@revinous/foundry", new URL("../dist/index.js", import.meta.url).href);
    const { replay } = await import("data:text/javascript," + encodeURIComponent(script));
    assert.deepEqual((await replay(scene)).glb, exportGLB(after).bytes);
  }
});
