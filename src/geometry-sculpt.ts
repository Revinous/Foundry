import type { Mesh, Vec3 } from "./types.js";
import { check, record, validateScene } from "./scene.js";
import {
  add,
  sub,
  mul,
  dot,
  cross,
  unit,
  positive,
  vector,
  edge,
  reserve,
  type Surface,
  type Budget,
} from "./geometry-core.js";

type Region = { centers: readonly Vec3[]; radius: number; mirrorX?: boolean };
type Mask = { centers: readonly Vec3[]; radius: number; feather?: number; invert?: boolean };
export type Sculpt = Region &
  (
    | { kind: "refine" }
    | ({ kind: "sculpt"; strength: number; mask?: Mask } & (
        { brush: "inflate" | "carve" | "smooth" | "pinch" } | { brush: "detail"; spacing: number; seed: number }
      ))
  );

// Evaluate protection at rest-space positions each time the modifier is replayed.
// Studio uses mm, whereas direct modifiers and all distances below use metres.
export function readMask(value: unknown, scale: number): Mask {
  record(value, "mask", ["centers", "radius"], ["feather", "invert"]);
  const { centers, radius, feather = 0, invert = false } = value as Mask;
  check(Array.isArray(centers) && centers.length > 0, "mask.centers", "expected protected positions");
  check(Number.isFinite(feather) && feather >= 0, "mask.feather", "expected a nonnegative distance");
  check(typeof invert === "boolean", "mask.invert", "expected boolean");
  positive(radius);
  const positions: Vec3[] = [];
  for (const p of centers) {
    vector(p);
    positions.push(mul(p, scale));
  }
  return { centers: positions, radius: positive(radius * scale), feather: feather * scale, invert };
}

function influence(p: Vec3, { centers, radius, feather = 0, invert }: Mask) {
  let distance = Infinity;
  for (const center of centers) distance = Math.min(distance, Math.hypot(...sub(p, center)));
  const t = distance <= radius ? 0 : feather ? Math.min(1, (distance - radius) / feather) : 1;
  const weight = t * t * (3 - 2 * t);
  return invert ? 1 - weight : weight;
}

// Share displacement across exact positional seams without welding attribute indices.
function groups(points: readonly Vec3[]) {
  const lookup = new Map<string, number>();
  const ids = points.map((point, i) => {
    const k = point.join(",");
    if (!lookup.has(k)) lookup.set(k, i);
    return lookup.get(k)!;
  });
  return ids;
}
function normal(points: Vec3[], a: number, b: number, c: number) {
  return cross(sub(points[b]!, points[a]!), sub(points[c]!, points[a]!));
}
export function inspectTopology(mesh: Mesh) {
  validateScene({ version: 1, units: "m", up: "Y", nodes: [], materials: [], clips: [], meshes: [mesh] });
  const points: Vec3[] = [];
  for (let i = 0; i < mesh.positions.length; i += 3)
    points.push([mesh.positions[i]!, mesh.positions[i + 1]!, mesh.positions[i + 2]!]);
  const ids = groups(points);
  const edges = new Map<string, { uses: number; balance: number }>();
  let degenerateFaces = 0,
    boundaryEdges = 0,
    nonManifoldEdges = 0,
    inconsistentEdges = 0;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = ids[mesh.indices[i]!]!,
      b = ids[mesh.indices[i + 1]!]!,
      c = ids[mesh.indices[i + 2]!]!;
    if (!Math.hypot(...normal(points, a, b, c))) degenerateFaces++;
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const k = edge(u, v),
        e = edges.get(k) ?? { uses: 0, balance: 0 };
      e.uses++;
      e.balance += u < v ? 1 : -1;
      edges.set(k, e);
    }
  }
  for (const e of edges.values()) {
    if (e.uses === 1) boundaryEdges++;
    else if (e.uses > 2) nonManifoldEdges++;
    else if (e.balance) inconsistentEdges++;
  }
  return {
    vertices: ids.length,
    positions: new Set(ids).size,
    triangles: mesh.indices.length / 3,
    boundaryEdges,
    nonManifoldEdges,
    inconsistentEdges,
    degenerateFaces,
  };
}

// Sample a continuous lattice field in object space. Vertex order and seams do not affect the pattern.
function noise(point: Vec3, spacing: number, seed: number) {
  const p = mul(point, 1 / spacing),
    cell = p.map(Math.floor);
  const blend = p.map((x, i) => {
    const t = x - cell[i]!;
    return t * t * (3 - 2 * t);
  });
  let value = 0;
  for (let mask = 0; mask < 8; mask++) {
    let weight = 1,
      h = seed;
    for (let i = 0; i < 3; i++) {
      const corner = (mask >> i) & 1;
      weight *= corner ? blend[i]! : 1 - blend[i]!;
      h = Math.imul(h ^ (cell[i]! + corner), 0x45d9f3b);
      h ^= h >>> 16;
    }
    h = Math.imul(h, 0x27d4eb2d);
    value += weight * (h / 2147483648);
  }
  return value;
}

