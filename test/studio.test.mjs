import { criteria, refineStudio } from "@revinous/foundry/modeling";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import assert from "node:assert/strict";
import { buildGeometry, modifyGeometry, inspectTopology } from "@revinous/foundry/geometry";
import {
  compileStudio,
  inspectStudio,
  proposeStudio,
  fingerprint,
  paintTile,
} from "@revinous/foundry/studio";
import { verify } from "../tools/verify.mjs";
const cube = {
  kind: "extrude",
  height: 2,
  profile: [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ],
};
const raw = buildGeometry({ id: "box", shape: cube });
function closed(mesh) {
  const t = inspectTopology(mesh);
  assert.equal(t.degenerateFaces + t.boundaryEdges + t.inconsistentEdges + t.nonManifoldEdges, 0);
  return t.triangles;
}
test("repair orientation, duplicate vertices, collapsed faces, preserve original", () => {
  const messy = structuredClone(raw);
  messy.indices.push(...raw.indices.slice(0, 3), 1, 1, 2);
  messy.positions.push(...raw.positions.slice(0, 3));
  messy.indices[0] = 8;
  messy.indices.splice(3, 3, ...raw.indices.slice(3, 6).reverse());
  delete messy.normals;
  const rebuilt = modifyGeometry(messy, [{ kind: "repair" }]);
  assert.equal(closed(rebuilt), 12);
  assert.equal(messy.indices.length, 42);
  assert.throws(() => modifyGeometry({ ...raw, uv: Array(16).fill(0) }, [{ kind: "repair" }]), /UV/);
});
test("adaptive long-edge refinement, short-edge collapse and paired smoothing stay manifold", () => {
  const fine = modifyGeometry(raw, [{ kind: "remesh", maxEdge: 0.79 }]);
  assert(closed(fine) > 12);
  for (let k = 0; k < fine.indices.length; k++) {
    const p = (i) => fine.positions.slice(3 * i, 3 * i + 3);
    const a = p(fine.indices[k]),
      b = p(fine.indices[k % 3 === 2 ? k - 2 : k + 1]);
    assert(Math.hypot(...a.map((x, i) => x - b[i])) <= 0.79);
  }
  const smaller = modifyGeometry(fine, [{ kind: "simplify", triangles: 160 }]);
  assert(closed(smaller) <= 160);
  const smooth = modifyGeometry(smaller, [{ kind: "relax", iterations: 2, strength: 0.25 }]);
  assert.equal(closed(smooth), closed(smaller));
  assert.notDeepEqual(smooth.positions, smaller.positions);
  assert.throws(() => modifyGeometry(raw, [{ kind: "remesh", maxEdge: 0.01 }], { triangles: 200 }), /budget/);
});
test("an arbitrary closed mesh operand cuts a rounded aperture, open operands fail", () => {
  const seed = { kind: "mesh", mesh: raw, center: [0, -1, 0] };
  const shape = {
    kind: "boolean",
    seed,
    resolution: 24,
    steps: [
      {
        op: "roundCut",
        width: 0.17,
        solid: { kind: "capsule", center: [0, 0, 0], halfAxis: [0, 2, 0], radius: 0.42 },
      },
    ],
  };
  const result = buildGeometry({ id: "cut", shape });
  closed(result);
  for (let i = 0; i < result.positions.length; i += 3)
    assert(Math.hypot(result.positions[i], result.positions[i + 2]) > 0.36);
  assert.throws(
    () =>
      buildGeometry({
        id: "cut",
        shape: { ...shape, seed: { ...seed, mesh: { ...raw, indices: raw.indices.slice(3) } } },
      }),
    /closed/,
  );
});
const studio = {
  version: 1,
  materials: {
    clay: ["#125569", 0.2, 0.4, [["#b84020", 0.7, 0.13, 32]]],
    lamp: ["#f28d40", 0, 0.5, [], { emission: "#ef5400", opacity: 0.75 }],
  },
  parts: [
    ["block", "clay", ["box", [0, 3, 0], [10, 6, 10], 0.4]],
    ["orb", "lamp", ["ellipsoid", [0, 13, 0], [4, 5, 3]], "axis"],
    [
      "post",
      "lamp",
      [
        "tube",
        [
          [0, 6, 0, 1],
          [0, 10, 0, 0.5],
        ],
      ],
    ],
  ],
  joints: [["axis", [0, 6, 0], [0, 0, 1], 8, 18]],
};
test("recipe bakes seeded paint, emission, alpha and a hinged assembly into portable GLB", async () => {
  const scene = compileStudio(studio);
  assert.deepEqual(scene.materials[0].baseColorPng, paintTile("#125569", studio.materials.clay[3]));
  assert.equal(scene.clips[0].durationMs, 8000);
  assert.equal((await inspectStudio(scene)).components.length, 4);
  await verify(scene);
});
test("targeted proposals require original source, specific grants and stable rig", async () => {
  const grant = { source: await fingerprint(studio), parts: ["orb"], materials: [] };
  const patch = { parts: [["orb", "lamp", ["ellipsoid", [0, 13, 0], [4, 4, 3]], "axis"]], materials: {} };
  const changed = await proposeStudio(studio, patch, grant);
  const original = compileStudio(studio);
  assert.deepEqual(changed.scene.meshes[0], original.meshes[0]);
  assert.deepEqual(changed.scene.clips, original.clips);
  await assert.rejects(proposeStudio(changed.source, patch, grant), /stale/);
  await assert.rejects(
    proposeStudio(studio, { ...patch, materials: { clay: studio.materials.lamp } }, grant),
    /unauthorized/,
  );
  await assert.rejects(
    proposeStudio(studio, { parts: [patch.parts[0].slice(0, 3)], materials: {} }, grant),
    /joint/,
  );
});
test("independent review enforces all eight gates, rejects regression and resumes without recharging", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "studio-run-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let renders = 0,
    calls = 0,
    reviews = 0,
    allowed = false;
  const args = {
    directory,
    brief: "a hinged lamp",
    source: studio,
    scope: { parts: ["orb"], materials: [] },
    operation: "new-lamp",
    render: async ({ bytes }) => new Uint8Array([...bytes.slice(0, 48), ++renders]),
    admit: async (history) => allowed && history.length < 3,
    propose: async ({ source, feedback }) => {
      assert.equal(source.parts[1][2][2][1], 5);
      assert.equal(feedback.length, ++calls);
      return {
        receipt: "author" + calls,
        patch: {
          parts: [["orb", "lamp", ["ellipsoid", [0, 13, 0], [4, 5 + calls, 3]], "axis"]],
          materials: {},
        },
      };
    },
    review: async ({ binding }) => {
      const i = reviews++;
      return {
        receipt: "review" + i,
        binding,
        score: [82, 90, 86][i],
        findings: "controlled evidence",
        checks: Object.fromEntries(
          criteria.map((k) => [
            k,
            {
              status: (i === 0 && k === "visual") || (i === 1 && k === "physical") ? "fail" : "pass",
              evidence: "fixture",
            },
          ]),
        ),
      };
    },
  };
  const pause = await refineStudio(args);
  assert.equal(pause.reason, "paused");
  assert.deepEqual(pause.outstanding, ["visual"]);
  allowed = true;
  const result = await refineStudio(args);
  assert.equal(result.reason, "accepted");
  assert.equal(result.best.review.score, 86);
  assert.deepEqual(await refineStudio(args), result);
  assert.equal(calls, 2);
  assert.equal(reviews, 3);
  assert.equal(renders, 3);
  const stale = {
    ...args,
    operation: "bad",
    review: async () => ({ ...result.best.review, binding: "wrong" }),
  };
  await assert.rejects(refineStudio(stale), /unbound/);
  let failures = 0;
  const stopped = {
    ...args,
    operation: "failure",
    review: async () => {
      failures++;
      throw Error("provider down");
    },
  };
  await assert.rejects(refineStudio(stopped), /provider down/);
  await assert.rejects(refineStudio(stopped), /Unconfirmed/);
  assert.equal(failures, 1);
});

