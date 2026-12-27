import { surfaceNet } from "./surface-net.js";
import {meshField} from "./mesh-field.js";
import type { Mesh, Vec3 } from "./types.js";
import type { Budget, Surface } from "./geometry-core.js";
import { add, sub, mul, cross, dot, positive, count, vector, reserve } from "./geometry-core.js";
import { check, record } from "./scene.js";

export type Primitive = { center: Vec3 } & (
  | {kind:"mesh";mesh:Mesh}
  | { kind: "ellipsoid"; radii: Vec3 }
  | { kind: "capsule"; halfAxis: Vec3; radius: number }
  | { kind: "sphere"; radius: number }
  | { kind: "box"; size: Vec3 }
  | { kind: "cylinder"; height: number; radius: number }
);
export type BooleanShape = {
  kind: "boolean";
  seed: Primitive;
  steps: readonly (
    | { op: "union" | "subtract" | "intersect"; solid: Primitive }
    | { op: "blend" | "roundCut" | "roundIntersect"; solid: Primitive; width: number }
  )[];
  resolution: number;
  extraction?: "net" | "tetra";
};

function primitive(s: Primitive) {
  vector(s.center);
  const [x, y, z] = s.center;
  if(s.kind==="mesh"){
    record(s,"mesh",["kind","mesh","center"]);
    const field=meshField(s.mesh);
    return {half:field.half,distance:(a:number,b:number,c:number)=>field.distance(a-x,b-y,c-z)};
  }
  if (s.kind === "ellipsoid") {
    record(s, "ellipsoid", ["kind", "center", "radii"]);
    vector(s.radii);
    for (const r of s.radii) positive(r);
    const [u, v, w] = s.radii;
    // Scale the implicit field into local length units. This is not an exact distance.
    return {
      half: s.radii,
      distance: (a: number, b: number, c: number) =>
        (Math.hypot((a - x) / u, (b - y) / v, (c - z) / w) - 1) * Math.min(u, v, w),
    };
  }
  if (s.kind === "capsule") {
    record(s, "capsule", ["kind", "center", "halfAxis", "radius"]);
    vector(s.halfAxis);
    const r = positive(s.radius),
      [u, v, w] = s.halfAxis;
    const d = positive(u * u + v * v + w * w);
    return {
      half: [Math.abs(u) + r, Math.abs(v) + r, Math.abs(w) + r] as Vec3,
      distance: (a: number, b: number, c: number) => {
        const t = Math.max(-1, Math.min(1, ((a - x) * u + (b - y) * v + (c - z) * w) / d));
        return Math.hypot(a - x - u * t, b - y - v * t, c - z - w * t) - r;
      },
    };
  }
  if (s.kind === "sphere") {
    record(s, "sphere", ["kind", "center", "radius"]);
    const r = positive(s.radius);
    return {
      half: [r, r, r] as Vec3,
      distance: (a: number, b: number, c: number) => Math.hypot(a - x, b - y, c - z) - r,
    };
  }
  if (s.kind === "box") {
    record(s, "box", ["kind", "center", "size"]);
    vector(s.size);
    const half = mul(s.size, 0.5);
    for (const v of half) positive(v);
    return {
      half,
      distance: (a: number, b: number, c: number) =>
        Math.max(Math.abs(a - x) - half[0], Math.abs(b - y) - half[1], Math.abs(c - z) - half[2]),
    };
  }
  check(s.kind === "cylinder", "boolean", "unknown primitive");
  record(s, "cylinder", ["kind", "center", "radius", "height"]);
  const r = positive(s.radius),
    h = positive(s.height) / 2;
  return {
    half: [r, h, r] as Vec3,
    distance: (a: number, b: number, c: number) => Math.max(Math.hypot(a - x, c - z) - r, Math.abs(b - y) - h),
  };
}

