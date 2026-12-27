import { add, cross, dot, mul, sub, unit } from "./geometry-core.js";
import { check } from "./scene.js";
import type { Quat, Vec3 } from "./types.js";

type Matrix = readonly number[];

export function xyz(values: Matrix, i = 0): Vec3 {
  return [values[i]!, values[i + 1]!, values[i + 2]!];
}

export function direction(m: Matrix, [x, y, z]: Vec3) {
  return add(add(mul(xyz(m), x), mul(xyz(m, 4), y)), mul(xyz(m, 8), z));
}

export function point(m: Matrix, p: Vec3) {
  return add(xyz(m, 12), direction(m, p));
}

export function inverse(m: Matrix) {
  const x = xyz(m),
    y = xyz(m, 4),
    z = xyz(m, 8),
    o = xyz(m, 12);
  const det = dot(x, cross(y, z));
  check(Number.isFinite(det) && det !== 0, "rig", "singular bind matrix");
  const a = mul(cross(y, z), 1 / det),
    b = mul(cross(z, x), 1 / det),
    c = mul(cross(x, y), 1 / det);
  return [
    a[0],
    b[0],
    c[0],
    0,
    a[1],
    b[1],
    c[1],
    0,
    a[2],
    b[2],
    c[2],
    0,
    -dot(a, o),
    -dot(b, o),
    -dot(c, o),
    1,
  ];
}

export function perpendicular(v: Vec3): Vec3 {
  return unit(cross(v, Math.abs(v[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]));
}

// Swing the current local rotation onto the desired direction, retaining its twist.
export function swing(rotation: Quat, from: Vec3, to: Vec3): Quat {
  const a = unit(from),
    b = unit(to);
  const axis = cross(a, b);
  const w = 1 + dot(a, b);
  const length = Math.hypot(...axis, w);
  const v = xyz(rotation);
  const d = length < 1e-10 ? perpendicular(a) : mul(axis, 1 / length);
  const s = length < 1e-10 ? 0 : w / length;
  const xyzOut = add(add(mul(v, s), mul(d, rotation[3])), cross(d, v));
  const scalar = s * rotation[3] - dot(d, v);
  const norm = Math.hypot(...xyzOut, scalar);
  return [...mul(xyzOut, 1 / norm), scalar / norm];
}

// Two-sided ray/triangle contact strictly before the target, in segment units.
export function between(eye: Vec3, target: Vec3, a: Vec3, b: Vec3, c: Vec3) {
  const edge = sub(b, a),
    other = sub(c, a),
    ray = sub(target, eye);
  const p = cross(ray, other),
    det = dot(edge, p);
  if (Math.abs(det) <= 1e-12 * Math.hypot(...edge) * Math.hypot(...other) * Math.hypot(...ray)) return false;
  const rel = sub(eye, a),
    q = cross(rel, edge);
  const u = dot(rel, p) / det,
    v = dot(ray, q) / det;
  const t = dot(other, q) / det;
  return u >= 0 && v >= 0 && u + v <= 1 && t > 0 && t < 1 - 1e-9;
}