test("station tessellation preserves authoring data, joints, IDs and materials", () => {
  const copy = structuredClone(studio);
  const original = compileStudio(copy);
  const mobile = compileStudio(copy, 0.6);
  assert.deepEqual(mobile.nodes, original.nodes);
  assert.deepEqual(mobile.clips, original.clips);
  assert.deepEqual(mobile.materials, original.materials);
  assert.ok(mobile.meshes.some((m, i) => m.indices.length < original.meshes[i].indices.length));
  assert.deepEqual(compileStudio(copy, 1), original);
  assert.deepEqual(copy, studio);
  assert.throws(() => compileStudio(copy, NaN), /density/);
});

test("fully rounded rims share their equator even after endpoint cancellation", async () => {
  for (const [from, to] of [
    [0, 1.1],
    [3.55, 4.65],
    [-4.65, -3.55],
  ]) {
    const source = {
      version: 1,
      parts: [["plate", "brass", ["cylinder", [0, 0, from], [0, 0, to], 21.9, 0.55]]],
      materials: { brass: ["#997733", 0.8, 0.4] },
      joints: [],
    };
    const scene = compileStudio(source);
    closed(scene.meshes[0]);
    await verify(scene);
    source.parts[0][2][4] = 0.6;
    assert.throws(() => compileStudio(source), /overlap/);
  }
});

