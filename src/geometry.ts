import { project, type Shrinkwrap } from "./geometry-project.js";
export type { Shrinkwrap } from "./geometry-project.js";
import { patch, solidify, type Patch, type Solidify } from "./geometry-sheet.js";
export type { Patch, Solidify } from "./geometry-sheet.js";
import { deformLattice, type Lattice } from "./geometry-lattice.js";
export type { Lattice } from "./geometry-lattice.js";
import { retopologize, type TopologyEdit } from "./topology.js";
export type { TopologyEdit } from "./topology.js";
import { sculpt, type Sculpt } from "./geometry-sculpt.js";
export { inspectTopology, type Sculpt } from "./geometry-sculpt.js";
import type { Mesh, Scene, Vec3 } from "./types.js";
import { check, identifier, record, validateScene } from "./scene.js";
import { sections, type SectionShape } from "./geometry-sections.js";
import { booleanSurface, type BooleanShape } from "./geometry-boolean.js";
import {
  add,
  sub,
  mul,
  cross,
  unit,
  count,
  positive,
  finite,
  reserve,
  edge,
  type Budget,
  type Surface,
} from "./geometry-core.js";

export { bezierPoint, type Profile, type Bezier, type SectionShape } from "./geometry-sections.js";
export type { Primitive, BooleanShape } from "./geometry-boolean.js";
export type GeometryBudget = Partial<Budget>;
export type Modifier =
  | Shrinkwrap
  | Solidify
  | Lattice
  | TopologyEdit
  | Sculpt
  | { kind: "subdivide"; levels: number; scheme: "linear" | "loop" }
  | { kind: "twist" | "bend"; radians: number }
  | { kind: "taper"; factor: number };
export type Geometry = {
  id: string;
  name?: string;
  shape: SectionShape | BooleanShape | Patch;
  modifiers?: readonly Modifier[];
  shading?: "flat" | "smooth";
};
export type Design = Omit<Scene, "meshes"> & { meshes: readonly Geometry[] };

function budget(options: GeometryBudget) {
  record(options, "budget", [], ["triangles", "samples"]);
  return { triangles: count(options.triangles ?? 250000), samples: count(options.samples ?? 4000000) };
}

// Keep one vertex per indexed edge. Seams in imported UV charts stay separate.
function subdivide(s: Surface, smooth: boolean, limits: Budget): Surface {
  const { points, indices, uv } = s;
  reserve((indices.length / 3) * 4, limits.triangles);
  const out: Surface = { points: points.slice(), indices: [], ...(uv ? { uv: uv.slice() } : {}) };
  const edges = new Map<string, { index: number; opposite: number; count: number; start: number }>();
  const neighbors = smooth ? points.map(() => new Set<number>()) : [];
  function split(a: number, b: number, c: number) {
    const key = edge(a, b),
      existing = edges.get(key);
    if (existing) {
      existing.count++;
      if (smooth) {
        check(existing.start === b, "loop", "inconsistent winding");
        const endpoints = add(points[a]!, points[b]!);
        const opposite = add(points[c]!, points[existing.opposite]!);
        out.points[existing.index] = add(mul(endpoints, 3 / 8), mul(opposite, 1 / 8));
      }
      return existing.index;
    }
    const index = out.points.length;
    out.points.push(mul(add(points[a]!, points[b]!), 0.5));
    if (uv) for (let k = 0; k < 2; k++) out.uv!.push((uv[2 * a + k]! + uv[2 * b + k]!) / 2);
    edges.set(key, { index, opposite: c, count: 1, start: a });
    if (smooth) {
      neighbors[a]!.add(b);
      neighbors[b]!.add(a);
    }
    return index;
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]!,
      b = indices[i + 1]!,
      c = indices[i + 2]!;
    const u = split(a, b, c),
      v = split(b, c, a),
      w = split(c, a, b);
    out.indices.push(a, u, w, u, b, v, w, v, c, u, v, w);
  }
  if (smooth) {
    for (const item of edges.values()) check(item.count === 2, "loop", "requires a closed indexed surface");
    neighbors.forEach((ring, i) => {
      const n = ring.size;
      check(n >= 3, "loop", "invalid vertex neighborhood");
      const beta = (5 / 8 - (3 / 8 + Math.cos((2 * Math.PI) / n) / 4) ** 2) / n;
      let point = mul(points[i]!, 1 - beta * n);
      for (const j of ring) point = add(point, mul(points[j]!, beta));
      out.points[i] = point;
    });
  }
  return out;
}

