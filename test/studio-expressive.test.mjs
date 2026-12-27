import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { compileStudio } from "@revinous/foundry/studio";
import { exportGLB, importGLB, sceneDigest } from "@revinous/foundry";
import { buildGeometry, inspectTopology } from "@revinous/foundry/geometry";
import { buildModel } from "../viewer/resources.mjs";
import { frame } from "../tools/offline/frame.mjs";
import { verify } from "../tools/verify.mjs";

function design() {
  return {
    version: 1,
    materials: {
      glaze: [
        "#023445",
        0,
        0.3,
        [],
        {
          emission: "#ff0000",
          emissionStrength: 4,
          anisotropy: 0.8,
          transmission: 0.25,
          clearcoat: 0.6,
          clearcoatRoughness: 0.15,
        },
      ],
    },
    parts: [["bulb", "glaze", ["ellipsoid", [0, 20, 0], [16, 18, 14]]]],
    joints: [],
  };
}
test("directional materials require a valid strength and texture basis", () => {
  const spec = design();
  for (const value of [-.1, 1.01, "polished"]) {
    spec.materials.glaze[4].anisotropy = value;
    assert.throws(() => compileStudio(spec));
  }
  spec.materials.glaze[4].anisotropy = 1;
  const scene = structuredClone(compileStudio(spec));
  delete scene.meshes[0].uv;
  assert.throws(() => exportGLB(scene), /UV/);
});
test("physical layers agree in the viewer, reimport, Three GLTFLoader and offline lighting", async () => {
  const scene = compileStudio(design());
  const loaded = importGLB(exportGLB(scene).bytes).scene;
  assert.deepEqual(loaded.materials, scene.materials);
  const id = await sceneDigest(loaded);
  const view = await buildModel(THREE, loaded, id);
  try {
    const mat = view.parts.get("bulb").material;
    assert.equal(mat.emissiveIntensity, 4);
    assert.equal(mat.anisotropy, 0.8);
    assert.equal(mat.transmission, 0.25);
    assert.equal(mat.clearcoat, 0.6);
    assert.equal(mat.clearcoatRoughness, 0.15);
  } finally {
    view.dispose();
  }
  const part = (await frame(loaded, id)).parts[0];
  assert.deepEqual(part.emission, [4, 0, 0]);
  assert.equal(part.transmission, 0.25);
  assert.equal(part.clearcoat, 0.6);
  assert.equal(part.anisotropy, 0.8);
  assert.ok(part.uv.length);
  assert.deepEqual(
    (await frame(loaded, id, { emission: [{ nodeId: "bulb", rgb: [0, 0, 0] }] })).parts[0].emission,
    [0, 0, 0],
  );
  await verify(scene);
});
test("invalid material layers cannot disappear during compilation", () => {
  for (const opt of [
    { emissionStrength: 2 },
    { clearcoatRoughness: 0.2 },
    { emission: "#ff0000", emissionStrength: -1 },
    { transmission: 2 },
    { clearcoat: NaN },
    { unknown: true },
  ]) {
    const doc = design();
    doc.materials.glaze[4] = opt;
    assert.throws(() => compileStudio(doc));
  }
});
test("asymmetric hinge, slider and holds preserve editable keys through GLB", async () => {
  const doc = design();
  doc.joints = [
    [
      "twist",
      [0, 0, 0],
      [0, 1, 0],
      5,
      {
        kind: "hinge",
        easing: "smootherstep",
        keys: [
          [0, 0],
          [0.2, -35],
          [0.7, 60],
          [1, 0],
        ],
      },
    ],
    [
      "lift",
      [0, 0, 0],
      [0, 1, 0],
      5,
      {
        kind: "slider",
        easing: "linear",
        keys: [
          [0, 0],
          [0.3, 25],
          [0.8, 25],
          [1, 0],
        ],
      },
    ],
  ];
  doc.parts[0].push("twist");
  doc.parts.push(["handle", "glaze", ["box", [0, 50, 0], [4, 5, 6]], "lift"]);
  const s = compileStudio(doc);
  assert.equal(s.clips[0].tracks[1].keys[1].value[1], 0.025);
  assert.deepEqual(importGLB(exportGLB(s).bytes).scene.clips[0].motion, s.clips[0].motion);
  await verify(s);
  for (const keys of [
    [
      [0, 0],
      [1, 1],
    ],
    [
      [0, 0],
      [0.4, 1],
      [0.4, 0],
      [1, 0],
    ],
    [
      [0, 0],
      [0.4, 200],
      [1, 0],
    ],
  ]) {
    doc.joints[0][4].keys = keys;
    assert.throws(() => compileStudio(doc));
  }
});
test("smooth surface net reduces triangles at fixed sampling density and keeps a closed rounded cut", () => {
  const shape = {
    kind: "boolean",
    resolution: 42,
    seed: { kind: "sphere", radius: 18, center: [0, 0, 0] },
    steps: [
      {
        op: "roundCut",
        solid: { kind: "capsule", center: [0, 0, 0], radius: 6, halfAxis: [0, 0, 30] },
        width: 2,
      },
    ],
  };
  const make = (extraction) => buildGeometry({ id: "ring", shape: { ...shape, extraction } });
  const net = make("net"),
    ref = make("tetra"),
    r = inspectTopology(net);
  assert.equal(r.degenerateFaces + r.boundaryEdges + r.inconsistentEdges + r.nonManifoldEdges, 0);
  assert.ok(net.indices.length < ref.indices.length / 2);
  assert.ok(Math.max(...net.positions) > 17.8);
  assert.ok(net.positions.every((x, i, p) => i % 3 !== 0 || Math.hypot(x, p[i + 1]) > 5.9));
  assert.deepEqual(net, make("net"));
});

