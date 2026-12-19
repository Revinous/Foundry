import { check } from "./scene.js";
import type { Vec3 } from "./types.js";

export type Surface = { points: Vec3[]; indices: number[]; uv?: number[]; authored?: (Vec3 | undefined)[] };
export type Budget = { triangles: number; samples: number };
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export function unit(v: Vec3): Vec3 {
  const len = Math.hypot(...v);
  check(Number.isFinite(len) && len > 0, "geometry", "zero or invalid direction");
  return mul(v, 1 / len);
}
export function finite(x: number) {
  check(Number.isFinite(x), "geometry", "expected finite number");
  return x;
}
export function positive(x: number) {
  check(finite(x) > 0, "geometry", "expected positive length");
  return x;
}
export function count(x: number) {
  check(Number.isSafeInteger(x) && x > 0, "geometry", "expected positive integer");
  return x;
}
export function vector(a: readonly number[], n = 3) {
  check(Array.isArray(a) && a.length === n, "geometry", "invalid vector");
  for (const x of a) finite(x);
}
export function reserve(actual: number, limit: number) {
  check(Number.isSafeInteger(actual) && actual <= limit, "geometry", "resource budget exceeded");
}
export const edge = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);
