import { canonicalJSON, check, identifier, record, sceneDigest, validateScene } from "./scene.js";
import { compileSampler, type Pose } from "./animation.js";
import type { Scene, Vec3 } from "./types.js";

export interface FilmCamera {
  /** Unwrapped degrees, orbit distance and aim offsets in rest-bound radii. */
  yaw: number;
  pitch: number;
  distance: number;
  aim: Vec3;
  lens: number;
}
export interface CameraKey extends FilmCamera {
  frame: number;
  ease: "hold" | "linear" | "smooth";
}
/** Numeric limits and initial values [min, max, default] for the film renderer and editors. */
export const filmLookChannels = Object.freeze({
  keyYaw: [-360, 360, -45], keyPitch: [1, 89, 50],
  key: [0, 8, 1], fill: [0, 8, 0.5], rim: [0, 8, 1],
  warmth: [-1, 1, 0], exposure: [0.05, 8, 1], reflections: [0, 4, 1],
  softness: [0, 1, 0.35], focus: [-10, 10, 0], aperture: [0, 0.15, 0],
  shutter: [0, 360, 0], bloom: [0, 1, 0],
} as const);
type Channel = keyof typeof filmLookChannels;
const channels = Object.keys(filmLookChannels) as Channel[];
for (const channel of channels) Object.freeze(filmLookChannels[channel]);
export type FilmLook = Record<Channel, number>;
export type LookKey = { frame: number } & Partial<FilmLook>;
export interface Shot {
  id: string;
  frames: number;
  clip: string | null;
  inMs: number;
  outMs: number;
  keys: CameraKey[];
  /** Each field interpolates independently in local frames, with defaults at zero. */
  look?: LookKey[];
}
export interface Cut {
  version: 1;
  revision: string;
  fps: number;
  shots: Shot[];
}
export interface FilmFrame {
  revision: string;
  frame: number;
  shot: string;
  local: number;
  camera: FilmCamera;
  pose: Pose;
  look?: FilmLook;
  /** Non-serialized sampler on cinematic frames. Offsets are local fractions in [-1, 1]. */
  subframe?: (offset: number) => FilmFrame;
}
export interface Film {
  readonly revision: string;
  readonly fps: number;
  readonly frames: number;
  sample(frame: number): FilmFrame;
}

function between(value: unknown, min: number, max: number, path: string) {
  check(typeof value === "number" && Number.isFinite(value) && value >= min && value <= max,
    path, "expected a number in [" + min + ", " + max + "]");
  return value;
}
function integer(value: unknown, min: number, max: number, path: string) {
  check(Number.isSafeInteger(value), path, "expected an integer");
  return between(value, min, max, path);
}
function validateCut(value: unknown, revision: string, clips: Map<string, number>) {
  const cut = record(value, "cut", ["version", "revision", "fps", "shots"]);
  check(cut.version === 1 && cut.revision === revision, "cut", "wrong version or scene revision");
  integer(cut.fps, 1, 120, "cut.fps");
  check(Array.isArray(cut.shots) && cut.shots.length, "shots", "empty sequence");
  const ids = new Set<string>();
  let total = 0;
  for (const [i, raw] of cut.shots.entries()) {
    const p = "shots[" + i + "]";
    const s = record(raw, p, ["id", "frames", "clip", "inMs", "outMs", "keys"], ["look"]);
    const id = identifier(s.id, p);
    check(!ids.has(id), p, "duplicate shot");
    ids.add(id);
    const count = integer(s.frames, 1, Number.MAX_SAFE_INTEGER, p + ".frames");
    total += count;
    check(Number.isSafeInteger(total), p, "frame count overflow");
    const duration = s.clip === null ? 0 : typeof s.clip === "string" ? clips.get(s.clip) : undefined;
    check(duration !== undefined, p, "unknown clip");
    between(s.inMs, 0, duration, p + ".inMs");
    between(s.outMs, 0, duration, p + ".outMs");
    check(Array.isArray(s.keys) && s.keys.length, p, "camera key required");
    let prior = -1;
    for (const [j, item] of s.keys.entries()) {
      const q = p + ".keys[" + j + "]";
      const k = record(item, q, ["frame", "ease", "yaw", "pitch", "distance", "aim", "lens"]);
      prior = integer(k.frame, prior + 1, count - 1, q + ".frame");
      check(j || prior === 0, q, "first camera key must be at zero");
      check(k.ease === "hold" || k.ease === "linear" || k.ease === "smooth", q, "invalid easing");
      between(k.yaw, -360000, 360000, q + ".yaw");
      between(k.pitch, -89.9, 89.9, q + ".pitch");
      between(k.lens, 1, 2000, q + ".lens");
      between(k.distance, .01, 1000, q + ".distance");
      check(Array.isArray(k.aim) && k.aim.length === 3, q, "expected three aim offsets");
      for (const axis of k.aim) between(axis, -1000, 1000, q + ".aim");
    }
    if (s.look !== undefined) {
      check(Array.isArray(s.look) && s.look.length, p + ".look", "look key required");
      prior = -1;
      for (const [j, item] of s.look.entries()) {
        const q = p + ".look[" + j + "]";
        const key = record(item, q, ["frame"], channels);
        prior = integer(key.frame, prior + 1, count - 1, q + ".frame");
        check(j || prior === 0, q, "first look key must be at zero");
        check(Object.keys(key).length > 1, q, "specify a look channel");
        for (const field of channels) if (Object.hasOwn(key, field)) {
          const [min, max] = filmLookChannels[field];
          between(key[field], min, max, q + "." + field);
        }
      }
      validateFocus(s.keys, s.look, p + ".look.focus");
    }
  }
  return structuredClone(value) as Cut;
}

