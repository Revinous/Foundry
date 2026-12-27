import { readMask } from "./geometry-sculpt.js";
import { topologyStep } from "./studio-ring.js";
import { project } from "./geometry-project.js";
import { poly } from "./studio-poly.js";
import { check } from "./scene.js";
import {
  add,
  sub,
  unit,
  cross,
  dot,
  mul,
  count,
  vector,
  finite,
  positive,
  reserve,
} from "./geometry-core.js";
import { modifyGeometry, recalculateNormals, type Modifier } from "./geometry.js";
import type { Mesh, Vec3 } from "./types.js";

function mm(v: Vec3): Vec3 {
  vector(v);
  return mul(v, 0.001);
}
function axis(v: Vec3): Vec3 {
  vector(v);
  return unit(v);
}
function rotate(p: Vec3, center: Vec3, normal: Vec3, angle: number) {
  const v = sub(p, center),
    c = Math.cos(angle);
  return add(
    center,
    add(add(mul(v, c), mul(cross(normal, v), Math.sin(angle))), mul(normal, dot(normal, v) * (1 - c))),
  );
}

// Each copy remains part of the original material and joint. Indices are
// duplicated only after charging the entire output, before allocating it.
function pattern(mesh: Mesh, op: unknown[], charge: (n: number) => void) {
  const [kind, a, b, c] = op as [string, number, Vec3, Vec3];
  let copies = 1,
    flip = false;
  let transform: (p: Vec3, i: number) => Vec3;
  if (kind === "mirror") {
    check(op.length === 3, "mirror", "expected axis and plane offset");
    const normal = axis(op[1] as Vec3),
      offset = finite(op[2] as number) / 1000;
    copies = 2;
    flip = true;
    transform = (p, i) => (i === 0 ? p : sub(p, mul(normal, 2 * (dot(normal, p) - offset))));
  } else if (kind === "array") {
    check(op.length === 3 && count(a) > 1, "array", "expected count and step");
    copies = a;
    const delta = mm(b);
    positive(Math.hypot(...delta));
    transform = (p, i) => add(p, mul(delta, i));
  } else if (kind === "radial") {
    check(op.length === 4 && count(a) > 1, "radial", "expected count, center and axis");
    const center = mm(b),
      normal = axis(c);
    copies = a;
    transform = (p, i) => (i === 0 ? p : rotate(p, center, normal, (2 * Math.PI * i) / a));
  } else if (kind === "rotate") {
    check(op.length === 4, "rotate", "expected degrees, center and axis");
    const center = mm(b),
      normal = axis(c),
      amount = (finite(a) * Math.PI) / 180;
    transform = (p) => rotate(p, center, normal, amount);
  } else {
    check(kind === "translate" && op.length === 2, "stack", "unknown transform");
    const delta = mm(op[1] as Vec3);
    transform = (p) => add(p, delta);
  }
  const n = mesh.positions.length / 3;
  reserve((copies * mesh.indices.length) / 3, 250000);
  charge(copies * n);
  const positions: number[] = [],
    indices: number[] = [];
  for (let i = 0; i < copies; i++) {
    for (let k = 0; k < mesh.positions.length; k += 3) {
      const p: Vec3 = [mesh.positions[k]!, mesh.positions[k + 1]!, mesh.positions[k + 2]!];
      positions.push(...transform(p, i));
    }
    const off = i * n;
    for (let j = 0; j < mesh.indices.length; j += 3) {
      const reverse = flip && i === 1;
      indices.push(
        off + mesh.indices[j]!,
        off + mesh.indices[j + (reverse ? 2 : 1)]!,
        off + mesh.indices[j + (reverse ? 1 : 2)]!,
      );
    }
  }
  return recalculateNormals({ id: mesh.id, positions, indices });
}

