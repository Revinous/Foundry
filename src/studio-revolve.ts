import { check } from "./scene.js";
import { count, reserve, vector } from "./geometry-core.js";
import type { Mesh, Vec3 } from "./types.js";
import { recalculateNormals } from "./geometry.js";

import { overlaps, turn, type Point } from "./geometry-profile.js";

// One closed meridian in radius/height. Each pole is one vertex, not a
// degenerate ring. A contour away from the axis keeps its central opening.
export function revolve(id: string, raw: unknown, segments: number, center: Vec3): Mesh {
  check(
    Array.isArray(raw) && raw.length >= 3 && raw.length <= 512,
    "revolve",
    "expected 3..512 profile points",
  );
  const profile: Point[] = raw.map((row, i) => {
    vector(row, 2);
    const [r, h] = row;
    check(r > 0 || (r === 0 && (i === 0 || i === raw.length - 1)), id, "invalid radius or interior pole");
    return [r, h];
  });
  const n = profile.length;
  check((profile[0]![0] === 0) === (profile[n - 1]![0] === 0), id, "expected both poles or neither");
  check(count(segments) >= 3, id, "too few segments");
  reserve(n * segments * 2, 250000);
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = profile[i]!,
      b = profile[(i + 1) % n]!,
      c = profile[(i + 2) % n]!;
    check(a[0] !== b[0] || a[1] !== b[1], id, "duplicate profile point");
    if (turn(a, b, c) === 0)
      check((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0, id, "profile doubles back");
    area += a[0] * b[1] - a[1] * b[0];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      check(!overlaps(a, b, profile[j]!, profile[(j + 1) % n]!), id, "self-intersecting profile");
    }
  }
  check(area > 0, id, "expected counterclockwise radius/height profile");
  const positions: number[] = [],
    indices: number[] = [];
  const rings = profile.map(([r, y]) => {
    const start = positions.length / 3;
    for (let j = 0; j < (r === 0 ? 1 : segments); j++) {
      const angle = (2 * Math.PI * j) / segments;
      positions.push(
        (center[0] + r * Math.cos(angle)) / 1000,
        (center[1] + y) / 1000,
        (center[2] + r * Math.sin(angle)) / 1000,
      );
    }
    return (j: number) => start + (r === 0 ? 0 : j % segments);
  });
  for (let i = 0; i < n; i++) {
    const a = rings[i]!,
      b = rings[(i + 1) % n]!;
    for (let j = 0; j < segments; j++) {
      if (b(j) !== b(j + 1)) indices.push(a(j), b(j), b(j + 1));
      if (a(j) !== a(j + 1)) indices.push(a(j), b(j + 1), a(j + 1));
    }
  }
  return recalculateNormals({ id, positions, indices });
}
