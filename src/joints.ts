import type { Clip, Joint, Motion, Quat, Scene, SceneNode, Track, Vec3 } from "./types.js";
import { check, identifier, record, validateScene } from "./scene.js";

type Draft = Omit<Clip, "tracks" | "motion"> & { readonly motion: Motion };

function rotate([x, y, z]: Vec3, angle: number, [a, b, c, d]: Quat): Quat {
  const s = Math.sin(angle / 2),
    w = Math.cos(angle / 2);
  return [
    w * a + s * (x * d + y * c - z * b),
    w * b + s * (y * d + z * a - x * c),
    w * c + s * (z * d + x * b - y * a),
    w * d - s * (x * a + y * b + z * c),
  ];
}

function bake(j: Joint, node: SceneNode, draft: Draft, path: string): Track {
  const { min, max, axis, keys, easing, kind, nodeId } = j;
  check(kind === "hinge" || kind === "slider" || kind === "rotor", path, "unknown joint type");
  check(
    Array.isArray(axis) &&
      axis.length === 3 &&
      axis.every(Number.isFinite) &&
      Math.abs(Math.hypot(...axis) - 1) < 1e-10,
    path,
    "expected unit axis",
  );
  check(
    Number.isFinite(min) &&
      Number.isFinite(max) &&
      min <= 0 &&
      max >= 0 &&
      min < max &&
      (kind !== "hinge" || (min >= -Math.PI && max <= Math.PI)),
    path,
    "invalid limits",
  );
  check(easing === "linear" || easing === "smoothstep" || easing === "smootherstep", path, "unknown easing");
  check(Array.isArray(keys) && keys.length >= 2, path, "expected at least two keys");
  const tau = 2 * Math.PI;
  if (kind === "rotor") {
    check(draft.loop && draft.motion.driver === "timeline", path, "rotor needs a looping timeline");
    check(min === 0 || max === 0, path, "rotor must have one direction");
  }
  const samples = [{ timeMs: 0, value: 0 }];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    record(key, path, ["timeMs", "value"]);
    const { timeMs, value } = key;
    check(Number.isFinite(value) && value >= min && value <= max, path, "exceeds joint limits");
    if (!i) {
      check(timeMs === 0 && value === 0, path, "must start at rest");
      continue;
    }
    const a = keys[i - 1]!;
    check(Number.isFinite(timeMs) && timeMs > a.timeMs && timeMs <= draft.durationMs, path, "invalid time");
    if (kind === "rotor") {
      const arc = value - a.value;
      check(
        (min === 0 ? arc >= 0 : arc <= 0) && Math.abs(arc) <= tau * (1 + Number.EPSILON * keys.length),
        path,
        "rotor needs one direction and at most one turn between keys",
      );
    }
    // Split long arcs so a shortest-path quaternion interpolator follows the authored direction.
    const steps =
      easing !== "linear"
        ? 32
        : kind !== "slider"
          ? Math.max(1, Math.ceil(Math.abs(value - a.value) / (Math.PI / 2)))
          : 1;
    for (let k = 1; k <= steps; k++) {
      const u = k / steps;
      const f =
        easing === "linear"
          ? u
          : easing === "smoothstep"
            ? u * u * (3 - 2 * u)
            : u * u * u * (10 + u * (6 * u - 15));
      const t = k === steps ? timeMs : a.timeMs + (timeMs - a.timeMs) * u;
      const sec = Math.fround(t / 1000);
      check(
        Number.isFinite(sec) && sec > Math.fround(samples.at(-1)!.timeMs / 1000),
        path,
        "times collapse in GLB",
      );
      samples.push({ timeMs: t, value: k === steps ? value : a.value * (1 - f) + value * f });
    }
  }
  const last = keys.at(-1)!;
  check(last.timeMs === draft.durationMs, path, "missing final key");
  check(
    keys.some((k) => k.value !== 0),
    path,
    "stationary joint",
  );
  if (draft.motion.driver === "event") check(last.value !== 0, path, "event needs a destination");
  else if (kind === "rotor") {
    const turns = Math.round(last.value / tau);
    check(
      turns !== 0 && Math.abs(last.value - turns * tau) <= Number.EPSILON * Math.abs(last.value) * 4,
      path,
      "rotor needs whole turns",
    );
  } else check(last.value === 0, path, "missing return to rest");
  const { rotation, translation } = node.transform;
  const common = { nodeId, interpolation: "linear" } as const;
  if (kind !== "slider")
    return {
      ...common,
      channel: "rotation",
      keys: samples.map(({ timeMs, value }) => ({
        timeMs,
        value: rotate(axis, value, rotation),
      })),
    };
  return {
    ...common,
    channel: "translation",
    keys: samples.map(({ timeMs, value }) => ({
      timeMs,
      value: [
        translation[0] + axis[0] * value,
        translation[1] + axis[1] * value,
        translation[2] + axis[2] * value,
      ] as Vec3,
    })),
  };
}

