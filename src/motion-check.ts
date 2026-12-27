import { compileSampler } from "./animation.js";
import { check } from "./scene.js";
import type { Joint, Scene, Transform } from "./types.js";

function displacement(j: Joint, local: Transform, rest: Transform) {
  const [x, y, z] = j.axis;
  if (j.kind === "slider")
    return j.axis.reduce((sum, v, i) => sum + v * (local.translation[i]! - rest.translation[i]!), 0);
  // Signed twist of local * inverse(rest) projected onto the declared hinge.
  const [a, b, c, d] = rest.rotation,
    [i, k, l, w] = local.rotation;
  const dot = i * a + k * b + l * c + w * d;
  const sin =
    x * (i * d - w * a - k * c + l * b) +
    y * (k * d - w * b - l * a + i * c) +
    z * (l * d - w * c - i * b + k * a);
  return 2 * Math.atan2(sin, dot);
}

function box(vertices: readonly number[], m: readonly number[]) {
  const lo = [Infinity, Infinity, Infinity],
    hi = lo.map((v) => -v);
  for (let i = 0; i < vertices.length; i += 3)
    for (let d = 0; d < 3; d++) {
      const p =
        m[d]! * vertices[i]! + m[d + 4]! * vertices[i + 1]! + m[d + 8]! * vertices[i + 2]! + m[d + 12]!;
      check(Number.isFinite(p), "bounds", "world coordinate overflow");
      lo[d] = Math.min(lo[d]!, p);
      hi[d] = Math.max(hi[d]!, p);
    }
  return { lo, hi };
}
type Box = ReturnType<typeof box>;

// Intersect all six linear inequalities over the same normalized time interval.
// Touch counts as overlap. These are world AABBs, not triangle contacts.
function overlaps(a: Box, b: Box, endA = a, endB = b) {
  let enter = 0,
    exit = 1;
  for (const [left, right, p, q] of [
    [a, b, endA, endB],
    [b, a, endB, endA],
  ] as const) {
    for (let d = 0; d < 3; d++) {
      const start = left.lo[d]! - right.hi[d]!,
        end = p.lo[d]! - q.hi[d]!;
      check(Number.isFinite(start - end), "bounds", "relative coordinate overflow");
      if (start > 0 && end > 0) return false;
      if (start > 0) enter = Math.max(enter, start / (start - end));
      else if (end > 0) exit = Math.min(exit, start / (start - end));
    }
  }
  return enter <= exit;
}

export interface Inspection {
  /** Compare fixed anchors against a previously approved scene. */
  readonly reference?: Scene;
  /** Require stationary mesh nodes to touch this horizontal plane. */
  readonly ground?: { readonly nodes: readonly string[]; readonly y: number; readonly tolerance: number };
  readonly pairs?: readonly (readonly [string, string])[];
}

