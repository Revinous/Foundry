import { validateScene } from "./scene.js";
import type { Clip, Quat, Scene, Transform, Vec3 } from "./types.js";

interface PosedNode {
  readonly id: string;
  /** Includes inherited visibility. A hidden object still has a valid pose. */
  readonly hidden?: true;
  readonly local: Transform;
  /** Column-major matrix, applied to column vectors. */
  readonly worldMatrix: readonly number[];
}

export interface Pose {
  readonly meshSamples?: readonly { meshId:string; positions:readonly number[] }[];
  /** Effective clip time after wrapping or clamping. Zero for the rest pose. */
  readonly timeMs: number;
  /** Same order as the input scene, including when children precede their parents. */
  readonly nodes: readonly PosedNode[];
}

type Track = Clip["tracks"][number];

function lerp(a: Vec3, b: Vec3, t: number): Vec3 {
  const s = 1 - t;
  return [s * a[0] + t * b[0], s * a[1] + t * b[1], s * a[2] + t * b[2]];
}

export function slerp(a: Quat, b: Quat, t: number): Quat {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  // Opposite quaternion signs represent the same rotation. Use the shorter arc.
  const sign = dot < 0 ? -1 : 1;
  const cosine = Math.abs(dot);
  let u = 1 - t;
  let v = t;
  // For nearly parallel endpoints, use normalized linear interpolation.
  if (cosine < 0.9995) {
    const angle = Math.acos(cosine);
    const denominator = Math.sin(angle);
    u = Math.sin(u * angle) / denominator;
    v = Math.sin(v * angle) / denominator;
  }
  v *= sign;
  const x = u * a[0] + v * b[0];
  const y = u * a[1] + v * b[1];
  const z = u * a[2] + v * b[2];
  const w = u * a[3] + v * b[3];
  const norm = Math.hypot(x, y, z, w);
  return [x / norm, y / norm, z / norm, w / norm];
}

function curve<V extends readonly number[] | boolean>(
  source: readonly { timeMs: number; value: V }[],
  mode: Track["interpolation"],
  interpolate: (a: V, b: V, t: number) => V,
): (time: number) => V {
  const copy = (value: V) => (Array.isArray(value) ? [...value] : value) as V;
  const keys = source.map(({ timeMs, value }) => ({ timeMs, value: copy(value) }));
  return (time) => {
    // Upper bound search gives the new value at the exact instant of a step.
    let lo = 0;
    let hi = keys.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (keys[mid]!.timeMs <= time) lo = mid + 1;
      else hi = mid;
    }
    const left = keys[Math.max(0, lo - 1)]!;
    const right = keys[lo];
    if (!lo || !right || mode === "step" || time === left.timeMs) {
      return copy(left.value);
    }
    return interpolate(left.value, right.value, (time - left.timeMs) / (right.timeMs - left.timeMs));
  };
}

/** Sample an already validated channel for stage clock boundaries using playback's interpolation. */
export function trackCurve(track: Track) {
  if (track.channel === "visibility") return curve(track.keys, "step", left => left);
  if (track.channel === "rotation") return curve(track.keys, track.interpolation, slerp);
  return curve(track.keys, track.interpolation, lerp);
}

export function meshCurve({timesMs,positions}:import("./types.js").MeshSamples) {
  return curve(timesMs.map((timeMs, i) => ({ timeMs, value: positions[i]! })),
    "linear", (a, b, t) => a.map((v, j) => v + (b[j]! - v) * t));
}

function copyTransform(t: Transform): Transform {
  return {
    translation: [...t.translation],
    rotation: [...t.rotation],
    scale: [...t.scale],
    pivot: [...t.pivot],
  };
}

export function localMatrix(local: Transform): number[] {
  const [x, y, z, w] = local.rotation;
  const [sx, sy, sz] = local.scale;
  const [px, py, pz] = local.pivot;
  const [tx, ty, tz] = local.translation;
  // T(translation) T(pivot) R S T(-pivot). Keep the pivot fixed under R and S.
  const m = [
    sx * (1 - 2 * (y * y + z * z)), sx * 2 * (x * y + w * z), sx * 2 * (x * z - w * y), 0,
    sy * 2 * (x * y - w * z), sy * (1 - 2 * (x * x + z * z)), sy * 2 * (y * z + w * x), 0,
    sz * 2 * (x * z + w * y), sz * 2 * (y * z - w * x), sz * (1 - 2 * (x * x + y * y)), 0,
    0, 0, 0, 1,
  ];
  m[12] = tx + px - (m[0]! * px + m[4]! * py + m[8]! * pz);
  m[13] = ty + py - (m[1]! * px + m[5]! * py + m[9]! * pz);
  m[14] = tz + pz - (m[2]! * px + m[6]! * py + m[10]! * pz);
  return m;
}