// Find the last inclusive start. Seeking always uses the same path as playback.
function at(starts: number[], frame: number) {
  let lo = 0, hi = starts.length;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (starts[mid]! <= frame) lo = mid;
    else hi = mid;
  }
  return lo;
}

function curve(keys: LookKey[], name: Channel) {
  const times = [0], values: number[] = [keys[0]![name] ?? filmLookChannels[name][2]];
  for (const key of keys) {
    if (key.frame === 0 || key[name] === undefined) continue;
    times.push(key.frame);
    values.push(key[name]);
  }
  return (n: number) => {
    const i = at(times, n), a = values[i]!, b = values[i + 1];
    if (b === undefined) return a;
    return a + (b - a) * ((n - times[i]!) / (times[i + 1]! - times[i]!));
  };
}

function compileLook(keys: LookKey[]) {
  const curves = channels.map(name => [name, curve(keys, name)] as const);
  return (local: number) => {
    const look = {} as FilmLook;
    for (const [field, sample] of curves) look[field] = sample(local);
    return look;
  };
}

// The focal plane must stay in front of the lens even during fractional shutter samples.
// On each interval the offset is linear and the dolly is held, linear or smoothstep.
function validateFocus(camera: CameraKey[], look: LookKey[], path: string) {
  if (!look.some(k => (k.focus ?? 0) < 0)) return;
  const focus = curve(look, "focus");
  const frames = camera.map(k => k.frame);
  const breaks = [...new Set([...frames, ...look.map(k => k.frame)])].sort((a,b) => a - b);
  for (const [i, start] of breaks.entries()) {
    const k = at(frames, start), a = camera[k]!, b = camera[k + 1];
    function verify(n: number) {
      check(interpolate(a,b,n).distance + focus(n) >= .01, path, "focus is too close or behind lens");
    }
    verify(start);
    const end = breaks[i + 1];
    if (end === undefined) continue;
    verify(end); // left limit of a possible held cut
    if (!b || a.ease !== "smooth" || b.distance === a.distance) continue;
    // Solve d/du (distance + offset) = 6 Δdistance u(1-u) + Δoffset.
    const span = b.frame - a.frame;
    const slope = (focus(end) - focus(start)) * span / (end - start);
    const disc = 1 + 2 * slope / (3 * (b.distance - a.distance));
    if (disc < 0 || disc > 1) continue;
    for (const sign of [-1, 1]) {
      const n = a.frame + span * (1 + sign * Math.sqrt(disc)) / 2;
      if (n > start && n < end) verify(n);
    }
  }
}

