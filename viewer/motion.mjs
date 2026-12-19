// Probe real mesh vertices at axis extrema. A center alone misses rotating parts.
function probes(positions) {
  const indices = [0, 0, 0, 0, 0, 0];
  for (let i = 3; i < positions.length; i += 3)
    for (let a = 0; a < 3; a++) {
      if (positions[i + a] < positions[indices[a] + a]) indices[a] = i;
      if (positions[i + a] > positions[indices[a + 3] + a]) indices[a + 3] = i;
    }
  return Array.from(new Set(indices), (i) => positions.slice(i, i + 3));
}

export function sampleMotion(scene, clip, sample, divisions = 64) {
  if (!Number.isInteger(divisions) || divisions < 1) throw new RangeError("Invalid sampling resolution");
  const meshPoints = new Map(scene.meshes.map((m) => [m.id, probes(m.positions)]));
  const probesByNode = scene.nodes.flatMap(({ id, meshId }, i) =>
    (meshPoints.get(meshId) ?? []).map(([x, y, z]) => ({ id, i, x, y, z, axes: [{}, {}, {}] })),
  );
  const times = new Set(Array.from({ length: divisions + 1 }, (_, i) => (i * clip.durationMs) / divisions));
  for (const track of clip.tracks)
    track.keys.forEach(({ timeMs }, i) => {
      times.add(timeMs);
      if (i) times.add((timeMs + track.keys[i - 1].timeMs) / 2);
    });
  let peak = null;
  for (const time of [...times].sort((a, b) => a - b)) {
    const pose = sample(time);
    for (const { id, i, x, y, z, axes } of probesByNode) {
      const m = pose.nodes[i].worldMatrix;
      for (let a = 0; a < 3; a++) {
        const v = m[a] * x + m[4 + a] * y + m[8 + a] * z + m[12 + a],
          range = axes[a];
        if (range.min === undefined || v < range.min) {
          range.min = v;
          range.low = time;
        }
        if (range.max === undefined || v > range.max) {
          range.max = v;
          range.high = time;
        }
        const travel = range.max - range.min;
        if (travel > (peak?.travel ?? 0))
          peak = { id, axis: "xyz"[a], travel, low: range.low, high: range.high };
      }
    }
  }
  return { samples: times.size, peak };
}

// Validate unadorned frames, excluding selection overlays and surrounding UI.
export function compareMotion(a, b) {
  if (!a?.ok || !b?.ok) return { valid: false, reason: "render failed" };
  for (const item of [a, b]) {
    const n = item.width * item.height * 4;
    if (
      !item.id ||
      !item.clip ||
      !item.revision ||
      !Number.isFinite(item.time) ||
      !Number.isInteger(item.frame) ||
      !n ||
      item.rgba?.length !== n ||
      item.mask?.length !== n ||
      item.matrix?.length !== 16
    )
      return { valid: false, reason: "missing frame evidence" };
  }
  if (
    a.revision !== b.revision ||
    a.id !== b.id ||
    a.view !== b.view ||
    a.clip !== b.clip ||
    a.width !== b.width ||
    a.height !== b.height
  )
    return { valid: false, reason: "different views" };
  if (a.time === b.time || a.frame === b.frame) return { valid: false, reason: "stalled" };
  if (!a.visible || !b.visible) return { valid: false, reason: "occluded" };
  if (a.matrix.every((v, i) => v === b.matrix[i])) return { valid: false, reason: "static component" };
  let changes = 0;
  for (let k = 0; k < a.rgba.length; k += 4) {
    if (!a.mask[k] && !b.mask[k]) continue;
    if (Math.max(...[0, 1, 2].map((c) => Math.abs(a.rgba[k + c] - b.rgba[k + c]))) > 2) changes++;
  }
  return changes ? { valid: true, changes } : { valid: false, reason: "no visible change" };
}
