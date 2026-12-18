import test from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import {
  createArchive,
  openArchive,
  importGLB,
  exportGLB,
  InterchangeError,
  compileSampler,
  serializeScene,
} from "@revinous/foundry";
import { balance } from "../examples/balance.mjs";
import { verify } from "../tools/verify.mjs";

function fixture() {
  const transform = { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1], pivot: [0, 0, 0] };
  const material = {
    id: "iron",
    name: "Honed steel",
    baseColor: [0.05, 0.08, 0.4],
    metallic: 0.93,
    roughness: 0.31,
  };
  const mesh = {
    id: "a",
    positions: [0, 0, 0, 2, 0, 0, 0.25, 1, 0],
    indices: [0, 1, 2],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
    uv: [0, 0, 1, 0, 0, 1],
  };
  return {
    version: 1,
    units: "m",
    up: "Y",
    nodes: [
      { id: "blade", name: "Blade left", parentId: "post", transform, meshId: "a", materialId: "iron" },
      {
        id: "post",
        parentId: null,
        transform: { ...transform, translation: [1, 2, 0], pivot: [0.25, 0.5, 0] },
      },
    ],
    materials: [material],
    meshes: [mesh],
    clips: [],
  };
}
function moving() {
  const s = fixture();
  const track = (channel, a, b, interpolation = "linear") => ({
    nodeId: "post",
    channel,
    interpolation,
    keys: [
      { timeMs: 0, value: a },
      { timeMs: 333, value: b },
    ],
  });
  s.clips.push({
    id: "open",
    durationMs: 1000,
    loop: false,
    tracks: [
      track("translation", [1, 2, 0], [0, 3, 1]),
      track("rotation", [0, 0, 0, 1], [0, 0, 1, 0]),
      track("scale", [1, 1, 1], [1, 2, 1], "step"),
    ],
  });
  return s;
}

function rewrite(bytes, change) {
  const input = Buffer.from(bytes);
  const at = 20 + input.readUInt32LE(12);
  const doc = JSON.parse(input.subarray(20, at));
  const bin = input.subarray(at);
  change(doc, bin.subarray(8));
  const text = Buffer.from(JSON.stringify(doc));
  const chunk = Buffer.alloc(Math.ceil(text.length / 4) * 4, 32);
  text.copy(chunk);
  const result = Buffer.concat([input.subarray(0, 20), chunk, bin]);
  result.writeUInt32LE(result.length, 8);
  result.writeUInt32LE(chunk.length, 12);
  return result;
}

test("independent readers verify shared geometry, mirrored winding, UVs, names and separate bindings", async () => {
  const s = fixture();
  const mesh = s.meshes[0],
    n = s.nodes[0];
  s.meshes.push({ ...mesh, id: "b", indices: [0, 2, 1], positions: [0, 0, 0, -2, 0, 0, -0.25, 1, 0] });
  s.materials.push({ ...s.materials[0], id: "clay", baseColor: [1, 0.2, 0.4], metallic: 0 });
  s.nodes.push({ ...n, id: "repeat", materialId: "clay" }, { ...n, id: "mirror", meshId: "b" });
  const { bytes } = await verify(s);
  const restored = importGLB(bytes).scene;
  assert.deepEqual(restored, s);
  assert.equal(restored.meshes.length, 2);
  const xs = restored.meshes.flatMap((m) => m.positions.filter((_, i) => i % 3 === 0));
  assert.deepEqual([Math.min(...xs), Math.max(...xs)], [-2, 2]);
  assert.deepEqual(exportGLB(s).identities.meshes[0], { id: "a", indices: [0, 2] });
});

test("balance swing survives a complete cycle and all half-key poses in Three.js", async () => {
  const { stats } = await verify(balance());
  assert.equal(stats.poses, 66);
  assert.ok(stats.maxMatrixError < 1e-6);
});

test("non-origin animated pivot, inherited motion, STEP, precise milliseconds and trailing hold", async () => {
  const { bytes } = await verify(moving());
  const s = importGLB(bytes).scene;
  const at = compileSampler(s, "open");
  assert.equal(at(332.999).nodes[1].local.scale[1], 1);
  assert.equal(at(333).nodes[1].local.scale[1], 2);
  assert.deepEqual(at(333).nodes, at(900).nodes);
  assert.deepEqual(s, moving());
});

test("opaque embedded RGB and UV orientation survive independent decoding", async () => {
  const s = fixture();
  const image = new PNG({ width: 2, height: 2 });
  image.data.set([1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255, 10, 11, 12, 255]);
  s.materials[0].baseColorPng = Array.from(PNG.sync.write(image, { colorType: 2 }));
  const { bytes } = await verify(s);
  assert.deepEqual(importGLB(bytes).scene, s);
  assert.throws(() => importGLB(rewrite(bytes, (d) => delete d.images)), /out of range/);
  assert.throws(
    () =>
      importGLB(
        rewrite(bytes, (d, bin) => {
          bin[20] ^= 1;
        }),
      ),
    /checksum|RGB/,
  );
  delete s.meshes[0].uv;
  assert.throws(() => exportGLB(s), /requires UVs/);
});

