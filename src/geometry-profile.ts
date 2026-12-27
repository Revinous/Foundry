import { check } from "./scene.js";
import { reserve, type Budget } from "./geometry-core.js";
export type Point = readonly [number, number];
type Ring = readonly Point[];
export const turn = ([x, y]: Point, [a, b]: Point, [c, d]: Point) => (a - x) * (d - y) - (b - y) * (c - x);
export function overlaps(a: Point, b: Point, c: Point, d: Point) {
  for (const i of [0, 1] as const) {
    if (Math.min(a[i], b[i]) > Math.max(c[i], d[i]) || Math.max(a[i], b[i]) < Math.min(c[i], d[i]))
      return false;
  }
  return turn(a, b, c) * turn(a, b, d) <= 0 && turn(c, d, a) * turn(c, d, b) <= 0;
}

function spend(b: Budget, n: number) {
  reserve(n, b.samples);
  b.samples -= n;
}
export function simpleRing(p: Ring, b: Budget) {
  const n = p.length;
  spend(b, n * n);
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (!i && j === n - 1) continue;
      check(
        !overlaps(p[i]!, p[(i + 1) % n]!, p[j]!, p[(j + 1) % n]!),
        "extrude",
        "self-intersecting profile",
      );
    }
}

// Edges remain parallel while insetting. Reject a vertex crossing any
// nonincident edge, even if the channel reopens before the next bevel row.
export function checkInset(start: Ring, end: Ring, normals: Ring, b: Budget) {
  const n = start.length;
  spend(b, n * n);
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n,
      [nx, nz] = normals[i]!;
    const project = (p: Ring, k: number) => (p[k]![0] - p[i]![0]) * nz - (p[k]![1] - p[i]![1]) * nx;
    const depth = (p: Ring, k: number) => (p[k]![0] - p[i]![0]) * nx + (p[k]![1] - p[i]![1]) * nz;
    for (let j = 0; j < n; j++) {
      if (j === i || j === next) continue;
      const a = depth(start, j),
        c = depth(end, j);
      if ((a > 0 && c > 0) || (a < 0 && c < 0)) continue;
      const left = project(start, j),
        right = project(end, j);
      const l = project(start, next),
        r = project(end, next);
      if (a === c) {
        check((left < 0 && right < 0) || (left > l && right > r), "bevel", "channel collapsed");
        continue;
      }
      const t = a / (a - c),
        u = (1 - t) * left + t * right;
      check(u < 0 || u > (1 - t) * l + t * r, "bevel", "channel collapsed");
    }
  }
}

// Clip a simple polygon using only existing vertices. No triangle may
// contain another live vertex, including on its proposed diagonal.
export function ears(p: Ring, b: Budget) {
  const left = p.map((_, i) => i),
    out: number[] = [];
  let i = 0,
    skipped = 0;
  while (left.length >= 3) {
    const n = left.length;
    spend(b, n);
    const a = left[(i + n - 1) % n]!,
      c = left[i]!,
      d = left[(i + 1) % n]!;
    const x = p[a]!,
      y = p[c]!,
      z = p[d]!;
    if (
      turn(x, y, z) > 0 &&
      !left.some(
        (k) =>
          k !== a &&
          k !== c &&
          k !== d &&
          turn(x, y, p[k]!) >= 0 &&
          turn(y, z, p[k]!) >= 0 &&
          turn(z, x, p[k]!) >= 0,
      )
    ) {
      out.push(a, c, d);
      left.splice(i, 1);
      i %= left.length;
      skipped = 0;
    } else {
      check(++skipped < n, "extrude", "could not triangulate profile");
      i = (i + 1) % n;
    }
  }
  return out;
}