function modify(s: Surface, modifiers: readonly Modifier[], limits: Budget): Surface {
  check(Array.isArray(modifiers), "modifiers", "expected list");

  for (const op of modifiers as readonly Modifier[]) {
    if (op.kind === "shrinkwrap") {
      s.points = project(s.points, s.indices, op, limits);
      continue;
    }
    if (op.kind === "solidify") {
      s = solidify(s, op, limits);
      continue;
    }
    if (op.kind === "lattice") {
      deformLattice(s, op, limits);
      continue;
    }
    if (op.kind === "repair" || op.kind === "remesh" || op.kind === "simplify" || op.kind === "relax") {
      retopologize(s, op, limits);
      continue;
    }
    if (op.kind === "sculpt" || op.kind === "refine") {
      sculpt(s, op, limits);
      continue;
    }
    if (op.kind === "subdivide") {
      record(op, "subdivide", ["kind", "levels", "scheme"]);
      check(op.scheme === "loop" || op.scheme === "linear", "subdivide", "unsupported scheme");
      const n = count(op.levels);
      reserve((s.indices.length / 3) * 4 ** n, limits.triangles);
      for (let i = 0; i < n; i++) s = subdivide(s, op.scheme === "loop", limits);
      continue;
    }
    check(["bend", "twist", "taper"].includes(op.kind), "modifier", "unknown deformation");
    record(op, "deformation", ["kind", op.kind === "taper" ? "factor" : "radians"]);
    reserve(s.points.length, limits.samples);
    limits.samples -= s.points.length;
    let low = Infinity,
      high = -Infinity;
    for (const [, y] of s.points) {
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    const height = positive(high - low);
    const amount = op.kind === "taper" ? positive(op.factor) : finite(op.radians);
    s.points = s.points.map(([x, y, z]): Vec3 => {
      const t = (y - low) / height;
      if (op.kind === "taper") {
        const f = 1 + (amount - 1) * t;
        return [x * f, y, z * f];
      }
      const angle = t * amount,
        sn = Math.sin(angle),
        cs = Math.cos(angle);
      if (op.kind === "twist") return [x * cs + z * sn, y, z * cs - x * sn];
      if (amount === 0) return [x, y, z];
      check(x * amount < height, "bend", "radius folds the surface");
      const r = height / amount;
      return [x * cs + 2 * r * Math.sin(angle / 2) ** 2, low + (r - x) * sn, z];
    });
  }
  return s;
}

function finish(s: Surface, id: string, name: string | undefined, shading: string, closed: boolean): Mesh {
  check(shading === "flat" || shading === "smooth", "shading", "unknown shading");
  const points = s.points.map(([x, y, z]): Vec3 => [Math.fround(x), Math.fround(y), Math.fround(z)]);
  const normals = points.map((): Vec3 => [0, 0, 0]);
  const indices: number[] = [],
    positions: number[] = [],
    uv: number[] = [],
    flat: number[] = [];
  // Sort by undirected edge then orientation, without allocating strings per corner.
  const edges = new Float64Array(closed ? s.indices.length : 0);
  let cursor = 0;
  for (let i = 0; i < s.indices.length; i += 3) {
    const a = s.indices[i]!,
      b = s.indices[i + 1]!,
      c = s.indices[i + 2]!;
    const n = cross(sub(points[b]!, points[a]!), sub(points[c]!, points[a]!));
    const direction = unit(n);
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      if (closed) {
        const key = Math.min(u, v) * points.length + Math.max(u, v);
        edges[cursor++] = key * 2 + Number(u > v);
      }
      if (shading === "flat") {
        indices.push(indices.length);
        positions.push(...points[u]!);
        if (s.uv) uv.push(s.uv[2 * u]!, s.uv[2 * u + 1]!);
        flat.push(...direction);
      } else normals[u] = add(normals[u]!, n);
    }
  }
  if (closed) {
    edges.sort();
    for (let i = 0; i < edges.length; i += 2) {
      const k = edges[i]!;
      check(
        k !== edges[i + 1] && edges[i + 1] !== edges[i + 2],
        "geometry",
        "non-manifold or inconsistent winding",
      );
      check(k % 2 === 0 && edges[i + 1] === k + 1, "geometry", "open boundary");
    }
  }
  const identity = { id, ...(name === undefined ? {} : { name }) };
  if (shading === "flat") return { ...identity, indices, positions, normals: flat, ...(s.uv ? { uv } : {}) };
  const xyz = new Array<number>(3 * points.length),
    directions = new Array<number>(xyz.length);
  for (let i = 0; i < points.length; i++) {
    const dir = s.authored?.[i] ?? unit(normals[i]!);
    for (let j = 0; j < 3; j++) {
      xyz[i * 3 + j] = points[i]![j]!;
      directions[i * 3 + j] = dir[j]!;
    }
  }
  return {
    ...identity,
    indices: s.indices,
    positions: xyz,
    normals: directions,
    ...(s.uv ? { uv: s.uv } : {}),
  };
}