test("ambiguous dual faces and disconnected corners defer to the tetrahedral extractor", async () => {
  const { surfaceNet } = await import("../dist/surface-net.js");
  for (const mask of [0x09, 0x90, 0x81, 0x7e]) {
    const samples = Float64Array.from({ length: 8 }, (_, i) => (mask & (1 << i) ? -1 : 1));
    assert.equal(surfaceNet(samples, 2, 2, 2, [0, 0, 0], 1, { samples: 8, triangles: 12 }), undefined);
  }
  const shape = {
    kind: "boolean",
    extraction: "net",
    resolution: 32,
    seed: { kind: "ellipsoid", center: [1, 2, 3], radii: [6, 9, 5] },
    steps: [],
  };
  const mesh = buildGeometry({ id: "shell", shape });
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const proj = shape.seed.center.reduce(
      (s, c, j) => s + (mesh.positions[i + j] - c) * mesh.normals[i + j],
      0,
    );
    assert.ok(proj > 0, "outward normals");
  }
  assert.throws(() => buildGeometry({ id: "shell", shape }, { triangles: 80 }), /budget/);
});

test("GLB importer rejects undeclared layers and unsupported texture inputs", async () => {
  const { unpack } = await import("../dist/glb-binary.js");
  const { data, binary } = unpack(exportGLB(compileStudio(design())).bytes);
  function bytes(doc) {
    const buf = Buffer.from(JSON.stringify(doc)),
      n = Math.ceil(buf.length / 4) * 4;
    const out = Buffer.alloc(28 + n + binary.length, 32);
    [0x46546c67, 2, out.length, n, 0x4e4f534a].forEach((v, i) => out.writeUInt32LE(v, 4 * i));
    buf.copy(out, 20);
    out.writeUInt32LE(binary.length, 20 + n);
    out.writeUInt32LE(0x004e4942, 24 + n);
    out.set(binary, 28 + n);
    return out;
  }
  assert.throws(() => importGLB(bytes({ ...data, extensionsUsed: [] })), /undeclared/);
  data.materials[0].extensions.KHR_materials_transmission.transmissionTexture = { index: 0 };
  assert.throws(() => importGLB(bytes(data)), /unknown field/);
});