// A sampled surface can have very short edges next to long ones. Interpolate
// area normals at brush scale so neighboring vertices move in coherent directions.
function directionField(points: Vec3[], normals: Map<number, Vec3>, pitch: number) {
  const grid = new Map<string, Vec3>();
  function visit(p: Vec3, action: (key: string, w: number) => void) {
    const [x, y, z] = mul(p, 1 / pitch);
    const a = Math.floor(x),
      b = Math.floor(y),
      c = Math.floor(z);
    check(
      [a, b, c].every((v) => Number.isSafeInteger(v) && v < Number.MAX_SAFE_INTEGER),
      "brush",
      "radius too small for coordinates",
    );
    for (let i = a; i <= a + 1; i++)
      for (let j = b; j <= b + 1; j++)
        for (let k = c; k <= c + 1; k++) {
          action(i + "," + j + "," + k, (1 - Math.abs(x - i)) * (1 - Math.abs(y - j)) * (1 - Math.abs(z - k)));
        }
  }
  for (const [i, n] of normals)
    visit(points[i]!, (key, w) => grid.set(key, add(grid.get(key) ?? [0, 0, 0], mul(n, w))));
  return (p: Vec3, n: Vec3) => {
    let sum: Vec3 = [0, 0, 0];
    visit(p, (key, w) => {
      sum = add(sum, mul(grid.get(key)!, w));
    });
    return unit(dot(n, sum) > 0 ? sum : n);
  };
}

function refine(s: Surface, ids: number[], radius: number, centers: readonly Vec3[], limits: Budget) {
  const { points, indices, uv } = s;
  const marked = new Set<string>();
  const key = (i: number, j: number) => edge(ids[i]!, ids[j]!);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]!,
      b = indices[i + 1]!,
      c = indices[i + 2]!;
    const p = points[a]!,
      q = points[b]!,
      r = points[c]!;
    // Project the brush centre to the triangle, including coarse faces with no vertex in range.
    const u = sub(q, p),
      v = sub(r, p),
      n = normal(points, a, b, c);
    const inside = centers.some((center) => {
      const hit = (point: Vec3) => Math.hypot(...sub(center, point)) <= radius;
      const w = sub(center, p),
        d = dot(n, n);
      const x = dot(cross(w, v), n) / d,
        y = dot(cross(u, w), n) / d;
      if (x >= 0 && y >= 0 && x + y <= 1) return hit(sub(center, mul(n, dot(w, n) / d)));
      return [
        [p, q],
        [q, r],
        [r, p],
      ].some(([a, b]) => {
        const delta = sub(b!, a!);
        return hit(
          add(a!, mul(delta, Math.max(0, Math.min(1, dot(sub(center, a!), delta) / dot(delta, delta))))),
        );
      });
    });
    if (inside)
      for (const [x, y] of [
        [a, b],
        [b, c],
        [c, a],
      ] as const)
        marked.add(key(x, y));
  }
  check(marked.size, "refine", "brush missed the surface");
  splitEdges(s,marked,key,limits);
}

export function splitEdges(s:Surface,marked:Set<string>,key:(i:number,j:number)=>string,limits:Budget){
  const {points,indices,uv}=s;
  // Mark by position for conformity, split by index to retain both sides of UV seams.
  const midpoints = new Map<string, number>(),
    out: number[] = [];
  function split(a: number, b: number) {
    if (!marked.has(key(a, b))) return -1;
    const id = edge(a, b);
    if (!midpoints.has(id)) {
      midpoints.set(id, points.length);
      points.push(mul(add(points[a]!, points[b]!), 0.5));
      if (s.authored) {
        const p = s.authored[a],
          q = s.authored[b];
        const n = p && q && add(p, q);
        s.authored.push(n && Math.hypot(...n) > 1e-8 ? unit(n) : undefined);
      }
      if (uv) for (let i = 0; i < 2; i++) uv.push((uv[2 * a + i]! + uv[2 * b + i]!) / 2);
    }
    return midpoints.get(id)!;
  }
  for (let i = 0; i < indices.length; i += 3) {
    let a = indices[i]!,
      b = indices[i + 1]!,
      c = indices[i + 2]!;
    let x = split(a, b),
      y = split(b, c),
      z = split(c, a);
    const k = Number(x >= 0) + Number(y >= 0) + Number(z >= 0);
    reserve(out.length / 3 + 1 + k, limits.triangles);
    if (k === 0) out.push(a, b, c);
    else if (k === 3) out.push(a, x, z, x, b, y, z, y, c, x, y, z);
    else {
      while (x < 0 || z >= 0) {
        [a, b, c] = [b, c, a];
        [x, y, z] = [y, z, x];
      }
      if (k === 1) out.push(a, x, c, x, b, c);
      else out.push(a, x, c, x, y, c, x, b, y);
    }
  }
  s.indices = out;
}

