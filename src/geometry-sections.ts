import { check, record } from "./scene.js";
import type { Vec3 } from "./types.js";
import { add, sub, mul, cross, dot, unit, finite, positive, count, vector, reserve } from "./geometry-core.js";
import type { Surface, Budget } from "./geometry-core.js";

type Point = readonly [number, number];
export type Profile = readonly Point[];
export type Bezier = readonly [Vec3, Vec3, Vec3, Vec3];
export type SectionShape =
  | { kind: "sweep"; profile: Profile; curve: Bezier; segments: number; reference: Vec3; endScale?: number }
  | { kind: "loft"; sections: readonly { y: number; profile: Profile }[] }
  | { kind: "extrude"; profile: Profile; height: number; bevel?: { radius: number; segments: number } };

export function bezierPoint(curve: Bezier, t: number): Vec3 {
  check(Array.isArray(curve) && curve.length === 4, "curve", "expected four control points");
  for (const p of curve) vector(p);
  check(finite(t) >= 0 && t <= 1, "curve", "parameter outside [0,1]");
  const s = 1 - t,
    [a, b, c, d] = curve;
  return add(add(mul(a, s * s * s), mul(b, 3 * s * s * t)), add(mul(c, 3 * s * t * t), mul(d, t * t * t)));
}

// A positive turn at every corner plus a single revolution excludes star polygons.
function profile(p: Profile) {
  check(Array.isArray(p) && p.length >= 3, "profile", "expected a convex ring");
  for (const v of p) vector(v, 2);
  let sum = 0;
  const normals = p.map(([x, z], i): Point => {
    const [u, v] = p[(i + 1) % p.length]!;
    const length = positive(Math.hypot(u - x, v - z));
    return [(z - v) / length, (u - x) / length];
  });
  for (const [i, [x, z]] of normals.entries()) {
    const [a, b] = normals[(i + 1) % p.length]!;
    const angle = Math.atan2(x * b - z * a, x * a + z * b);
    check(angle > 0 && angle < Math.PI, "profile", "expected counterclockwise convex ring");
    sum += angle;
  }
  check(Math.abs(sum - 2 * Math.PI) < 1e-7, "profile", "self-intersecting ring");
  return normals;
}

function extrusion(s: Extract<SectionShape, { kind: "extrude" }>, budget: Budget) {
  record(s, "extrude", ["kind", "profile", "height"], ["bevel"]);
  const p = s.profile,
    height = positive(s.height);
  const normals = profile(p);
  if (s.bevel === undefined)
    return [
      { y: 0, profile: p },
      { y: height, profile: p },
    ];
  record(s.bevel, "bevel", ["radius", "segments"]);
  const r = positive(s.bevel.radius),
    steps = count(s.bevel.segments);
  // A fully rounded edge has a single equator. Even nominally equal
  // dimensions can differ by a few ulps after subtracting two endpoints.
  const half = height / 2;
  check(r <= half * (1 + 8 * Number.EPSILON), "bevel", "rims overlap");
  const shared = Math.fround(r) === Math.fround(height - r);
  reserve((steps + 1) * 4 * p.length, budget.triangles);
  const lower = Array.from({ length: steps + 1 }, (_, k) => {
    const t = ((Math.PI / 2) * k) / steps;
    const inset = r * (1 - Math.sin(t));
    const ring = p.map(([x, z], i): Point => {
      const [a, b] = normals[(i + p.length - 1) % p.length]!,
        [c, d] = normals[i]!;
      const scale = inset / positive(1 + a * c + b * d);
      return [x + scale * (a + c), z + scale * (b + d)];
    });
    for (const [i, [x, z]] of ring.entries()) {
      const [a, b] = normals[i]!,
        [u, v] = ring[(i + 1) % ring.length]!;
      check((u - x) * b - (v - z) * a > 0, "bevel", "edge collapsed");
    }
    return { y: shared && k === steps ? half : r * (1 - Math.cos(t)), profile: ring };
  });
  return lower.concat(
    lower
      .slice(0, shared ? -1 : undefined)
      .reverse()
      .map((row) => ({ ...row, y: height - row.y })),
  );
}

function sweep(s: Extract<SectionShape, { kind: "sweep" }>, budget: Budget) {
  record(s, "sweep", ["kind", "profile", "curve", "segments", "reference"], ["endScale"]);
  profile(s.profile);
  vector(s.reference);
  const steps = count(s.segments);
  reserve(2 * (steps + 1) * s.profile.length, budget.triangles);
  const end = positive(s.endScale === undefined ? 1 : s.endScale);
  let u = unit(s.reference),
    prior: Vec3 | undefined;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps,
      pos = bezierPoint(s.curve, t);
    const [a, b, c, d] = s.curve;
    const tangent = unit(
      add(add(mul(sub(b, a), (1 - t) ** 2), mul(sub(c, b), 2 * t * (1 - t))), mul(sub(d, c), t * t)),
    );
    if (prior) {
      // Rotate the frame along the shortest arc between adjacent tangents.
      const v = cross(prior, tangent),
        denom = 1 + dot(prior, tangent);
      check(denom > 1e-10, "sweep", "tangent reverses direction");
      u = add(u, add(cross(v, u), mul(cross(v, cross(v, u)), 1 / denom)));
    }
    const v = unit(cross(u, tangent));
    u = unit(cross(tangent, v));
    prior = tangent;
    return s.profile.map(([x, z]) => add(pos, mul(add(mul(u, x), mul(v, z)), 1 - t + t * end)));
  });
}

export function sections(shape: SectionShape, budget: Budget): Surface {
  let rings: Vec3[][];
  if (shape.kind === "sweep") rings = sweep(shape, budget);
  else {
    if (shape.kind === "loft") record(shape, "loft", ["kind", "sections"]);
    else check(shape.kind === "extrude", "shape", "unsupported solid");
    const rows = shape.kind === "extrude" ? extrusion(shape, budget) : shape.sections;
    check(Array.isArray(rows) && rows.length >= 2, "loft", "at least two sections required");
    rings = rows.map((row: { y: number; profile: Profile }, i) => {
      record(row, "section", ["y", "profile"]);
      check(finite(row.y) > (i ? rows[i - 1]!.y : -Infinity), "loft", "sections must rise");
      profile(row.profile);
      check(row.profile.length === rows[0]!.profile.length, "loft", "point count mismatch");
      reserve(2 * rows.length * row.profile.length, budget.triangles);
      return row.profile.map(([x, z]): Vec3 => [x, row.y, z]);
    });
  }
  const n = rings[0]!.length,
    last = (rings.length - 1) * n;
  const points = rings.flat(),
    indices: number[] = [];
  for (let off = 0; off < last; off += n) {
    for (let i = 0; i < n; i++) {
      const a = off + i,
        b = off + ((i + 1) % n);
      indices.push(a, a + n, b + n, a, b + n, b);
    }
  }
  for (let i = 1; i < n - 1; i++) indices.push(0, i, i + 1, last, last + i + 1, last + i);
  return { points, indices };
}