test("a local finish detaches only authorized users and survives GLB and replay", async () => {
  const { exportGLB, importGLB } = await import("@revinous/foundry");
  const grant = { source: await fingerprint(studio), parts: ["orb"], materials: [], localParts: ["orb"] };
  const value = ["#ab693e", 0.8, 0.38, [], { pattern: ["brush", "#512b19", 30, 0.25, 2] }];
  const make = (parts, finish = value) => ({
    parts: [],
    materials: {},
    localMaterials: { lamp: { parts, value: finish } },
  });
  const patch = make(["orb"]);
  const result = await proposeStudio(studio, patch, grant);
  const saved = JSON.parse(JSON.stringify(result.source));
  const before = compileStudio(studio);
  const key = saved.parts[1][1];
  assert.equal(key, "local.orb");
  assert.deepEqual(saved.materials[key], value);
  assert.deepEqual(saved.materials.lamp, studio.materials.lamp);
  assert.deepEqual(saved.parts[2], studio.parts[2]);
  assert.equal(studio.parts[1][1], "lamp");
  assert.equal((await proposeStudio(studio, patch, grant)).revision, result.revision);
  const scene = importGLB(exportGLB(compileStudio(saved)).bytes).scene;
  assert.equal(scene.nodes.find((n) => n.id === "orb").materialId, key);
  assert.equal(scene.nodes.find((n) => n.id === "post").materialId, "lamp");
  assert.deepEqual(result.scene.clips, before.clips);
  // UV seams duplicate vertices. Compare the actual triangles in draw order.
  const triangles = (scene) =>
    scene.meshes.map((m) => m.indices.flatMap((i) => m.positions.slice(3 * i, 3 * i + 3)));
  assert.deepEqual(triangles(result.scene), triangles(before));
  assert.deepEqual(result.scene.meshes[2], before.meshes[2]);
  assert.ok(scene.materials.find((m) => m.id === key).baseColorPng);
  await assert.rejects(proposeStudio(saved, patch, grant), /stale/);
  await assert.rejects(proposeStudio(studio, patch, { ...grant, localParts: [] }), /local/);
  for (const bad of [
    make([]),
    make(["post"]),
    make(["orb", "orb"]),
    make(["orb"], studio.materials.lamp),
    { ...patch, materials: { lamp: value } },
    { ...patch, parts: [["orb", "clay", studio.parts[1][2], "axis"]] },
  ]) {
    await assert.rejects(proposeStudio(studio, bad, { ...grant, materials: ["lamp"] }));
  }
});

test("local finishes handle collisions and fail closed at the existing material budget", async () => {
  const base = structuredClone(studio);
  base.materials["local.orb"] = base.materials.clay;
  const permissions = { parts: ["orb"], materials: [], localParts: ["orb"] };
  const patch = {
    parts: [],
    materials: {},
    localMaterials: { lamp: { parts: ["orb"], value: ["#121212", 0, 0.75] } },
  };
  const result = await proposeStudio(base, patch, { source: await fingerprint(base), ...permissions });
  assert.equal(result.source.parts[1][1], "local.orb.2");
  assert.deepEqual(result.source.materials["local.orb"], base.materials.clay);
  for (let i = 3; i < 64; i++) base.materials["other" + i] = ["#abcdef", 0, 0.9];
  await assert.rejects(
    proposeStudio(base, patch, { source: await fingerprint(base), ...permissions }),
    /material/i,
  );
});