export function inspectMotion(scene: Scene, clipId: string, options: Inspection = {}) {
  const at = compileSampler(scene, clipId);
  const clip = scene.clips.find((c) => c.id === clipId)!;
  const motion = clip.motion;
  check(motion, "clip", "expected editable motion");
  const indices = new Map(scene.nodes.map((n, i) => [n.id, i]));
  const meshes = new Map(scene.meshes.map((m) => [m.id, m]));
  const joints = new Map(motion.joints.map((j) => [j.nodeId, j]));
  const rest = compileSampler(scene, null)(0);
  const reference = options.reference ? compileSampler(options.reference, null)(0) : rest;
  for (const id of motion.fixed) {
    const expected = reference.nodes.find((n) => n.id === id);
    const actual = rest.nodes[indices.get(id)!]!;
    check(
      expected && expected.worldMatrix.every((v, i) => Math.abs(v - actual.worldMatrix[i]!) <= 1e-9),
      id,
      "support shifted",
    );
  }

  function shape(id: string) {
    const index = indices.get(id);
    check(index !== undefined && scene.nodes[index]!.meshId, id, "expected a mesh node");
    const vertices = meshes.get(scene.nodes[index]!.meshId!)!.positions;
    let cursor: string | null = id,
      linear = true,
      stationary = true;
    let rootHinge: Transform | undefined;
    while (cursor !== null) {
      const j = joints.get(cursor);
      const node: Scene["nodes"][number] = scene.nodes[indices.get(cursor)!]!;
      if (j && j.kind !== "slider" && stationary && node.parentId === null) rootHinge = node.transform;
      if (j) stationary = false;
      if (j && j.kind !== "slider") linear = false;
      cursor = node.parentId;
    }
    // A rigid subtree under a single root hinge fits inside a sphere about
    // the world pivot for every angle. Failure to separate envelopes is inconclusive.
    let envelope: Box | undefined;
    if (stationary) envelope = box(vertices, rest.nodes[index]!.worldMatrix);
    if (rootHinge && Math.abs(Math.hypot(...rootHinge.rotation) - 1) < 1e-12) {
      const m = rest.nodes[index]!.worldMatrix;
      const { pivot, translation } = rootHinge;
      const center = pivot.map((v, i) => v + translation[i]!);
      let radius = 0;
      for (let i = 0; i < vertices.length; i += 3) {
        const r = center.map(
          (v, d) =>
            m[d]! * vertices[i]! +
            m[d + 4]! * vertices[i + 1]! +
            m[d + 8]! * vertices[i + 2]! +
            m[d + 12]! -
            v,
        );
        radius = Math.max(radius, Math.hypot(...r));
      }
      // Expand outward for numerical noise on the rest transform.
      radius += 1e-10 * Math.max(1, radius, ...center.map(Math.abs));
      envelope = { lo: center.map((x) => x - radius), hi: center.map((x) => x + radius) };
    }
    return { index, vertices, linear, stationary, envelope };
  }
  const ground = options.ground;
  if (ground) {
    check(
      Number.isFinite(ground.y) &&
        Number.isFinite(ground.tolerance) &&
        ground.tolerance >= 0 &&
        ground.nodes.length,
      "ground",
      "expected a support and plane in metres",
    );
    for (const id of ground.nodes) {
      const s = shape(id);
      check(
        s.stationary &&
          Math.abs(box(s.vertices, rest.nodes[s.index]!.worldMatrix).lo[1]! - ground.y) <= ground.tolerance,
        id,
        "support moved or lost contact",
      );
    }
  }

  const times = new Set<number>();
  const ranges = motion.joints.map((j) => ({
    id: j.id,
    unit: j.kind === "slider" ? "m" : "rad",
    low: { value: Infinity, timeMs: 0 },
    high: { value: -Infinity, timeMs: 0 },
  }));
  for (const track of clip.tracks)
    track.keys.forEach(({ timeMs }, i) => {
      times.add(timeMs);
      if (i) times.add((timeMs + track.keys[i - 1]!.timeMs) / 2);
    });
  const samples = [...times].sort((a, b) => a - b);
  const pairs = (options.pairs ?? []).map(([a, b]) => {
    const left = shape(a),
      right = shape(b);
    const separated = !!(left.envelope && right.envelope && !overlaps(left.envelope, right.envelope));
    return {
      a,
      b,
      left,
      right,
      separated,
      continuous: left.linear && right.linear,
      previous: undefined as [Box, Box] | undefined,
      overlap: false,
    };
  });
  const previousAngles = motion.joints.map(() => 0);
  for (const timeMs of samples) {
    const pose = at(timeMs);
    motion.joints.forEach((j, i) => {
      const index = indices.get(j.nodeId)!;
      let value = displacement(j, pose.nodes[index]!.local, scene.nodes[index]!.transform);
      if (j.kind === "rotor") {
        // Keys and their midpoints are ordered, with well under a half-turn
        // between samples. Recover the signed angle through each quaternion wrap.
        const tau=2*Math.PI;
        value += tau*Math.round((previousAngles[i]!-value)/tau);
        previousAngles[i]=value;
      }
      const range = ranges[i]!;
      if (value < range.low.value) range.low = { value, timeMs };
      if (value > range.high.value) range.high = { value, timeMs };
    });
    for (const pair of pairs) {
      if (pair.separated || pair.overlap) continue;
      const { left, right, previous } = pair;
      const a = box(left.vertices, pose.nodes[left.index]!.worldMatrix);
      const b = box(right.vertices, pose.nodes[right.index]!.worldMatrix);
      pair.overlap ||= previous && pair.continuous ? overlaps(...previous, a, b) : overlaps(a, b);
      pair.previous = [a, b];
    }
  }
  return {
    ranges,
    sampleTimesMs: samples,
    fixed: motion.fixed,
    ground: ground?.nodes ?? [],
    coverage: "Baked keys and midpoints. Local joint extrema, subject to floating point precision.",
    clearance: pairs.map(({ a, b, overlap, continuous, separated }) => ({
      a,
      b,
      continuous: continuous || separated,
      worldAabb: overlap ? "overlap" : continuous || separated ? "separated" : "unknown",
    })),
  };
}