export function sculpt(s: Surface, op: Sculpt, limits: Budget) {
  const detail = op.kind === "sculpt" && op.brush === "detail";
  record(
    op,
    "brush",
    [
      "kind",
      "centers",
      "radius",
      ...(op.kind === "sculpt" ? ["strength", "brush"] : []),
      ...(detail ? ["spacing", "seed"] : []),
    ],
    op.kind === "sculpt" ? ["mirrorX", "mask"] : ["mirrorX"],
  );
  check(op.mirrorX === undefined || typeof op.mirrorX === "boolean", "mirrorX", "expected boolean");
  check(Array.isArray(op.centers) && op.centers.length, "centers", "expected brush positions");
  const radius = positive(op.radius);
  const { points, indices } = s;
  const ids = groups(points);
  const centers: Vec3[] = [];
  for (const p of op.centers) {
    vector(p);
    centers.push(p);
    if (op.mirrorX && p[0] !== 0) centers.push([-p[0], p[1], p[2]]);
  }
  const cost = (op.kind === "refine" ? indices.length : points.length) * centers.length;
  reserve(cost, limits.samples);
  limits.samples -= cost;
  if (op.kind === "refine") {
    refine(s, ids, radius, centers, limits);
    return;
  }
  let mask: Mask | undefined;
  if (op.mask !== undefined) {
    // Account for every center before copying or sampling a potentially dense mask.
    const cost = points.length * (Array.isArray(op.mask?.centers) ? op.mask.centers.length : 0);
    reserve(cost, limits.samples);
    limits.samples -= cost;
    mask = readMask(op.mask, 1);
  }
  check(["inflate", "carve", "smooth", "pinch", "detail"].includes(op.brush), "brush", "unknown tool");
  check(positive(op.strength) <= 1, "strength", "expected (0,1]");
  if (detail) {
    positive(op.spacing);
    check(Number.isSafeInteger(op.seed), "seed", "expected integer");
  }
  const normals = new Map<number, Vec3>(),
    neighbors = new Map<number, Set<number>>();
  for (let i = 0; i < indices.length; i += 3) {
    const a = ids[indices[i]!]!,
      b = ids[indices[i + 1]!]!,
      c = ids[indices[i + 2]!]!;
    const n = normal(points, a, b, c);
    for (const [j, k, l] of [
      [a, b, c],
      [b, c, a],
      [c, a, b],
    ] as const) {
      normals.set(j, add(normals.get(j) ?? [0, 0, 0], n));
      if (op.brush === "smooth") {
        const ring = neighbors.get(j) ?? new Set<number>();
        ring.add(k);
        ring.add(l);
        neighbors.set(j, ring);
      }
    }
  }
  const affected = new Map<number, { center: Vec3; near: number }>();
  // Two points contributing to the same lattice corner are at most sqrt(3) cells apart.
  for (const i of normals.keys()) {
    const p = points[i]!;
    let near = radius * 1.7,
      center: Vec3 | undefined;
    for (const c of centers) {
      const d = Math.hypot(...sub(p, c));
      if (d < near) {
        near = d;
        center = c;
      }
    }
    if (!center) normals.delete(i);
    else if (near < radius) affected.set(i, { center, near });
  }
  const direction =
    op.brush === "pinch" || op.brush === "smooth" ? undefined : directionField(points, normals, radius * 0.4);
  const edits = new Map<number, Vec3>();
  for (const [i, { center, near }] of affected) {
    const p = points[i]!,
      n = normals.get(i)!;
    const t = 1 - near / radius,
      weight = op.strength * t * t * (3 - 2 * t) * (mask ? influence(p, mask) : 1);
    if (weight === 0) continue;
    let offset: Vec3;
    if (op.brush === "smooth") {
      const ring = neighbors.get(i)!;
      let mean: Vec3 = [0, 0, 0];
      for (const j of ring) mean = add(mean, points[j]!);
      offset = sub(mul(mean, 1 / ring.size), p);
    } else if (op.brush === "pinch") offset = sub(center, p);
    else {
      const amount = detail
        ? noise(op.mirrorX ? [Math.abs(p[0]), p[1], p[2]] : p, op.spacing, op.seed)
        : op.brush === "inflate"
          ? 1
          : -1;
      offset = mul(direction!(p, n), amount * radius * 0.25);
    }
    if (op.mirrorX && p[0] === 0) offset = [0, offset[1], offset[2]];
    const result = add(p, mul(offset, weight));
    const next: Vec3 = [Math.fround(result[0]), Math.fround(result[1]), Math.fround(result[2])];
    if (next.some((v, k) => v !== Math.fround(p[k]!))) edits.set(i, next);
  }
  check(edits.size, "sculpt", "no vertices moved; enlarge the brush or refine first");
  const next = ids.map((id, i) => edits.get(id) ?? points[i]!);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]!,
      b = indices[i + 1]!,
      c = indices[i + 2]!;
    if (!edits.has(ids[a]!) && !edits.has(ids[b]!) && !edits.has(ids[c]!)) continue;
    if (s.authored) s.authored[a] = s.authored[b] = s.authored[c] = undefined;
    check(dot(normal(points, a, b, c), normal(next, a, b, c)) > 0, "sculpt", "face folded; reduce strength");
  }
  s.points = next;
}
