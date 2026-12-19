import type { Scene } from "./types.js";
import { compileSampler } from "./animation.js";
import { check, record, sceneDigest } from "./scene.js";

export type MotionEvent = {
  readonly id: string;
  readonly sequence: number;
  readonly atMs: number;
} & (
  | { readonly kind: "start" | "finish"; readonly operation: string }
  | { readonly kind: "pause" | "resume" }
);

export interface MotionCheckpoint {
  readonly version: 1;
  readonly revision: string;
  readonly clipId: string;
  readonly events: readonly MotionEvent[];
}

/** One ordered host stream per clip. The host owns the clock and checkpoint storage. */
export async function createMotionPlayer(input: Scene, clipId: string, saved?: MotionCheckpoint) {
  const scene = structuredClone(input),
    restore = structuredClone(saved);
  const revision = await sceneDigest(scene);
  const clip = scene.clips.find((c) => c.id === clipId);
  check(clip?.motion?.driver === "event", "clipId", "expected an event clip");
  const at = compileSampler(scene, clipId);
  const events: MotionEvent[] = [],
    seen = new Map<string, MotionEvent>();
  const active = new Set<string>(),
    started = new Set<string>();
  let now = 0,
    paused = false,
    position = 0,
    returning = true;
  const duration = clip.durationMs;
  function state(atMs: number) {
    check(Number.isFinite(atMs) && atMs >= now, "atMs", "time precedes last event");
    const elapsed = paused ? 0 : atMs - now;
    // A brief operation still reaches its destination before the return trip.
    const reverse = returning || (!active.size && elapsed >= duration - position);
    const timeMs = returning
      ? Math.max(0, position - elapsed)
      : reverse
        ? Math.max(0, 2 * duration - position - elapsed)
        : Math.min(duration, position + elapsed);
    return { timeMs, returning: reverse };
  }
  function accept(input: MotionEvent) {
    const e = structuredClone(input);
    const job = e.kind === "start" || e.kind === "finish";
    record(e, "event", ["id", "sequence", "atMs", "kind"], job ? ["operation"] : []);
    check(
      typeof e.id === "string" && e.id.length && Number.isSafeInteger(e.sequence),
      "event",
      "invalid identity",
    );
    check(job || e.kind === "pause" || e.kind === "resume", "event", "unknown action");
    if (job) check(typeof e.operation === "string" && e.operation.length, "event", "missing operation");
    const prior = seen.get(e.id);
    if (prior) {
      check(
        prior.kind === e.kind &&
          prior.atMs === e.atMs &&
          prior.sequence === e.sequence &&
          (!job || ("operation" in prior && prior.operation === e.operation)),
        "event",
        "conflicting duplicate",
      );
      return false;
    }
    check(e.sequence === events.length + 1, "sequence", "out of order, replay missing events first");
    const s = state(e.atMs);
    if (e.kind === "start") {
      check(!started.has(e.operation), "event", "operation already started");
      started.add(e.operation);
      active.add(e.operation);
      s.returning = false;
    } else if (e.kind === "finish") {
      check(active.delete(e.operation), "event", "unmatched finish");
      if (!active.size && s.timeMs === duration) s.returning = true;
    } else {
      check(paused === (e.kind === "resume"), "event", "invalid pause transition");
      paused = !paused;
    }
    now = e.atMs;
    position = s.timeMs;
    returning = s.returning;
    events.push(e);
    seen.set(e.id, e);
    return true;
  }
  if (restore !== undefined) {
    record(restore, "checkpoint", ["version", "revision", "clipId", "events"]);
    check(
      restore.version === 1 &&
        restore.revision === revision &&
        restore.clipId === clipId &&
        Array.isArray(restore.events),
      "checkpoint",
      "wrong scene or clip",
    );
    for (const e of restore.events) check(accept(e), "checkpoint", "duplicate entry");
  }
  return {
    accept,
    sample(atMs: number) {
      return at(state(atMs).timeMs);
    },
    assertReturned(atMs: number) {
      check(
        started.size && !active.size && state(atMs).timeMs === 0 && state(atMs).returning,
        "motion",
        "missing return trip",
      );
    },
    checkpoint(): MotionCheckpoint {
      return { version: 1, revision, clipId, events: structuredClone(events) };
    },
    get nextSequence() {
      return events.length + 1;
    },
  };
}