export function buildGeometry(recipe: Geometry, options: GeometryBudget = {}): Mesh {
  record(recipe, "geometry", ["id", "shape"], ["name", "modifiers", "shading"]);
  identifier(recipe.id, "geometry.id");
  check(recipe.name === undefined || typeof recipe.name === "string", "geometry.name", "invalid name");
  const limits = budget(options);
  const s =
    recipe.shape.kind === "patch"
      ? patch(recipe.shape, limits)
      : recipe.shape.kind === "boolean"
        ? booleanSurface(recipe.shape, limits)
        : sections(recipe.shape, limits);
  const { modifiers = [], shading = "smooth" } = recipe;
  return finish(modify(s, modifiers, limits), recipe.id, recipe.name, shading, true);
}

export function recalculateNormals(mesh: Mesh): Mesh {
  validateScene({ version: 1, units: "m", up: "Y", nodes: [], materials: [], clips: [], meshes: [mesh] });
  // Sum area-weighted face normals directly in the flat buffers.
  const positions = mesh.positions.map(Math.fround),
    indices = mesh.indices.slice();
  const normals = new Array<number>(positions.length).fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3,
      b = indices[i + 1]! * 3,
      c = indices[i + 2]! * 3;
    const u = positions[b]! - positions[a]!,
      v = positions[b + 1]! - positions[a + 1]!,
      w = positions[b + 2]! - positions[a + 2]!;
    const x = positions[c]! - positions[a]!,
      y = positions[c + 1]! - positions[a + 1]!,
      z = positions[c + 2]! - positions[a + 2]!;
    const nx = v * z - w * y,
      ny = w * x - u * z,
      nz = u * y - v * x;
    check(nx !== 0 || ny !== 0 || nz !== 0, "geometry", "zero or invalid direction");
    for (const k of [a, b, c]) {
      normals[k]! += nx;
      normals[k + 1]! += ny;
      normals[k + 2]! += nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const [x, y, z] = unit([normals[i]!, normals[i + 1]!, normals[i + 2]!]);
    normals[i] = x;
    normals[i + 1] = y;
    normals[i + 2] = z;
  }
  return { ...mesh, positions, indices, normals, ...(mesh.uv ? { uv: mesh.uv.slice() } : {}) };
}

export function modifyGeometry(
  mesh: Mesh,
  modifiers: readonly Modifier[],
  options: GeometryBudget = {},
): Mesh {
  validateScene({ version: 1, units: "m", up: "Y", nodes: [], materials: [], clips: [], meshes: [mesh] });
  const limits = budget(options);
  reserve(mesh.indices.length / 3, limits.triangles);
  const points: Vec3[] = [];
  for (let i = 0; i < mesh.positions.length; i += 3)
    points.push([mesh.positions[i]!, mesh.positions[i + 1]!, mesh.positions[i + 2]!]);
  const surface: Surface = {
    points,
    indices: mesh.indices.slice(),
    ...(mesh.uv ? { uv: mesh.uv.slice() } : {}),
  };
  check(Array.isArray(modifiers) && modifiers.length > 0, "modifiers", "missing edit");
  // Keep artist-supplied normals away from the edited faces, including UV splits.
  const local = modifiers.every((m) => m.kind === "sculpt" || m.kind === "refine");
  const input = mesh.normals;
  if (local && input)
    surface.authored = points.map((_, i) => [input[i * 3]!, input[i * 3 + 1]!, input[i * 3 + 2]!]);
  const result = finish(modify(surface, modifiers, limits), mesh.id, mesh.name, "smooth", false);
  return local ? { ...result, positions: surface.points.flat() } : result;
}

export function buildDesign(design: Design, options: GeometryBudget = {}): Scene {
  record(design, "design", ["version", "units", "up", "nodes", "materials", "clips", "meshes"]);
  const limits = budget(options);
  const meshes = design.meshes.map((recipe) => {
    const mesh = buildGeometry(recipe, limits);
    limits.triangles -= mesh.indices.length / 3;
    return mesh;
  });
  return validateScene({ ...design, meshes });
}