function interpolate(a: CameraKey, b: CameraKey | undefined, local: number): FilmCamera {
  const u = b ? (local - a.frame) / (b.frame - a.frame) : 0;
  const t = a.ease === "hold" ? 0 : a.ease === "smooth" ? u * u * (3 - 2 * u) : u;
  const end = b ?? a;
  const mix = (x: number, y: number) => x + (y - x) * t;
  return {
    yaw: mix(a.yaw, end.yaw), pitch: mix(a.pitch, end.pitch),
    distance: mix(a.distance, end.distance), lens: mix(a.lens, end.lens),
    aim: [mix(a.aim[0], end.aim[0]), mix(a.aim[1], end.aim[1]), mix(a.aim[2], end.aim[2])],
  };
}

/** Snapshot once. Timeline changes never rehash or modify the source geometry. */
export async function createProduction(input: Scene) {
  const scene = validateScene(structuredClone(input));
  const revision = await sceneDigest(scene);
  const clips = new Map(scene.clips.map(c => [c.id, c.durationMs]));
  const samplers = new Map<string | null, (ms: number) => Pose>();
  function sampler(id: string | null) {
    if (!samplers.has(id)) samplers.set(id, compileSampler(scene, id));
    return samplers.get(id)!;
  }
  function compile(value: unknown): Film {
    const cut = validateCut(value, revision, clips);
    let frames = 0;
    const starts = cut.shots.map(s => { const start = frames; frames += s.frames; return start; });
    const keys = cut.shots.map(s => s.keys.map(k => k.frame));
    const looks = cut.shots.map(s => s.look && compileLook(s.look));
    function evaluate(i: number, local: number): FilmFrame {
      const s = cut.shots[i]!;
      const k = at(keys[i]!, local);
      const camera = interpolate(s.keys[k]!, s.keys[k + 1], local);
      const pose = sampler(s.clip)(s.inMs + (s.outMs - s.inMs) * (local / s.frames));
      const result: FilmFrame = { revision, shot: s.id, frame: starts[i]! + local, local, camera, pose };
      const look = looks[i];
      if (look) {
        result.look = look(local);
        Object.defineProperty(result, "subframe", { value: (offset: number) => {
          between(offset, -1, 1, "offset");
          return evaluate(i, Math.max(0, Math.min(s.frames - 1, local + offset)));
        } });
      }
      return result;
    }
    return Object.freeze({
      revision, fps: cut.fps, frames,
      sample(frame: number) {
        integer(frame, 0, frames - 1, "frame");
        const i = at(starts, frame);
        return evaluate(i, frame - starts[i]!);
      },
    });
  }
  function start(clip: string | null = scene.clips[0]?.id ?? null, fps = 24): Cut {
    const outMs = clip === null ? 0 : clips.get(clip);
    check(outMs !== undefined, "clip", "unknown clip");
    integer(fps, 1, 120, "fps");
    const frames = Math.max(1, Math.round((outMs || 4000) * fps / 1000));
    const key: CameraKey = { frame: 0, yaw: -24, pitch: 14, distance: 4, lens: 45,
      aim: [0, 0, 0], ease: "smooth" };
    const keys = [key];
    if (frames > 1) keys.push({ ...key, aim: [0, 0, 0], frame: frames - 1, yaw: 32, pitch: 22 });
    return { version: 1, revision, fps, shots: [{ id: "shot-1", frames, clip, inMs: 0, outMs, keys }] };
  }
  return Object.freeze({
    revision, compile, start,
    scene: () => structuredClone(scene),
    rest: () => sampler(null)(0),
    save: (cut: Cut) => canonicalJSON({ scene, cut: validateCut(cut, revision, clips) }),
  });
}

export async function openProduction(json: string) {
  const data = record(JSON.parse(json), "project", ["scene", "cut"]);
  const production = await createProduction(validateScene(data.scene));
  production.compile(data.cut);
  return { production, cut: data.cut as Cut };
}