function modifier(op: unknown[]): Modifier {
  const [kind, x, y, z, w] = op;
  if (kind === "solidify") {
    check(op.length === 2 || op.length === 3, "solidify", "expected thickness and optional offset");
    return {
      kind,
      thickness: positive(x as number) / 1000,
      offset: op.length === 2 ? 0 : finite(y as number),
    };
  }
  if (kind === "lattice") {
    check(
      op.length === 4 && Array.isArray(z) && z.length > 0 && z.length <= 27,
      "lattice",
      "expected min, max and 1..27 offsets",
    );
    const offsets = z.map((entry): [Vec3, Vec3] => {
      check(Array.isArray(entry) && entry.length === 2, "lattice", "expected control and offset");
      return [entry[0], mm(entry[1])];
    });
    return { kind, min: mm(x as Vec3), max: mm(y as Vec3), offsets };
  }
  if (kind === "subdivide") {
    check(op.length === 3 && (y === "loop" || y === "linear"), "subdivide", "expected levels and scheme");
    return { kind, levels: count(x as number), scheme: y };
  }
  if (kind === "refine" || kind === "brush") {
    const isBrush = kind === "brush";
    const pts = isBrush ? y : x;
    check(
      (isBrush ? op.length === 5 || op.length === 6 : op.length === 3) &&
        Array.isArray(pts) &&
        pts.length > 0,
      kind,
      "invalid stroke",
    );
    const centers = pts.map(mm),
      radius = positive((isBrush ? z : y) as number) / 1000;
    if (!isBrush) return { kind: "refine", centers, radius };
    check(x === "inflate" || x === "carve" || x === "pinch" || x === "smooth", "brush", "unknown brush");
    return {
      kind: "sculpt",
      brush: x,
      centers,
      radius,
      strength: positive(w as number),
      ...(op.length === 6 ? { mask: readMask(op[5], 0.001) } : {}),
    };
  }
  check(op.length === 2, "stack", "expected one value");
  if (kind === "taper") return { kind, factor: positive(x as number) };
  check(kind === "bend" || kind === "twist", "stack", "unknown modifier");
  return { kind, radians: (finite(x as number) * Math.PI) / 180 };
}

export function applyStack(
  base: Mesh | { id: string; poly: unknown[] },
  raw: unknown,
  target?: (ref: string) => Mesh,
): Mesh {
  check(Array.isArray(raw) && raw.length > 0 && raw.length <= 64, "stack", "expected 1..64 operations");
  const limits = { samples: 4000000, triangles: 250000 };
  const charge = (n: number) => {
    reserve(n, limits.samples);
    limits.samples -= n;
  };
  // Keep authored selection indices only until another operation can remap them.
  let start = 0;
  if ("poly" in base) while (Array.isArray(raw[start]) && topologyStep(raw[start][0])) start++;
  let mesh = "poly" in base ? poly(base.id, base.poly, raw.slice(0, start), limits) : base;
  for (const row of raw.slice(start)) {
    check(Array.isArray(row), "stack", "expected operation");
    check(!topologyStep(row[0]), "poly", "select a poly face before other modifiers");
    if (row[0] === "shrinkwrap") {
      check(
        row.length === 5 && typeof row[1] === "string" && target,
        "shrinkwrap",
        "expected target, direction, distance and offset",
      );
      const points: Vec3[] = [];
      for (let k = 0; k < mesh.positions.length; k += 3)
        points.push([mesh.positions[k]!, mesh.positions[k + 1]!, mesh.positions[k + 2]!]);
      const result = project(
        points,
        mesh.indices,
        {
          kind: "shrinkwrap",
          target: target(row[1]),
          direction: row[2],
          distance: positive(row[3]) / 1000,
          offset: finite(row[4]) / 1000,
        },
        limits,
      );
      mesh = recalculateNormals({ ...mesh, positions: result.flat() });
    } else if (["mirror", "array", "radial", "rotate", "translate"].includes(row[0])) {
      mesh = pattern(mesh, row, charge);
    } else {
      const op = modifier(row);
      const cost =
        "centers" in op
          ? op.centers.length + (op.kind === "sculpt" ? (op.mask?.centers.length ?? 0) : 0)
          : op.kind === "lattice"
            ? op.offsets.length
            : 1;
      const before = op.kind === "refine" ? mesh.indices.length : mesh.positions.length / 3;
      mesh = modifyGeometry(mesh, [op], limits);
      charge(Math.max(before, mesh.positions.length / 3) * cost);
    }
  }
  // Keep Studio coordinates at the same precision used for the GLB hash.
  return { ...mesh, positions: mesh.positions.map(Math.fround) };
}
