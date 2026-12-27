// Numeric, single-pose handoff. No asset paths, labels or arbitrary renderer directives.
import { Box3, Matrix4, Vector3 } from "three";
import { compileSampler, sceneDigest, validateScene } from "../../dist/index.js";

export async function frame(scene, revision, options = {}) {
  const source = structuredClone(validateScene(scene));
  const {
    width = 640, height = 480, yaw = 0.42, pitch = 0.27, zoom = 1,
    exposure = 1, light = -0.75, clip = null, timeMs = 0, emission = [], ...unknown
  } = structuredClone(options);
  if (Object.keys(unknown).length || ![yaw, pitch, zoom, exposure, light, timeMs].every(Number.isFinite) ||
      ![width, height].every(n => Number.isSafeInteger(n) && n > 0 && n <= 4096) ||
      zoom < .05 || zoom > 500 || Math.abs(pitch) > 1.52 || exposure <= 0)
    throw Error("Unsupported render settings");
  if (await sceneDigest(source) !== revision) throw Error("Stale render revision");
  if (clip === null && timeMs !== 0) throw Error("Specify a clip for motion");
  const at = compileSampler(source, clip);
  const initial = at(0), pose = at(timeMs);
  const glows = new Map();
  for (const { nodeId, rgb } of emission) {
    if (glows.has(nodeId) || !Array.isArray(rgb) || rgb.length !== 3 ||
        !rgb.every(v => Number.isFinite(v) && v >= 0)) throw Error("Invalid emission");
    glows.set(nodeId, rgb);
  }
  const bounds = new Box3();
  const materials = new Map(source.materials.map(m => [m.id, m]));
  const meshes = new Map(source.meshes.map(m => [m.id, m]));
  const deformed = new Map(pose.meshSamples?.map(s => [s.meshId, s.positions]));
  const parts = [];
  for (const [i, node] of source.nodes.entries()) {
    if (!node.meshId) continue;
    const { positions, indices, normals, uv } = meshes.get(node.meshId);
    const { baseColor, metallic, roughness, baseColorPng, clearcoat = 0, clearcoatRoughness = 0,
      anisotropy = 0, transmission = 0, emission: radiance, emissionStrength = 1 } = materials.get(node.materialId);
    // Match the viewport's initial Float32 local boxes. Never reframe between poses.
    const box = new Box3().setFromArray(Float32Array.from(positions));
    bounds.union(box.applyMatrix4(new Matrix4().fromArray(initial.nodes[i].worldMatrix)));
    if (pose.nodes[i].hidden) {
      glows.delete(node.id);
      continue;
    }
    const matrix = pose.nodes[i].worldMatrix;
    if (!new Matrix4().fromArray(matrix).determinant()) throw Error("Singular pose");
    parts.push({ positions: deformed.get(node.meshId) ?? positions, indices,
      normals: deformed.has(node.meshId) ? undefined : normals, uv, matrix, baseColor, metallic, roughness,
      baseColorPng, clearcoat, clearcoatRoughness, anisotropy, transmission,
      emission: glows.get(node.id) ?? radiance?.map(x => x * emissionStrength) ?? [0, 0, 0] });
    glows.delete(node.id);
  }
  if (glows.size) throw Error("Unknown emission target");
  const size = bounds.getSize(new Vector3()), center = bounds.getCenter(new Vector3());
  const radius = size.length() / 2;
  if (!radius || !Number.isFinite(radius)) throw Error("No measurable geometry");
  const span = .64 * Math.max(...size.toArray()) / zoom;
  const eye = new Vector3().setFromSphericalCoords(5 * radius, Math.PI / 2 - pitch, yaw).add(center);
  const camera = { width, height, yaw, pitch, zoom, eye: eye.toArray(), center: center.toArray(),
    radius, halfWidth: span * Math.max(1, width / height), floor: bounds.min.y - .001 * radius };
  return { revision, camera, exposure, light, timeMs: pose.timeMs,
    clipIndex: source.clips.findIndex(c => c.id === clip), parts };
}