export function multiply(parent: readonly number[], child: readonly number[]): number[] {
  const out = new Array<number>(16);
  for (let column = 0; column < 16; column += 4) {
    for (let row = 0; row < 4; row++) {
      out[column + row] =
        parent[row]! * child[column]! +
        parent[4 + row]! * child[column + 1]! +
        parent[8 + row]! * child[column + 2]! +
        parent[12 + row]! * child[column + 3]!;
    }
  }
  return out;
}

function effectiveTime(time: number, duration: number, loop: boolean): number {
  if (!Number.isFinite(time)) throw new RangeError("Expected a finite time in milliseconds");
  if (!loop) return Math.max(0, Math.min(time, duration));
  const remainder = time % duration;
  const wrapped = remainder < 0 ? duration + remainder : remainder;
  // A very small negative remainder can round back up to duration.
  return wrapped === duration || wrapped === 0 ? 0 : wrapped;
}

interface Binding {
  readonly id: string;
  readonly rest: Transform;
  readonly children: number[];
  parent?: number;
  translation?: (time: number) => Vec3;
  rotation?: (time: number) => Quat;
  scale?: (time: number) => Vec3;
  visible?: (time: number) => boolean;
}

/**
 * Snapshot transforms and channels once. Sampling never edits the input or
 * shares mutable arrays with earlier frames. Recompile after a scene edit.
 */
export function compileSampler(scene: Scene, clipId: string | null): (timeMs: number) => Pose {
  const { nodes, clips } = validateScene(scene);
  const clip = clips.find((item) => item.id === clipId);
  if (clipId !== null && !clip) throw new RangeError("Unknown animation clip");
  const deformations = clip?.meshSamples?.map(row => ({meshId:row.meshId, at:meshCurve(row)}));
  const duration = clip?.durationMs ?? 0;
  const loop = clip?.loop ?? false;
  const index = new Map(nodes.map((node, i) => [node.id, i]));
  const bindings: Binding[] = nodes.map(({ id, transform }) => ({
    id, rest: copyTransform(transform), children: [],
  }));
  const order: number[] = [];
  nodes.forEach(({ parentId }, i) => {
    if (parentId === null) order.push(i);
    else {
      const parent = index.get(parentId)!;
      bindings[i]!.parent = parent;
      bindings[parent]!.children.push(i);
    }
  });
  // Breadth-first ordering avoids recursion even on deep hierarchies.
  for (const i of order) {
    for (const child of bindings[i]!.children) order.push(child);
  }
  for (const track of clip?.tracks ?? []) {
    const binding = bindings[index.get(track.nodeId)!]!;
    if (track.channel === "visibility") {
      binding.visible = curve(track.keys, "step", left => left);
    } else if (track.channel === "rotation") {
      binding.rotation = curve(track.keys, track.interpolation, slerp);
    } else {
      binding[track.channel] = curve(track.keys, track.interpolation, lerp);
    }
  }
  return (time) => {
    const timeMs = effectiveTime(time, duration, loop);
    const result = new Array<PosedNode>(bindings.length);
    for (const i of order) {
      const b = bindings[i]!;
      const local: Transform = {
        translation: b.translation?.(timeMs) ?? [...b.rest.translation],
        rotation: b.rotation?.(timeMs) ?? [...b.rest.rotation],
        scale: b.scale?.(timeMs) ?? [...b.rest.scale],
        pivot: [...b.rest.pivot],
      };
      const matrix = localMatrix(local);
      const worldMatrix = b.parent === undefined ? matrix : multiply(result[b.parent]!.worldMatrix, matrix);
      if (!worldMatrix.every(Number.isFinite)) throw new RangeError("World matrix overflow");
      const hidden = (b.parent !== undefined && result[b.parent]!.hidden) || b.visible?.(timeMs) === false;
      result[i] = { id: b.id, local, worldMatrix, ...(hidden ? { hidden: true } : {}) };
    }
    return { timeMs, nodes: result, ...(deformations ? {
      meshSamples: deformations.map(({meshId, at}) => ({ meshId, positions: at(timeMs) })),
    } : {}) };
  };
}

export function samplePose(scene: Scene, clipId: string | null, timeMs: number): Pose {
  return compileSampler(scene, clipId)(timeMs);
}