function build(nodes: ReadonlyMap<string, SceneNode>, draft: Draft, path: string) {
  const m = draft.motion;
  record(m, path, ["version", "driver", "fixed", "joints"]);
  check(
    m.version === 1 && (m.driver === "timeline" || (m.driver === "event" && !draft.loop)),
    path,
    "expected v1 timeline or non-looping event",
  );
  check(Array.isArray(m.joints) && m.joints.length && Array.isArray(m.fixed), path, "invalid bindings");
  const ids = new Set<string>(),
    moving = new Set<string>();
  const tracks = m.joints.map((j: Joint, i: number) => {
    const p = path + ".joints[" + i + "]";
    record(j, p, ["id", "nodeId", "axis", "kind", "min", "max", "easing", "keys"]);
    const id = identifier(j.id, p),
      target = identifier(j.nodeId, p);
    const node = nodes.get(target);
    check(node && !ids.has(id) && !moving.has(target), p, "unknown or duplicate binding");
    ids.add(id);
    moving.add(target);
    return bake(j, node, draft, p);
  });
  check(new Set(m.fixed).size === m.fixed.length, path, "duplicate support");
  for (const id of m.fixed) {
    let n = nodes.get(identifier(id, path));
    check(n, path, "unknown support");
    while (n) {
      check(!moving.has(n.id), path, "moving support " + id);
      n = n.parentId === null ? undefined : nodes.get(n.parentId);
    }
  }
  return tracks;
}

/** Build an ordinary clip for applyEdits. A changed rest pose requires a fresh bake. */
export function authorMotion(scene: Scene, draft: Draft): Clip & { motion: Motion } {
  const { nodes } = validateScene(scene);
  const copy = structuredClone(draft);
  const tracks = build(new Map(nodes.map((n) => [n.id, n])), copy, "motion");
  const result = { ...copy, tracks };
  validateScene({ ...scene, clips: [result] });
  return result;
}

export function validateMotion(nodes: ReadonlyMap<string, SceneNode>, clip: Clip, path: string) {
  const expected = build(nodes, clip as Draft, path + ".motion");
  check(expected.length === clip.tracks.length, path, "joint count mismatch");
  for (const [i, t] of expected.entries()) {
    const actual = clip.tracks[i]!;
    check(
      actual.nodeId === t.nodeId &&
        actual.channel === t.channel &&
        actual.interpolation === "linear" &&
        t.keys.length === actual.keys.length &&
        t.keys.every((k, j) => {
          const row = actual.keys[j]!;
          const value = row.value;
          return (
            k.timeMs === row.timeMs &&
            typeof k.value !== "boolean" && typeof value !== "boolean" &&
            k.value.every(
              (v, d) =>
                Number.isFinite(Math.fround(v)) &&
                (value[d] === v || value[d] === Math.fround(v) ||
                  // Different JS engines may round trig in the joint bake a few
                  // bits apart. Keep the actual track and its digest untouched.
                  (t.channel === "rotation" && Math.fround(value[d]!) === Math.fround(v) &&
                   Math.abs(value[d]! - v) <= 4 * Number.EPSILON)),
            )
          );
        }),
      path,
      "stale baked track for " + t.nodeId,
    );
  }
}