// March six consistently split tetrahedra per cell. Shared lattice edges must
// yield the same vertex even at flat faces and at the boundary of two cells.
const tetrahedra = [
  [0, 1, 3, 7],
  [0, 3, 2, 7],
  [0, 2, 6, 7],
  [0, 6, 4, 7],
  [0, 4, 5, 7],
  [0, 5, 1, 7],
];
export function booleanSurface(shape: BooleanShape, budget: Budget): Surface {
  record(shape, "boolean", ["kind", "seed", "steps", "resolution"], ["extraction"]);
  check(shape.extraction === undefined || shape.extraction === "net" || shape.extraction === "tetra", "boolean", "unknown extraction");
  const base = primitive(shape.seed);
  const lo = [...sub(shape.seed.center, base.half)],
    hi = [...add(shape.seed.center, base.half)];
  check(Array.isArray(shape.steps), "boolean", "expected operation list");
  const steps = shape.steps.map((step) => {
    const smooth=step.op==="blend"||step.op==="roundCut"||step.op==="roundIntersect";
    record(step, "step", smooth ? ["op", "solid", "width"] : ["op", "solid"]);
    const { op, solid } = step;
    check(
      smooth || op === "union" || op === "subtract" || op === "intersect",
      "boolean",
      "unknown operation",
    );
    const { half, distance } = primitive(solid);
    const width = smooth ? positive(step.width) : 0;
    if (op === "union" || op === "blend") {
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i]!, solid.center[i]! - half[i]!) - width / 4;
        hi[i] = Math.max(hi[i]!, solid.center[i]! + half[i]!) + width / 4;
      }
    }
    return { op, width, distance, changed: false };
  });
  const range = hi.map((v, i) => v - lo[i]!);
  const pitch = positive(Math.max(...range) / count(shape.resolution));
  // Half-cell padding avoids sampling the outer faces of axis-aligned boxes exactly.
  const dims = range.map((d) => Math.ceil(d / pitch) + 2);
  const nx = dims[0]!,
    ny = dims[1]!,
    nz = dims[2]!,
    plane = nx * ny;
  const visits=[shape.seed,...shape.steps.map(s=>s.solid)].reduce((total,p)=>total+(p.kind==="mesh"?p.mesh.indices.length/3:1),0);
  reserve(plane * nz * visits,budget.samples);
  budget.samples-=plane*nz*visits;
  const position = (k: number): Vec3 => [
    lo[0]! + ((k % nx) - 0.5) * pitch,
    lo[1]! + ((Math.floor(k / nx) % ny) - 0.5) * pitch,
    lo[2]! + (Math.floor(k / plane) - 0.5) * pitch,
  ];
  const blending = steps.some((step) => step.width);
  const samples = new Float64Array(plane * nz);
  for (let k = 0; k < samples.length; k++) {
    const [x, y, z] = position(k);
    let v = base.distance(x, y, z);
    for (const step of steps) {
      const raw=step.distance(x,y,z), w=step.op==="roundCut"?-raw:raw;
      const next =
        step.op === "blend"
          ? Math.min(v, w) - Math.max(0, step.width - Math.abs(v - w)) ** 2 / (4 * step.width)
          : step.width ? Math.max(v,w)+Math.max(0,step.width-Math.abs(v-w))**2/(4*step.width) : step.op === "union"
            ? Math.min(v, w)
            : Math.max(v, step.op === "subtract" ? -w : w);
      if (next < -pitch * 1e-8 !== v < -pitch * 1e-8) step.changed = true;
      v = next;
    }
    if (blending && v <= 0) {
      check(
        k % nx !== 0 &&
          k % nx !== nx - 1 &&
          Math.floor(k / nx) % ny !== 0 &&
          Math.floor(k / nx) % ny !== ny - 1 &&
          k >= plane &&
          k < plane * (nz - 1),
        "blend",
        "sampling domain clipped",
      );
    }
    samples[k] = Math.abs(v) < pitch * 1e-8 ? 0 : v;
  }
  for (const [i, step] of steps.entries()) {
    check(
      step.changed,
      "boolean.steps[" + i + "]",
      "no resolved change; check operand placement or increase resolution",
    );
  }
  if (shape.extraction === "net") {
    const net = surfaceNet(samples, nx, ny, nz, lo, pitch, budget);
    if (net) return net;
  }
  const points: Vec3[] = [],
    indices: number[] = [],
    cache = new Map<number, number>();
  function cut(a: number, b: number) {
    const p = samples[a]!,
      q = samples[b]!;
    // A vertex hit has identical endpoints. All other edges have distinct ordered endpoints.
    const key = q === 0 ? b * samples.length + b : Math.min(a,b)*samples.length + Math.max(a,b);
    let id = cache.get(key);
    if (id === undefined) {
      id = points.length;
      const u = position(a),
        v = position(b);
      points.push(q === 0 ? v : add(u, mul(sub(v, u), p / (p - q))));
      cache.set(key, id);
    }
    return id;
  }
  function face(a: number, b: number, c: number, direction: Vec3) {
    if (a === b || b === c || a === c) return;
    reserve(indices.length / 3 + 1, budget.triangles);
    const n = cross(sub(points[b]!, points[a]!), sub(points[c]!, points[a]!));
    if (dot(n, direction) > 0) indices.push(a, b, c);
    else indices.push(a, c, b);
  }
  const offsets = [0, 1, nx, nx + 1, plane, plane + 1, plane + nx, plane + nx + 1];
  for (let z = 0; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        const k = z * plane + y * nx + x;
        if (offsets.every((d) => samples[k + d]! < 0 === samples[k]! < 0)) continue;
        for (const tetra of tetrahedra) {
          const inside: number[] = [],
            outside: number[] = [];
          for (const corner of tetra) {
            const i = k + offsets[corner]!;
            (samples[i]! < 0 ? inside : outside).push(i);
          }
          if (!inside.length || !outside.length) continue;
          const a = inside[0]!,
            b = outside[0]!,
            dir = sub(position(b), position(a));
          if (inside.length === 1) face(cut(a, b), cut(a, outside[1]!), cut(a, outside[2]!), dir);
          else if (outside.length === 1) face(cut(a, b), cut(inside[1]!, b), cut(inside[2]!, b), dir);
          else {
            const c = inside[1]!,
              d = outside[1]!;
            const u = cut(a, b),
              v = cut(a, d),
              w = cut(c, d),
              h = cut(c, b);
            face(u, v, w, dir);
            face(u, w, h, dir);
          }
        }
      }
  check(indices.length > 0, "boolean", "empty or unresolved solid at this resolution");
  return { points, indices };
}
