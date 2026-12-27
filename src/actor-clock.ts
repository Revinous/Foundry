import { trackCurve } from "./animation.js";
import { check, record } from "./scene.js";
import type { Clip, Track, Vec3 } from "./types.js";

interface Anchor { timeMs: number; sourceMs: number }
export type ActorClock =
  | { phaseMs?: number; speed?: number; keys?: never }
  | { keys: readonly Anchor[]; phaseMs?: never; speed?: never };
export interface TravelKey { timeMs: number; translation: Vec3 }

export function travelTrack(id: string, travel: readonly TravelKey[], rest: Vec3, durationMs?: number): Track {
  check(Array.isArray(travel) && travel.length && durationMs, id, "travel needs keys and stage duration");
  const keys = travel.map(k => {
    record(k, id, ["timeMs", "translation"]);
    check(k.timeMs <= durationMs, id, "travel exceeds stage duration");
    return { timeMs: k.timeMs, value: k.translation };
  });
  if (keys[0]!.timeMs !== 0) keys.unshift({ timeMs: 0, value: rest });
  return { nodeId: id, channel: "translation", interpolation: "linear", keys };
}

function anchors(id: string, duration: number, clock: ActorClock): Anchor[] {
  record(clock, id, [], ["phaseMs", "speed", "keys"]);
  if (clock.keys !== undefined) {
    check(Array.isArray(clock.keys) && clock.keys.length >= 2 && !("speed" in clock || "phaseMs" in clock),
      id, "clock.keys requires two or more keys and no speed or phaseMs");
    let t = -1, source = -Infinity;
    for (const k of clock.keys) {
      record(k, id, ["timeMs", "sourceMs"]);
      check(Number.isFinite(k.timeMs) && (t < 0 ? k.timeMs === 0 : k.timeMs > t) && k.timeMs <= duration,
        id, "clock.timeMs must start at zero and increase within the stage");
      check(Number.isFinite(k.sourceMs) && k.sourceMs >= source, id, "sourceMs must not run backwards");
      t = k.timeMs; source = k.sourceMs;
    }
    return [...clock.keys, ...(t < duration ? [{timeMs: duration, sourceMs: source}] : [])];
  }
  const {speed = 1, phaseMs = 0} = clock;
  check(Number.isFinite(speed) && speed >= 0 && Number.isFinite(phaseMs) && Number.isFinite(phaseMs + speed * duration),
    id, "invalid clock speed or phase");
  return [{ timeMs: 0, sourceMs: phaseMs }, { timeMs: duration, sourceMs: phaseMs + speed * duration }];
}

function wrap(t: number, duration: number, loop: boolean) {
  if (!loop) return Math.min(duration, Math.max(0, t));
  const r = t % duration;
  return r < 0 ? duration + r : r === 0 ? 0 : r;
}

// A clock is a piecewise linear map. Pull each crossed source key back to
// stage time, including seam and hold boundaries, rather than sampling at fps.
export function actorClock(id: string, source: Clip, duration: number, spec: ActorClock,
  budget: { remaining: number }) {
  const points = anchors(id, duration, spec);
  const d = source.durationMs, loop = source.loop;
  for (const p of points) {
    check(Math.abs(p.sourceMs / d) <= 2 ** 30, id, "clock outside reliable precision");
  }
  function sourceTime(t: number) {
    const i = points.findIndex(p => p.timeMs >= t);
    if (i <= 0) return wrap(points[i < 0 ? points.length-1 : 0]!.sourceMs, d, loop);
    const a = points[i-1]!, b = points[i]!;
    return wrap(t === b.timeMs ? b.sourceMs :
      a.sourceMs + (b.sourceMs - a.sourceMs) * ((t-a.timeMs)/(b.timeMs-a.timeMs)), d, loop);
  }
  function bake(track: Track): Track {
    const sample = trackCurve(track);
    const keys: { timeMs: number; value: ReturnType<typeof sample> }[] = [];
    function push(timeMs: number, value: ReturnType<typeof sample>) {
      // A normalized curve key can land a few ulps from the same director
      // anchor. Collapse only roundoff with the same representable GLB pose.
      const last = keys.at(-1);
      const time = Math.fround(timeMs / 1000);
      if (last && time === Math.fround(last.timeMs / 1000) &&
          Math.abs(timeMs - last.timeMs) <= 4 * Number.EPSILON * Math.abs(timeMs) &&
          typeof value !== "boolean" && typeof last.value !== "boolean") {
        const prior = last.value;
        if (value.every((v,i) => Math.fround(v) === Math.fround(prior[i]!) ||
            Math.abs(v - prior[i]!) <= 4 * Number.EPSILON)) return;
      }
      check(Number.isFinite(time) && time > Math.fround((keys.at(-1)?.timeMs ?? -1) / 1000),
        id, "clock keys collapse in GLB");
      check(--budget.remaining >= 0, id, "clock expansion exceeds stage key budget");
      keys.push({ timeMs, value });
    }
    push(0, sample(sourceTime(0)));
    const first = sample(0), end = sample(d);
    const closed = track.interpolation === "step" ||
      (typeof first !== "boolean" && typeof end !== "boolean" &&
        (first.every((x,i) => Math.abs(x - end[i]!) < 1e-7) ||
          (track.channel === "rotation" && first.every((x,i) => Math.abs(x + end[i]!) < 1e-7))));
    for (let i=1; i<points.length; i++) {
      const a = points[i-1]!, b = points[i]!;
      const start = a.sourceMs, stop = b.sourceMs;
      const project = (k: number) => a.timeMs + (k-start)/(stop-start)*(b.timeMs-a.timeMs);
      if (stop > start) {
        const from = loop ? Math.floor(start/d) : 0, to = loop ? Math.floor(stop/d) : 0;
        check(to === from || closed, id, "cannot wrap a discontinuous linear track");
        for (let n=from; n<=to; n++) {
          const base = n*d;
          if (start < base && base < stop) push(project(base), first);
          let lo=0, hi=track.keys.length;
          while (lo < hi) {
            const mid = Math.floor((lo+hi)/2);
            if (track.keys[mid]!.timeMs + base <= start) lo=mid+1;
            else hi=mid;
          }
          for (let k=lo; k<track.keys.length; k++) {
            const key = track.keys[k]!;
            if (key.timeMs === 0 || (loop && key.timeMs === d)) continue;
            if (key.timeMs + base >= stop) break;
            push(project(base + key.timeMs), key.value);
          }
        }
      }
      push(b.timeMs, sample(wrap(b.sourceMs, d, loop)));
    }
    return { ...track, keys } as Track;
  }
  return { sourceTime, bake };
}
