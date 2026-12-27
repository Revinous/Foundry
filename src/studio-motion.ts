import type { Joint, Vec3 } from "./types.js";
import { finite } from "./geometry-core.js";
import { check, record } from "./scene.js";

// Keep the editable keys. The core motion compiler checks limits, rest,
// loop closure, interpolation and GLB sample precision for both syntaxes.
export function studioJoint(id: string, axis: Vec3, ms: number, curve: unknown): Joint {
  const spec =
    typeof curve === "number"
      ? { kind: "hinge", easing: "smoothstep", keys: [0, curve, 0, -curve, 0].map((v, i) => [i / 4, v]) }
      : record(curve, id, ["kind", "easing", "keys"]);
  const { kind, easing } = spec;
  check(kind === "hinge" || kind === "slider" || kind === "rotor", id, "expected hinge, slider or rotor");
  check(easing === "linear" || easing === "smoothstep" || easing === "smootherstep", id, "unknown easing");
  check(
    Array.isArray(spec.keys) && spec.keys.length >= 2 && spec.keys.length <= 512,
    id,
    "expected 2..512 keys",
  );
  const keys = spec.keys.map((pair) => {
    check(Array.isArray(pair) && pair.length === 2, id, "expected [phase, value]");
    const v = finite(pair[1]);
    return { timeMs: finite(pair[0]) * ms, value: kind === "slider" ? v / 1000 : (v * Math.PI) / 180 };
  });
  const values = keys.map((k) => k.value);
  return { id, nodeId: id, axis, kind, easing, keys, min: Math.min(...values), max: Math.max(...values) };
}
