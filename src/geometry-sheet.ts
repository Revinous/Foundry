// Bicubic control nets and wall thickness share the same indexed surface path.
// Distances here are in metres. Studio converts its recipe at the boundary.
import { check, record } from "./scene.js";
import {
  add,
  count,
  cross,
  dot,
  edge,
  finite,
  mul,
  positive,
  reserve,
  sub,
  unit,
  vector,
  type Budget,
  type Surface,
} from "./geometry-core.js";
import type { Vec3 } from "./types.js";

export type Solidify = { kind: "solidify"; thickness: number; offset?: number };
export type Patch = {
  kind: "patch";
  rows: readonly (readonly Vec3[])[];
  segments: readonly [number, number];
  thickness: number;
};

function cubic(t: number) {
  const r = 1 - t;
  return [r * r * r, 3 * t * r * r, 3 * t * t * r, t * t * t];
}

export function patch(shape: Patch, limits: Budget): Surface {
  record(shape, "patch", ["kind", "rows", "segments", "thickness"]);
  const { rows, segments } = shape;
  check(Array.isArray(rows) && rows.length === 4, "patch", "expected four control rows");
  for (const row of rows) {
    check(Array.isArray(row) && row.length === 4, "patch", "expected four points per row");
    for (const point of row) vector(point);
  }
  vector(segments, 2);
  const nx = count(segments[0]),
    ny = count(segments[1]);
  check(nx >= 3 && ny >= 3, "patch", "at least three intervals per axis");
  reserve(4 * (nx * ny + nx + ny), limits.triangles);
  const cost = 16 * (nx + 1) * (ny + 1);
  reserve(cost, limits.samples);
  limits.samples -= cost;
  const points: Vec3[] = [],
    indices: number[] = [];
  for (let j = 0; j <= ny; j++) {
    const y = cubic(j / ny);
    for (let i = 0; i <= nx; i++) {
      const x = cubic(i / nx);
      let p: Vec3 = [0, 0, 0];
      for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) p = add(p, mul(rows[v]![u]!, x[u]! * y[v]!));
      const k = points.length;
      points.push(p);
      if (i && j) indices.push(k - nx - 2, k - nx - 1, k, k - nx - 2, k, k - 1);
    }
  }
  return solidify({ points, indices }, { kind: "solidify", thickness: shape.thickness }, limits);
}

// One connected fan per vertex, including along the rim. Edge counts alone
// cannot distinguish a sheet from two sheets meeting at a single vertex.
function fan(links: Map<number, number>) {
  const starts = new Set(links.keys());
  for (const b of links.values()) starts.delete(b);
  check(starts.size <= 1, "solidify", "disconnected fan");
  const start: number = (starts.size ? starts : links).keys().next().value!;
  let next: number | undefined = start;
  let n = 0;
  do {
    next = links.get(next);
    n++;
  } while (next !== undefined && links.has(next) && next !== start && n <= links.size);
  check(n === links.size, "solidify", "disconnected fan");
}

export function solidify(s: Surface, op: Solidify, limits: Budget): Surface {
  record(op, "solidify", ["kind", "thickness"], ["offset"]);
  const width = positive(op.thickness),
    shift = finite(op.offset === undefined ? 0 : op.offset);
  check(Math.abs(shift) <= 1, "solidify", "offset must lie in [-1,1]");
  const { points, indices } = s,
    n = points.length;
  reserve((2 * indices.length) / 3, limits.triangles);
  const work = n + indices.length;
  reserve(work, limits.samples);
  limits.samples -= work;
  // A face-split mesh looks like many unconnected panels. Bridging every
  // split writes hidden internal walls, including along UV seams.
  const positions = new Set<string>();
  for (const p of points) {
    const key = p.map(Math.fround).join(",");
    check(!positions.has(key), "solidify", "weld coincident vertices before adding thickness");
    positions.add(key);
  }
  const normals = points.map((): Vec3 => [0, 0, 0]);
  const links = points.map(() => new Map<number, number>());
  const rim = new Map<string, [number, number]>();
  const face = (p: Vec3[], a: number, b: number, c: number) => cross(sub(p[b]!, p[a]!), sub(p[c]!, p[a]!));
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]!,
      b = indices[i + 1]!,
      c = indices[i + 2]!;
    const v = unit(face(points, a, b, c));
    for (const [p, q, r] of [
      [a, b, c],
      [b, c, a],
      [c, a, b],
    ] as const) {
      const ring = links[p]!;
      check(!ring.has(q), "solidify", "inconsistent winding or non-manifold edge");
      ring.set(q, r);
      normals[p] = add(normals[p]!, v);
      const k = edge(p, q);
      if (!rim.delete(k)) rim.set(k, [p, q]);
    }
  }
  check(rim.size > 0, "solidify", "use an open indexed sheet");
  reserve((2 * indices.length) / 3 + 2 * rim.size, limits.triangles);
  const dirs = normals.map((v, i) => {
    fan(links[i]!);
    return unit(v);
  });
  // Walk the connected components from all boundaries. Do not silently add an
  // inverted inner duplicate to an unrelated, already closed part.
  const open = new Set<number>();
  for (const [a, b] of rim.values()) {
    open.add(a);
    open.add(b);
  }
  for (const i of open) for (const j of links[i]!.keys()) open.add(j);
  check(open.size === n, "solidify", "closed or isolated component");
  const layer = (f: number) =>
    points.map((p, i): Vec3 => {
      const q = add(p, mul(dirs[i]!, (width * (shift + f)) / 2));
      return [Math.fround(q[0]), Math.fround(q[1]), Math.fround(q[2])];
    });
  const front = layer(1),
    back = layer(-1),
    out = indices.slice();
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]!,
      b = indices[i + 1]!,
      c = indices[i + 2]!;
    const normal = face(points, a, b, c);
    check(
      dot(normal, face(front, a, b, c)) > 0 &&
        dot(normal, face(back, a, b, c)) > 0 &&
        [a, b, c].every((k) => dot(normal, sub(front[k]!, back[k]!)) > 0),
      "solidify",
      "thickness collapsed or face folded",
    );
    out.push(n + a, n + c, n + b);
  }
  const all = front.concat(back);
  for (const [a, b] of rim.values()) {
    check(dot(face(all, b, a, n + a), face(all, b, n + a, n + b)) > 0, "solidify", "folded rim");
    out.push(b, a, n + a, b, n + a, n + b);
  }
  return { points: all, indices: out, ...(s.uv ? { uv: s.uv.concat(s.uv) } : {}) };
}
