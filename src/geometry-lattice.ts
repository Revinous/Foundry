import { check, record } from "./scene.js";
import { vector, sub, positive, cross, dot, reserve, type Surface, type Budget } from "./geometry-core.js";
import type { Vec3 } from "./types.js";

/** Shared rest-space cage. Entries map [u,v,w] control indices to offsets in metres. */
export type Lattice = {
  kind: "lattice";
  min: Vec3;
  max: Vec3;
  offsets: readonly (readonly [Vec3, Vec3])[];
};
const axes = [0, 1, 2] as const;
const index = (x: number, y: number, z: number) => x + 3 * y + 9 * z;
const zero: Vec3 = [0, 0, 0];

function checkCage(grid: Vec3[], size: Vec3) {
  // Each partial derivative is a convex blend of adjacent control differences.
  // Divide each off-axis bound by the minimum positive diagonal derivative.
  // Outside the cage the derivative of a clamped displacement may be zero.
  const bounds: number[] = [];
  for (const i of axes) {
    let diagonal = 1;
    const shear: number[] = [];
    for (const j of axes) {
      const step = 3 ** j;
      let largest = 0;
      for (let k = 0; k < 27; k++) {
        if (Math.floor(k / step) % 3 === 2) continue;
        const slope = (2 * (grid[k + step]![i] - grid[k]![i])) / size[j];
        if (i === j) diagonal = Math.min(diagonal, 1 + slope);
        else largest = Math.max(largest, Math.abs(slope));
      }
      if (i !== j) shear.push(largest);
    }
    check(diagonal > 0, "lattice", "unsafe cage deformation along one axis");
    bounds.push(...shear.map((x) => x / diagonal));
  }
  // Two points with the same result would require |delta| <= B |delta|.
  // For a nonnegative 3x3 B with zero diagonal, det(I-B)>0 makes every
  // principal minor positive and (I-B)^-1 nonnegative. This also admits
  // pure shears, which do not fold just because their displacement is large.
  const [xy, xz, yx, yz, zx, zy] = bounds as [number, number, number, number, number, number];
  check(
    xy * yx + xz * zx + yz * zy + xy * yz * zx + xz * yx * zy < 1,
    "lattice",
    "unsafe cage deformation; use smaller offsets or multiple stages",
  );
}
function basis(t: number): Vec3 {
  t = Math.max(0, Math.min(1, t));
  return [(1 - t) ** 2, 2 * t * (1 - t), t * t];
}
export function deformLattice(s: Surface, op: Lattice, limits: Budget) {
  record(op, "lattice", ["kind", "min", "max", "offsets"]);
  vector(op.min);
  vector(op.max);
  const size = sub(op.max, op.min);
  for (const d of size) positive(d);
  const edits = op.offsets;
  check(Array.isArray(edits) && edits.length > 0 && edits.length <= 27, "lattice", "expected 1..27 controls");
  const grid = new Array<Vec3>(27).fill(zero);
  for (const entry of edits) {
    check(Array.isArray(entry) && entry.length === 2, "lattice", "expected control and offset");
    const [p, v] = entry;
    vector(p);
    vector(v);
    for (const x of p)
      check(Number.isInteger(x) && x >= 0 && x <= 2, "lattice", "control indices must be 0, 1 or 2");
    const key = index(p[0], p[1], p[2]);
    check(grid[key] === zero, "lattice", "duplicate control");
    grid[key] = v;
  }
  checkCage(grid, size);
  const cost = s.points.length * edits.length;
  reserve(cost, limits.samples);
  limits.samples -= cost;
  const moved = s.points.map((p): Vec3 => {
    const a = basis((p[0] - op.min[0]) / size[0]),
      b = basis((p[1] - op.min[1]) / size[1]),
      c = basis((p[2] - op.min[2]) / size[2]);
    let [x, y, z] = p;
    for (const [[i, j, k], v] of edits) {
      const w = a[i]! * b[j]! * c[k]!;
      x += w * v[0];
      y += w * v[1];
      z += w * v[2];
    }
    return [Math.fround(x), Math.fround(y), Math.fround(z)];
  });
  // The actual coarse triangulation can still fold even for a smooth cage.
  for (let i = 0; i < s.indices.length; i += 3) {
    const a = s.indices[i]!,
      b = s.indices[i + 1]!,
      c = s.indices[i + 2]!;
    const n = (points: Vec3[]) => cross(sub(points[b]!, points[a]!), sub(points[c]!, points[a]!));
    check(
      dot(n(s.points), n(moved)) > 0,
      "lattice",
      "face folded; refine the mesh or reduce the displacement",
    );
  }
  s.points = moved;
  delete s.authored;
}
