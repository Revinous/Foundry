import { check, record, validateScene } from "./scene.js";
import {
  add,
  sub,
  mul,
  unit,
  cross,
  dot,
  positive,
  finite,
  vector,
  reserve,
  type Budget,
} from "./geometry-core.js";
import type { Vec3, Mesh } from "./types.js";

export type Shrinkwrap = {
  kind: "shrinkwrap";
  target: Mesh;
  direction: Vec3;
  distance: number;
  offset?: number;
};

// Orthographic first hit. Bin the rays, not the faces: a large triangle
// cannot force copies of its data across the entire acceleration grid.
export function project(
  points: readonly Vec3[],
  indices: readonly number[],
  op: Shrinkwrap,
  b: Budget,
): Vec3[] {
  record(op, "shrinkwrap", ["kind", "target", "direction", "distance"], ["offset"]);
  vector(op.direction);
  const d = unit(op.direction),
    distance = positive(op.distance),
    offset = finite(op.offset ?? 0);
  const across = unit(cross(d, Math.abs(d[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0])),
    up = cross(d, across);
  const target = op.target;
  check(
    Array.isArray(target?.positions) && Array.isArray(target.indices),
    "shrinkwrap",
    "expected target mesh",
  );
  reserve(target.indices.length / 3, b.triangles);
  const charge = (n: number) => {
    reserve(n, b.samples);
    b.samples -= n;
  };
  charge(points.length + indices.length / 3 + target.positions.length / 3 + target.indices.length / 3);
  validateScene({ version: 1, units: "m", up: "Y", nodes: [], materials: [], clips: [], meshes: [target] });
  const uvw = (p: Vec3): Vec3 => [dot(p, across), dot(p, up), dot(p, d)];
  const rays = points.map(uvw);
  const side = Math.max(1, Math.ceil(Math.sqrt(points.length)));
  let left = Infinity,
    right = -Infinity,
    bottom = Infinity,
    top = -Infinity;
  for (const [x, y] of rays) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    bottom = Math.min(bottom, y);
    top = Math.max(top, y);
  }
  check(left < right && bottom < top, "shrinkwrap", "panel is edge-on");
  const grid = (a: number, low: number, high: number) =>
    Math.max(0, Math.min(side - 1, Math.floor((side * (a - low)) / (high - low))));
  const X = (a: number) => grid(a, left, right),
    Y = (a: number) => grid(a, bottom, top);
  const bins = new Map<number, number[]>();
  for (const [n, [x, y]] of rays.entries()) {
    const key = X(x) + side * Y(y),
      bin = bins.get(key);
    if (bin) bin.push(n);
    else bins.set(key, [n]);
  }
  const hit = new Float64Array(points.length).fill(Infinity);
  const verts: Vec3[] = [];
  for (let i = 0; i < target.positions.length; i += 3)
    verts.push(uvw([target.positions[i]!, target.positions[i + 1]!, target.positions[i + 2]!]));
  for (let i = 0; i < target.indices.length; i += 3) {
    const [x, y, z] = verts[target.indices[i]!]!,
      [bx, by, bz] = verts[target.indices[i + 1]!]!,
      [cx, cy, cz] = verts[target.indices[i + 2]!]!;
    const ux = bx - x,
      uy = by - y,
      vx = cx - x,
      vy = cy - y,
      den = ux * vy - uy * vx;
    if (Math.abs(den) <= Number.EPSILON * 16 * (Math.abs(ux * vy) + Math.abs(uy * vx))) continue;
    // Bound the query including shared seams where conversion to float32
    // can move either endpoint by a few ulps.
    const eps = 4 * 2 ** -23;
    const dx = eps * (Math.abs(ux) + Math.abs(vx)),
      dy = eps * (Math.abs(uy) + Math.abs(vy));
    const x0 = Math.min(x, bx, cx) - dx,
      x1 = Math.max(x, bx, cx) + dx;
    const y0 = Math.min(y, by, cy) - dy,
      y1 = Math.max(y, by, cy) + dy;
    if (x0 > right || x1 < left || y0 > top || y1 < bottom) continue;
    const i0 = X(x0),
      i1 = X(x1),
      j0 = Y(y0),
      j1 = Y(y1);
    charge((i1 - i0 + 1) * (j1 - j0 + 1));
    for (let j = j0; j <= j1; j++)
      for (let k = i0; k <= i1; k++) {
        const bin = bins.get(k + side * j);
        if (!bin) continue;
        charge(bin.length);
        for (const n of bin) {
          const [rx, ry, rz] = rays[n]!;
          const a = ((rx - x) * vy - (ry - y) * vx) / den,
            c = ((ry - y) * ux - (rx - x) * uy) / den;
          if (a < -eps || c < -eps || a + c > 1 + eps) continue;
          const t = z + a * (bz - z) + c * (cz - z) - rz;
          if (t >= 0 && t <= distance && t < hit[n]!) hit[n] = t;
        }
      }
  }
  const result = points.map((p, n) => {
    check(Number.isFinite(hit[n]), "shrinkwrap", "panel misses the target or exceeds distance");
    const q = add(p, mul(d, hit[n]! - offset));
    return [Math.fround(q[0]), Math.fround(q[1]), Math.fround(q[2])] as Vec3;
  });
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]!,
      v = indices[i + 1]!,
      c = indices[i + 2]!;
    const facing = (p: readonly Vec3[]) => dot(d, cross(sub(p[v]!, p[a]!), sub(p[c]!, p[a]!)));
    check(facing(points) * facing(result) > 0, "shrinkwrap", "edge-on or folded panel face");
  }
  return result;
}
