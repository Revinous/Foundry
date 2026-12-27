import { applyStack } from "./studio-stack.js";
import { poly } from "./studio-poly.js";
import { revolve } from "./studio-revolve.js";
import { count } from "./geometry-core.js";
import { check } from "./scene.js";
import { add, sub, cross, unit, dot, mul, positive, finite, vector } from "./geometry-core.js";
import { buildGeometry, recalculateNormals, type Primitive, type BooleanShape } from "./geometry.js";
import type { Mesh, Vec3 } from "./types.js";

export function xyz(p: unknown): Vec3 {
  check(Array.isArray(p), "coordinates", "expected xyz");
  vector(p);
  return [p[0], p[1], p[2]];
}
const origin: Vec3 = [0, 0, 0];
export const metres = (p: Vec3) => mul(p, 0.001);
function rotate([x, y, z]: Vec3, angles: Vec3) {
  const [a, b, c] = mul(angles, Math.PI / 180),
    { sin, cos } = Math;
  [y, z] = [cos(a) * y - sin(a) * z, sin(a) * y + cos(a) * z];
  [x, z] = [cos(b) * x + sin(b) * z, -sin(b) * x + cos(b) * z];
  return [cos(c) * x - sin(c) * y, sin(c) * x + cos(c) * y, z] as Vec3;
}
function frame(t: Vec3, prior?: Vec3) {
  const guide = prior ?? (Math.abs(t[2]) < 0.95 ? [0, 0, 1] : [1, 0, 0]);
  const u = unit(cross(t, guide));
  return [u, t, unit(cross(u, t))] as const;
}
function primitive(a: unknown): Primitive {
  check(Array.isArray(a), "solid", "expected solid");
  const [name, p, q, r] = a,
    center = xyz(p);
  if (name === "bond") {
    const halfAxis = mul(sub(xyz(q), center), 0.5);
    check(a.length === 4, "bond", "expected endpoints and radius");
    return { kind: "capsule", center: add(center, halfAxis), halfAxis, radius: positive(r) };
  }
  check(a.length === 3, "solid", "invalid arguments");
  if (name === "egg") return { kind: "ellipsoid", center, radii: xyz(q) };
  if (name === "ball") return { kind: "sphere", center, radius: positive(q) };
  check(name === "block", "solid", "unknown solid");
  return { kind: "box", center, size: xyz(q) };
}
function path(rows: unknown, loft: boolean, steps: number) {
  check(Array.isArray(rows) && rows.length >= 2 && rows.length <= 512, "path", "expected 2..512 sections");
  const width = rows[0]?.length;
  check(width === 5 || (!loft && width === 4), "path", "invalid section");
  for (const row of rows) {
    vector(row, width);
    positive(row[3]);
    if (width === 5) positive(row[4]);
  }
  const out: number[][] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[Math.max(i - 1, 0)],
      b = rows[i],
      c = rows[i + 1],
      d = rows[Math.min(i + 2, rows.length - 1)];
    if (loft) check(b[0] < c[0], "loft", "heights must increase");
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      out.push(
        b.map((v: number, j: number) => {
          const w = c[j];
          if (loft && j === 0) return v + (w - v) * t;
          if (j >= 3) {
            // Monotone cubic radii avoid ridges and never overshoot a thin tip.
            const slope = (p: number, q: number) => (p * q > 0 ? (2 * p * q) / (p + q) : 0);
            const m = slope(v - a[j], w - v),
              n = slope(w - v, d[j] - w);
            return v + (w - v) * t * t * (3 - 2 * t) + t * (1 - t) * ((1 - t) * m - t * n);
          }
          return (
            v +
            0.5 * t * (w - a[j] + t * (2 * a[j] - 5 * v + 4 * w - d[j] + t * (3 * v - 3 * w + d[j] - a[j])))
          );
        }),
      );
    }
  }
  out.push(rows.at(-1));
  return out;
}
function rings(id: string, rows: number[][], tube: boolean, n = 24): Mesh {
  const positions: number[] = [],
    indices: number[] = [];
  const centers = rows.map((row) => (tube ? xyz(row.slice(0, 3)) : xyz([row[1], row[0], row[2]])));
  let prior: Vec3 | undefined;
  for (const [i, row] of rows.entries()) {
    const c = centers[i]!,
      t = tube
        ? unit(sub(centers[Math.min(i + 1, rows.length - 1)]!, centers[Math.max(0, i - 1)]!))
        : ([0, 1, 0] as Vec3);
    const [u, , v] = frame(t, prior && Math.abs(dot(prior, t)) < 0.99999 ? prior : undefined);
    prior = v;
    for (let j = 0; j < n; j++) {
      const a = i * n + j,
        b = i * n + ((j + 1) % n),
        f = (j * 2 * Math.PI) / n;
      positions.push(
        ...add(c, add(mul(u, row[3]! * Math.cos(f)), mul(v, (row[4] ?? row[3]!) * Math.sin(f)))),
      );
      if (i) indices.push(a - n, a, b, b, b - n, a - n);
    }
  }
  const last = (rows.length - 1) * n;
  for (let i = 1; i < n - 1; i++) indices.push(0, i, i + 1, last, last + i + 1, last + i);
  return { id, positions, indices };
}
export function makeShape(id: string, args: unknown, density = 1, target?: (ref: string) => Mesh): Mesh {
  const sides = (count: number) => 4 * Math.max(2, Math.round((count * density) / 4));
  check(Array.isArray(args), "shape", "expected array");
  const [name, a, b, c, d] = args;
  let mesh: Mesh,
    transform = (p: Vec3) => p;
  if (name === "stack") {
    check(
      args.length === 3 && Array.isArray(a) && a[0] !== "stack",
      "stack",
      "one base and one flat modifier list required",
    );
    return applyStack(a[0] === "poly" ? { id, poly: a } : makeShape(id, a, density), b, target);
  }
  if (name === "poly") return poly(id, args);
  if (name === "patch") {
    check(
      args.length === 4 && Array.isArray(a) && a.length === 4,
      "patch",
      "expected rows, segments and thickness",
    );
    vector(b, 2);
    const rows = a.map((row) => {
      check(Array.isArray(row) && row.length === 4, "patch", "expected four points per row");
      return row.map((p) => metres(xyz(p)));
    });
    const cuts = (value: number) => Math.max(3, Math.round(count(value) * density));
    check(b[0] >= 3 && b[1] >= 3, "patch", "at least three intervals per axis");
    return buildGeometry({
      id,
      shape: { kind: "patch", rows, segments: [cuts(b[0]), cuts(b[1])], thickness: positive(c) / 1000 },
    });
  }
  if (name === "revolve") {
    check(
      args.length === 3 || args.length === 4,
      "revolve",
      "expected center, profile and optional segments",
    );
    const cuts = count(c === undefined ? 48 : c);
    check(cuts >= 3 && cuts <= 512, "revolve", "expected 3..512 segments");
    return revolve(id, b, Math.max(3, Math.round(cuts * density)), xyz(a));
  }
  if (name === "extrude") {
    check(
      args.length === 4 || args.length === 5,
      "extrude",
      "expected origin, profile, height and optional bevel",
    );
    const start = xyz(a),
      bevel = finite(d ?? 0);
    mesh = buildGeometry({
      id,
      shape: {
        kind: "extrude",
        profile: b,
        height: positive(c),
        ...(bevel ? { bevel: { radius: bevel, segments: Math.max(2, Math.round(4 * density)) } } : {}),
      },
    });
    transform = (p) => add(p, start);
  } else if (name === "sweep") {
    check(
      args.length === 5 && Array.isArray(b) && b.length === 4,
      "sweep",
      "expected profile, four control points, reference and end scale",
    );
    mesh = buildGeometry({
      id,
      shape: {
        kind: "sweep",
        profile: a,
        curve: [xyz(b[0]), xyz(b[1]), xyz(b[2]), xyz(b[3])],
        reference: xyz(c),
        segments: sides(40),
        endScale: positive(d),
      },
    });
  } else if (name === "field") {
    check(
      args.length === 4 && Array.isArray(c) && c.length <= 128 && a <= 80 && a >= 24,
      "field",
      "invalid field",
    );
    const steps: BooleanShape["steps"] = c.map((row) => {
      check(
        Array.isArray(row) &&
          row.length === (["blend", "roundCut", "roundIntersect"].includes(row[0]) ? 3 : 2),
        "field",
        "bad step",
      );
      return { op: row[0], solid: primitive(row[1]), ...(row.length === 3 ? { width: row[2] } : {}) };
    });
    mesh = buildGeometry({
      id,
      shape: {
        kind: "boolean",
        extraction: "net",
        seed: primitive(b),
        steps,
        resolution: Math.max(24, Math.round(count(a) * density)),
      },
    });
  } else if (name === "mesh") {
    check(args.length === 3 && Array.isArray(a) && Array.isArray(b), "mesh", "expected points and faces");
    mesh = { id, positions: a.flatMap(xyz), indices: b.flatMap(xyz) };
  } else if (name === "tube" || name === "loft") {
    check(args.length === 2, "path", "unexpected data");
    mesh = rings(
      id,
      path(a, name === "loft", Math.max(2, Math.round(5 * density))),
      name === "tube",
      sides(24),
    );
  } else if (name === "ellipsoid") {
    check(
      args.length === 3 || args.length === 4,
      "ellipsoid",
      "expected center, radii and optional orientation",
    );
    const center = xyz(a),
      [x, y, z] = xyz(b).map(positive) as [number, number, number],
      angles = xyz(c ?? origin);
    const cuts = sides(24);
    mesh = rings(
      id,
      Array.from({ length: cuts + 1 }, (_, i) => {
        const f = ((i - cuts / 2) * Math.PI) / (cuts + 0.25);
        return [y * Math.sin(f), 0, 0, x * Math.cos(f), z * Math.cos(f)];
      }),
      false,
      sides(40),
    );
    transform = (p) => add(center, rotate(p, angles));
  } else {
    check(
      (name === "box" && args.length >= 3 && args.length <= 5) ||
        (name === "cylinder" && (args.length === 4 || args.length === 5)),
      "shape",
      "invalid shape " + String(name),
    );
    const start = xyz(a),
      size = xyz(b);
    let profile: [number, number][], height: number, bevel: number;
    if (name === "box") {
      const [x, y, z] = mul(size, 0.5);
      positive(x);
      positive(z);
      height = positive(y) * 2;
      bevel = finite(c ?? 0);
      profile = [
        [-x, -z],
        [x, -z],
        [x, z],
        [-x, z],
      ];
      const angles = xyz(d ?? origin);
      transform = (p) => add(start, rotate(sub(p, [0, y, 0]), angles));
    } else {
      const delta = sub(size, start),
        [u, t, v] = frame(unit(delta)),
        radius = positive(c);
      height = Math.hypot(...delta);
      bevel = finite(d ?? 0);
      const count = sides(48);
      profile = Array.from({ length: count }, (_, i) => [
        radius * Math.cos((i * Math.PI) / (count / 2)),
        radius * Math.sin((i * Math.PI) / (count / 2)),
      ]);
      transform = ([x, y, z]) => add(start, add(mul(t, y), add(mul(u, x), mul(v, z))));
    }
    mesh = buildGeometry({
      id,
      shape: {
        kind: "extrude",
        height,
        profile,
        ...(bevel ? { bevel: { radius: bevel, segments: Math.max(2, Math.round(4 * density)) } } : {}),
      },
    });
  }
  const points: number[] = [];
  for (let i = 0; i < mesh.positions.length; i += 3)
    points.push(...metres(transform(xyz(mesh.positions.slice(i, i + 3)))));
  return recalculateNormals({ id, positions: points, indices: mesh.indices });
}
