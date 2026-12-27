import { check } from "./scene.js";
import {
  add,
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
} from "./geometry-core.js";
import type { Vec3 } from "./types.js";

type Face = readonly [number, number, number];
const normal = (p: Vec3[], [a, b, c]: Face) => cross(sub(p[b]!, p[a]!), sub(p[c]!, p[a]!));
const mean = (points: Vec3[]) => mul(points.reduce(add), 1 / points.length);
function rounded(p: Vec3): Vec3 {
  const out: Vec3 = [Math.fround(p[0]), Math.fround(p[1]), Math.fround(p[2])];
  vector(out);
  return out;
}

export function topologyStep(name: unknown) {
  return ["extrudeFace", "insetFace", "bevelFace", "bevelVertex", "bevelEdge", "loopCut"].includes(
    name as string,
  );
}

// A chamfer uses a local plane whose normal bisects the two faces of an edge
// or follows the area weighted normal at a single corner. Only that fan can
// be cut. In particular, never clip unrelated lobes behind the selection.
function chamfer(points: Vec3[], faces: Face[], row: unknown[]) {
  const isEdge = row[0] === "bevelEdge";
  const ids = (isEdge ? [row[1], row[2]] : [row[1]]) as number[];
  const chosen = new Set(ids);
  check(
    row.length === ids.length + 2 &&
      chosen.size === ids.length &&
      ids.every((id) => Number.isSafeInteger(id) && id >= 0 && id < points.length),
    "bevel",
    "expected distinct vertex indices and a positive depth in mm",
  );
  const fan = faces.filter((f) => ids.every((v) => f.includes(v)));
  check(!isEdge || fan.length === 2, "bevel", "select a mesh edge");
  const normals = fan.map((f) => normal(points, f));
  if (isEdge) check(Math.hypot(...cross(unit(normals[0]!), unit(normals[1]!))) > 1e-6, "bevel", "flat edge");
  const axis = unit((isEdge ? normals.map(unit) : normals).reduce(add));
  const depth = positive(row.at(-1) as number) / 1000;
  const origin = points[ids[0]!]!;
  const distances = points.map((p, i) => (chosen.has(i) ? depth : -1));
  for (const f of faces) {
    if (!f.some((i) => chosen.has(i))) continue;
    for (const i of f) {
      if (chosen.has(i)) continue;
      const d = dot(axis, sub(points[i]!, origin)) + depth;
      check(d < 0, "bevel", "select a convex feature and reduce depth before the next vertex");
      distances[i] = d;
    }
  }
  return { axis, distances, chosen, scale: 1 };
}

function section(points: Vec3[], row: unknown[]) {
  check(
    row.length === 3 || row.length === 4,
    "loopCut",
    "expected plane normal, offset in mm and optional ring scale",
  );
  vector(row[1] as Vec3);
  const axis = unit(row[1] as Vec3);
  const offset = finite(row[2] as number) / 1000;
  const scale = row.length === 4 ? positive(row[3] as number) : 1;
  const distances = points.map((p) => {
    const distance = dot(axis, p) - offset;
    check(
      Math.abs(distance) > Math.max(Math.hypot(...p), Math.abs(offset)) * 2 ** -23,
      "loopCut",
      "plane touches a vertex, choose another offset",
    );
    return distance;
  });
  return { axis, distances, chosen: new Set<number>(), scale };
}

// Split each triangle at two shared edge intersections. Keep its old index
// for the isolated corner. Append the other two triangles in source order.
// Chamfers flatten the selected cap, retaining its original vertex handles.
export function splitRing(points: Vec3[], faces: Face[], row: unknown[], limits: Budget) {
  const { axis, distances, chosen, scale } =
    row[0] === "loopCut" ? section(points, row) : chamfer(points, faces, row);
  const start = points.length,
    count = faces.length;
  const splits = new Map<string, number>();
  const neighbours = new Map<number, Vec3[]>();
  const links = new Map<number, number[]>();
  const cap: Face[] = [];
  function split(a: number, b: number) {
    const key = edge(a, b);
    const known = splits.get(key);
    if (known !== undefined) return known;
    const t = distances[a]! / (distances[a]! - distances[b]!);
    check(t > 0 && t < 1, "poly", "cut collapsed");
    const point = rounded(add(points[a]!, mul(sub(points[b]!, points[a]!), t)));
    check(
      [a, b].every((i) => Math.hypot(...sub(point, points[i]!)) > 0),
      "poly",
      "cut collapsed at export precision",
    );
    const index = points.length;
    points.push(point);
    splits.set(key, index);
    links.set(index, []);
    for (const i of [a, b])
      if (chosen.has(i)) {
        if (!neighbours.has(i)) neighbours.set(i, []);
        neighbours.get(i)!.push(point);
      }
    return index;
  }
  for (let i = 0; i < count; i++) {
    const f = faces[i]!;
    const side = f.map((k) => distances[k]! > 0);
    const j = side.findIndex((s, k) => s !== side[(k + 1) % 3] && s !== side[(k + 2) % 3]);
    if (j < 0) continue;
    reserve(faces.length + 2, limits.triangles);
    const a = f[j]!,
      b = f[(j + 1) % 3]!,
      c = f[(j + 2) % 3]!;
    const m = split(a, b),
      n = split(a, c);
    links.get(m)!.push(n);
    links.get(n)!.push(m);
    const tip: Face = [a, m, n],
      left: Face = [m, b, c],
      right: Face = [m, c, n];
    faces[i] = tip;
    faces.push(left, right);
    if (chosen.has(a)) cap.push(tip);
    if (chosen.has(b)) cap.push(left, right);
  }
  check(links.size >= 3, "poly", "plane misses the shell");
  const reached = new Set([start]);
  for (const i of reached) {
    const pair = links.get(i)!;
    check(pair.length === 2, "poly", "expected a closed cut");
    for (const other of pair) reached.add(other);
  }
  check(reached.size === links.size, "poly", "ambiguous cut intersects multiple loops");
  const center = mean(points.slice(start));
  if (scale !== 1) {
    for (let i = start; i < points.length; i++)
      points[i] = rounded(add(center, mul(sub(points[i]!, center), scale)));
  }
  for (const i of chosen) points[i] = rounded(mean([center, mean(neighbours.get(i)!)]));
  for (const f of cap) check(dot(axis, normal(points, f)) > 0, "bevel", "folded cap");
}