test("untagged GLB with duplicate display labels gets distinct stable IDs", () => {
  const s = fixture();
  s.nodes = [s.nodes[0], { ...s.nodes[0], id: "two" }].map((n) => ({ ...n, parentId: null }));
  const bytes = rewrite(exportGLB(s).bytes, (d) => {
    for (const row of [...d.nodes, ...d.meshes, ...d.materials]) delete row.extras;
    d.asset.generator = "fixture";
  });
  const { scene, report } = importGLB(bytes);
  assert.equal(scene.nodes[0].name, scene.nodes[1].name);
  assert.notEqual(scene.nodes[0].id, scene.nodes[1].id);
  assert.ok(report.length);
  assert.deepEqual(importGLB(exportGLB(scene).bytes).scene, scene);
});

test("invalid headers, buffer bounds, external resources and unsupported features report the field", () => {
  const { bytes } = exportGLB(moving());
  for (const [change, reason] of [
    [(d) => (d.buffers[0].uri = "https://invalid.example/mesh"), /uri/],
    [(d) => (d.buffers[0].byteLength -= 4), /BIN/],
    [(d) => (d.bufferViews[0].byteLength = 1e9), /buffer range/],
    [(d) => (d.accessors[0].count = 1e9), /accessor/],
    [(d) => (d.accessors[0].byteOffset = 1), /alignment/],
    [(d) => (d.accessors[0].min[0] = -999), /bounds/],
    [(d, b) => b.writeFloatLE(NaN, 0), /component/],
    [(d, b) => b.writeFloatLE(0.2, d.bufferViews[1].byteOffset), /normal/],
    [(d) => (d.nodes[0].skin = 1), /skin/],
    [(d) => (d.nodes[0].scale[0] = -1), /positive/],
    [(d) => (d.extensionsRequired = ["KHR_draco_mesh_compression"]), /KHR_draco/],
    [(d) => (d.meshes[0].primitives[0].attributes.COLOR_0 = 1), /COLOR_0/],
    [(d) => (d.materials[0].normalTexture = { index: 0 }), /normalTexture/],
    [(d) => (d.materials[0].pbrMetallicRoughness.baseColorTexture = { index: 0 }), /baseColorTexture/],
    [(d) => (d.animations[0].samplers[0].interpolation = "CUBICSPLINE"), /curve/],
    [(d) => d.animations[0].samplers[0].extras.foundry.timeMs[1]++, /key times/],
    [(d) => d.animations[0].extras.foundry.durationMs++, /hold|duration/],
    [(d) => (d.animations[0].samplers[0].extras.foundry.hold = false), /hold/],
    [(d) => (d.animations[0].channels[1].target.node = 1), /animation target/],
    [(d) => d.nodes.at(-1).translation[0]++, /pivot offset/],
    [(d) => d.nodes[1].children.push(0), /multiple parents/],
  ]) {
    assert.throws(
      () => importGLB(rewrite(bytes, change)),
      (e) => e instanceof InterchangeError && e.report.at(-1).path === e.path && reason.test(e.message),
      String(reason),
    );
  }
  assert.throws(() => importGLB(bytes.slice(1)), /header/);
  const corrupt = Buffer.from(bytes);
  corrupt.writeUInt32LE(0xfffffff8, 12);
  assert.throws(() => importGLB(corrupt), /chunk/);
});

test("precision changes are reported and collapsed key times rejected", () => {
  const s = moving();
  s.meshes[0].positions[0] = 0.123456789;
  assert.ok(exportGLB(s).report.some((issue) => issue.path === "meshes.a.positions"));
  const track = s.clips[0].tracks[0];
  track.keys.push({ ...track.keys[1], timeMs: 333.000001 });
  assert.throws(() => exportGLB(s), /collapse/);
});

test("archive retains signed-zero source, exact master and derivation across disk serialization", async () => {
  const scene = moving();
  scene.meshes[0].positions[0] = -0;
  scene.meshes[0].positions[1] = 0.122222222222;
  const source = { engine: "sample", version: "1.2", bytes: new Uint8Array([9, 1, 7]) };
  const bundle = await createArchive(scene, source);
  source.bytes[0] = 0;
  const manifest = JSON.parse(JSON.stringify(bundle.manifest));
  const reopened = await openArchive({
    ...bundle,
    manifest: Object.fromEntries(Object.entries(manifest).reverse()),
  });
  assert.deepEqual([...reopened.original], [9, 1, 7]);
  assert.equal(serializeScene(reopened.scene), serializeScene(scene));
  assert.notEqual(importGLB(bundle.glb).scene.meshes[0].positions[1], reopened.scene.meshes[0].positions[1]);
  for (const mutate of [
    (b) => b.original[0]++,
    (b) => b.glb[80]++,
    (b) => b.manifest.identities.nodes[0].index++,
    (b) => (b.snapshot = serializeScene(importGLB(b.glb).scene)),
  ]) {
    const copy = structuredClone(bundle);
    mutate(copy);
    await assert.rejects(openArchive(copy), /mismatch/);
  }
});
