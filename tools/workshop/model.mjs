import { samplePose } from "../../dist/index.js";
import { inspectTopology } from "../../dist/geometry.js";
import { fingerprint, proposeStudio } from "../../dist/studio.js";

function part(source, id) {
  const target = source.parts.find((p) => p[0] === id);
  if (!target) throw Error("Unknown component: " + id);
  return target;
}

function stack(shape, steps) {
  return shape[0] === "stack" ? ["stack", shape[1], [...shape[2], ...steps]] : ["stack", shape, steps];
}

export async function edit(source, { id, shape, steps, finish }) {
  const p = part(source, id);
  const current = p[1];
  const changed = shape ?? p[2];
  const patch = { parts: [], materials: {} };
  if (shape || steps) {
    const replacement = [...p];
    replacement[2] = steps ? stack(changed, steps) : changed;
    patch.parts.push(replacement);
  }
  if (finish) {
    if (source.parts.filter((r) => r[1] === current).length > 1)
      patch.localMaterials = { [current]: { parts: [id], value: finish } };
    else patch.materials[current] = finish;
  }
  const approval = {
    source: await fingerprint(source),
    parts: [id],
    materials: [current],
    localParts: [id],
  };
  const candidate = await proposeStudio(source, patch, approval);
  return { source: candidate.source, report: { id, material: part(candidate.source, id)[1] } };
}

// Author separate editable instances. Each one inherits its own rest transform, finish
// and rig, unlike a single combined Studio array. Never evaluate agent-provided code.
export function repeat(
  source,
  { id, copies, angle = 0, axis = [0, 1, 0], pivot = [0, 0, 0], offset = [0, 0, 0], curve, materials },
) {
  const template = part(source, id);
  if (!curve && !angle && offset.every((x) => !x)) throw Error("Provide a transform or a cubic path");
  if (curve && (curve.length !== 4 || curve[0].some((x) => x !== 0)))
    throw Error("Offsets start at [0,0,0] and require four cubic control points");
  if (
    new Set(copies).size !== copies.length ||
    copies.some((name) => source.parts.some((p) => p[0] === name))
  )
    throw Error("Every copy needs a fresh identifier");
  if (
    source.parts.length + copies.length > 512 ||
    JSON.stringify(template).length * copies.length > 4 * 1024 * 1024
  )
    throw Error("Pattern exceeds the Studio workspace");
  const placements = new Set(["0,0,0,0"]);
  for (const [i, key] of copies.entries()) {
    const k = i + 1,
      t = k / copies.length,
      u = 1 - t;
    const delta = offset.map(
      (x, j) =>
        x * k +
        (curve
          ? 3 * u * u * t * curve[1][j] + 3 * u * t * t * curve[2][j] + t * t * t * curve[3][j]
          : 0),
    );
    const ops = [];
    if (angle) ops.push(["rotate", angle * k, pivot, axis]);
    if (delta.some(Boolean)) ops.push(["translate", delta]);
    const placement = [(((angle * k) % 360) + 360) % 360, ...delta].map(Math.fround).join(",");
    if (placements.has(placement)) throw Error("Pattern returns a duplicate placement at " + key);
    placements.add(placement);
    const row = [...template];
    row[0] = key;
    if (materials) row[1] = materials[i % materials.length];
    row[2] = stack(template[2], ops);
    source.parts.push(row);
  }
  return { source, report: { from: id, added: copies } };
}

export function inspect({ source, scene, revision, digest }, { id, timeMs = 0 }) {
  const clip = scene.clips[0];
  if (timeMs < 0 || (timeMs && (!clip || timeMs > clip.durationMs)))
    throw Error("Outside the motion timeline");
  const pose = samplePose(scene, clip?.id ?? null, timeMs);
  const info = { revision, scene: digest, durationMs: clip?.durationMs ?? 0, timeMs: pose.timeMs };
  if (!id)
    return {
      ...info,
      parts: source.parts.map((p) => p[0]),
      materials: Object.keys(source.materials),
      joints: source.joints.map((p) => p[0]),
    };
  const row = part(source, id);
  const mesh = scene.meshes.find((m) => m.id === id);
  const matrix = pose.nodes.find((n) => n.id === id).worldMatrix;
  const min = [Infinity, Infinity, Infinity],
    max = min.map(() => -Infinity);
  for (let i = 0; i < mesh.positions.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const x =
        1000 *
        (matrix[j] * mesh.positions[i] +
          matrix[j + 4] * mesh.positions[i + 1] +
          matrix[j + 8] * mesh.positions[i + 2] +
          matrix[j + 12]);
      min[j] = Math.min(min[j], x);
      max[j] = Math.max(max[j], x);
    }
  }
  return {
    ...info,
    row,
    finish: source.materials[row[1]],
    joint: source.joints.find((j) => j[0] === row[3]) ?? null,
    worldBoundsMm: { min, max },
    topology: inspectTopology(mesh),
  };
}
