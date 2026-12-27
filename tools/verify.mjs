import assert from "node:assert/strict";
import { validateBytes } from "gltf-validator";
import { AnimationMixer, LoopOnce } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { PNG } from "pngjs";
import { compileSampler, exportGLB, importGLB } from "../dist/index.js";

// Test-only Node equivalents for Three's embedded image loader.
globalThis.self ??= globalThis;
globalThis.createImageBitmap ??= async (blob) => PNG.sync.read(Buffer.from(await blob.arrayBuffer()));

const f32 = (v) => Math.fround(v === 0 ? 0 : v);

function rounded(scene) {
  const copy = structuredClone(scene);
  // Canonical scene JSON has a single representation for zero.
  for (const { transform } of copy.nodes)
    for (const key in transform) transform[key] = transform[key].map((n) => (n === 0 ? 0 : n));
  for (const mesh of copy.meshes)
    for (const key of ["positions", "normals", "uv"]) if (mesh[key]) mesh[key] = mesh[key].map(f32);
  for (const clip of copy.clips)
    for (const track of clip.tracks)
      if (track.channel !== "visibility") for (const k of track.keys) k.value = k.value.map(f32);
  return copy;
}

function samples(clip) {
  const times = new Set([0, clip.durationMs]);
  for (const { keys } of clip.tracks)
    keys.forEach(({ timeMs }, i) => {
      times.add(timeMs);
      if (i) times.add((timeMs + keys[i - 1].timeMs) / 2);
    });
  return [...times].sort((a, b) => a - b);
}

export async function verify(scene) {
  const { bytes } = exportGLB(scene);
  const { issues } = await validateBytes(bytes);
  assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages.slice(0, 5)));
  const restored = importGLB(bytes).scene;
  // Full document equality includes order, labels, topology, UVs, pivots, clip settings and material bindings.
  assert.deepEqual(restored, rounded(scene));
  assert.deepEqual(exportGLB(restored).bytes, bytes);

  const asset = await new GLTFLoader().parseAsync(bytes.buffer, "");
  const byNode = new Map();
  asset.scene.traverse((o) => {
    const index = asset.parser.associations.get(o)?.nodes;
    if (index !== undefined) byNode.set(index, o);
  });
  const objects = scene.nodes.map((n, i) => {
    const anchor = byNode.get(i);
    assert.equal(anchor.userData.foundry.id, n.id);
    const body = n.transform.pivot.some(Boolean) ? anchor.children[0].children[0] : anchor;
    if (n.meshId) {
      const mesh = scene.meshes.find((m) => m.id === n.meshId);
      const mat = scene.materials.find((m) => m.id === n.materialId);
      assert.deepEqual(Array.from(body.geometry.index.array), mesh.indices);
      for (const [key, name] of [
        ["positions", "position"],
        ["normals", "normal"],
        ["uv", "uv"],
      ])
        if (mesh[key]) assert.deepEqual(Array.from(body.geometry.attributes[name].array), mesh[key].map(f32));
      assert.deepEqual(body.material.color.toArray(), mat.baseColor);
      assert.equal(body.material.metalness, mat.metallic);
      assert.equal(body.material.roughness, mat.roughness);
      assert.equal(body.material.opacity, mat.opacity ?? 1);
      assert.deepEqual(body.material.emissive.toArray(), mat.emission ?? [0, 0, 0]);
      assert.equal(body.material.emissiveIntensity, mat.emissionStrength ?? 1);
      for (const key of ["transmission","clearcoat","clearcoatRoughness"])
        if (mat[key] !== undefined) assert.equal(body.material[key], mat[key]);
      if (mat.baseColorPng) {
        assert.equal(body.material.map.flipY, false);
        assert.deepEqual(body.material.map.image.data, PNG.sync.read(Buffer.from(mat.baseColorPng)).data);
      }
    }
    return body;
  });
  assert.equal(asset.animations.length, scene.clips.length);
  let poses = 0,
    maxMatrixError = 0;
  for (const clip of [null, ...scene.clips]) {
    const at = compileSampler(scene, clip?.id ?? null);
    const again = compileSampler(restored, clip?.id ?? null);
    const mixer = new AnimationMixer(asset.scene);
    let action;
    if (clip) {
      const motion = asset.animations[scene.clips.indexOf(clip)];
      assert.equal(motion.duration, Math.fround(clip.durationMs / 1000));
      action = mixer.clipAction(motion);
      action.clampWhenFinished = true;
      action.setLoop(LoopOnce, 1).play();
    }
    for (const t of clip ? samples(clip) : [0]) {
      const expected = at(t),
        actual = again(t);
      if (action) action.paused = false;
      mixer.setTime(Math.fround(expected.timeMs / 1000));
      asset.scene.updateMatrixWorld(true);
      expected.nodes.forEach(({ worldMatrix, hidden }, i) => {
        assert.equal(actual.nodes[i].hidden, hidden);
        // External players collapse the wrapper. The editable pose keeps non-singular transforms.
        const external = objects[i].matrixWorld;
        if (hidden) assert.equal(external.determinant(), 0, "visible GLB node " + scene.nodes[i].id);
        for (const m of [actual.nodes[i].worldMatrix, ...(hidden ? [] : [external.elements])])
          worldMatrix.forEach((v, k) => {
            const error = Math.abs(v - m[k]);
            maxMatrixError = Math.max(maxMatrixError, error);
            assert.ok(
              error < 1e-5,
              "pose mismatch for " + scene.nodes[i].id + " at " + t + " ms, error " + error,
            );
          });
      });
      poses++;
    }
    mixer.stopAllAction();
  }
  return {
    bytes,
    stats: {
      nodes: scene.nodes.length,
      meshes: scene.meshes.length,
      materials: scene.materials.length,
      triangles: scene.meshes.reduce((sum, m) => sum + m.indices.length / 3, 0),
      clips: scene.clips.length,
      poses,
      maxMatrixError,
      errors: issues.numErrors,
      warnings: issues.numWarnings,
      notes: issues.numInfos,
    },
  };
}
