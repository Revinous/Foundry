import { check, record } from "./scene.js";
import {
  add,
  sub,
  cross,
  dot,
  mul,
  edge,
  count,
  positive,
  reserve,
  type Surface,
  type Budget,
} from "./geometry-core.js";
import { splitEdges } from "./geometry-sculpt.js";
import type { Vec3 } from "./types.js";

export type TopologyEdit =
  | { kind: "repair" }
  | { kind: "relax"; iterations: number; strength: number }
  | { kind: "simplify"; triangles: number }
  | { kind: "remesh"; maxEdge: number };
type Face = [number, number, number];
type Link = { a: number; b: number; faces: number[] };
const normal = (p: Vec3[], [a, b, c]: Face) => cross(sub(p[b]!, p[a]!), sub(p[c]!, p[a]!));
function compact(s: Surface, faces: Face[]) {
  const map = new Map<number, number>(),
    points: Vec3[] = [];
  s.indices = faces.flatMap((face) =>
    face.map((i) => {
      if (!map.has(i)) {
        map.set(i, points.length);
        points.push(s.points[i]!);
      }
      return map.get(i)!;
    }),
  );
  s.points = points;
}
function graph(s: Surface, b: Budget) {
  reserve(s.indices.length, b.samples);
  b.samples -= s.indices.length;
  const faces: Face[] = [],
    links = new Map<string, Link>();
  const rings = s.points.map(() => new Set<number>()),
    incident = s.points.map(() => new Set<number>());
  for (let i = 0; i < s.indices.length; i += 3) {
    const face = s.indices.slice(i, i + 3) as Face;
    faces.push(face);
    for (let j = 0; j < 3; j++) {
      const a = face[j]!,
        v = face[(j + 1) % 3]!,
        key = edge(a, v);
      let link = links.get(key);
      if (!link) {
        link = { a, b: v, faces: [] };
        links.set(key, link);
      }
      check(link.faces.length < 2, "topology", "edge has more than two faces");
      link.faces.push(i / 3);
      rings[a]!.add(v);
      rings[v]!.add(a);
      incident[a]!.add(i / 3);
    }
  }
  return { faces, links, rings, incident };
}
function repair(s: Surface, b: Budget) {
  const byPosition = new Map<string, number>(),
    seen = new Set<string>();
  const ids = s.points.map((p, i) => {
    const key = p.map(Math.fround).join();
    if (!byPosition.has(key)) byPosition.set(key, i);
    return byPosition.get(key)!;
  });
  const kept: Face[] = [];
  for (let i = 0; i < s.indices.length; i += 3) {
    const f = s.indices.slice(i, i + 3).map((j) => ids[j]!) as Face;
    const key = [...f].sort((a, b) => a - b).join();
    if (seen.has(key) || !Math.hypot(...normal(s.points, f))) continue;
    seen.add(key);
    kept.push(f);
  }
  check(kept.length, "repair", "empty mesh");
  compact(s, kept);
  const { faces, links } = graph(s, b),
    visited = new Set<number>();
  for (const start of faces.keys()) {
    if (visited.has(start)) continue;
    const component = [start];
    visited.add(start);
    let closed = true,
      volume = 0;
    for (const i of component) {
      const f = faces[i]!;
      volume += dot(s.points[f[0]]!, normal(s.points, f));
      for (let j = 0; j < 3; j++) {
        const a = f[j]!,
          v = f[(j + 1) % 3]!,
          other = links.get(edge(a, v))!.faces.find((k) => k !== i);
        if (other === undefined) {
          closed = false;
          continue;
        }
        const g = faces[other]!;
        if (g[(g.indexOf(a) + 1) % 3] === v) {
          check(!visited.has(other), "repair", "non-orientable surface");
          g.reverse();
        }
        if (!visited.has(other)) {
          visited.add(other);
          component.push(other);
        }
      }
    }
    if (closed && volume < 0) for (const i of component) faces[i]!.reverse();
  }
  s.indices = faces.flat();
}
// Only collapse independent manifold neighborhoods. Pin boundaries and reject inversions.
function simplify(s: Surface, goal: number, budget: Budget) {
  check(goal < s.indices.length / 3, "simplify", "target must reduce the mesh");
  while (s.indices.length / 3 > goal) {
    const { faces, links, rings, incident } = graph(s, budget);
    const fixed = new Set<number>(),
      removed = new Set<number>();
    const edges = [...links.values()]
      .map(({ a, b, faces }) => {
        if (faces.length === 1) {
          fixed.add(a);
          fixed.add(b);
        }
        return { a, b, length: Math.hypot(...sub(s.points[a]!, s.points[b]!)) };
      })
      .sort((a, b) => a.length - b.length);
    for (const { a, b } of edges) {
      if (faces.length - removed.size <= goal) break;
      if (fixed.has(a) || fixed.has(b)) continue;
      const common = [...rings[a]!].filter((x) => rings[b]!.has(x));
      if (common.length !== 2) continue;
      const [c, d] = common as [number, number];
      const adjacent = new Set([...incident[a]!, ...incident[b]!]);
      if ([...adjacent].filter((i) => faces[i]!.includes(c) && faces[i]!.includes(d)).length > 1) continue;
      const mid = mul(add(s.points[a]!, s.points[b]!), 0.5);
      const changes = new Map<number, Face>();
      let valid = true;
      for (const i of adjacent) {
        const f = faces[i]!;
        if (f.includes(a) && f.includes(b)) continue;
        const g = f.map((x) => (x === b ? a : x)) as Face;
        const n = normal(s.points, f),
          old = s.points[a]!;
        s.points[a] = mid;
        const next = normal(s.points, g);
        s.points[a] = old;
        if (dot(n, next) <= 0) {
          valid = false;
          break;
        }
        changes.set(i, g);
      }
      if (!valid) continue;
      s.points[a] = mid;
      for (const i of adjacent) {
        const g = changes.get(i);
        if (g) faces[i] = g;
        else removed.add(i);
      }
      for (const j of [...rings[a]!, ...rings[b]!]) fixed.add(j);
    }
    check(removed.size, "simplify", "cannot safely reach the requested triangle count");
    compact(
      s,
      faces.filter((_, i) => !removed.has(i)),
    );
  }
}
export function retopologize(s: Surface, op: TopologyEdit, b: Budget) {
  record(op, "topology", [
    "kind",
    ...(op.kind === "repair"
      ? []
      : op.kind === "relax"
        ? ["strength", "iterations"]
        : [op.kind === "remesh" ? "maxEdge" : "triangles"]),
  ]);
  if (op.kind === "remesh") {
    const limit = positive(op.maxEdge);
    for (;;) {
      const { links } = graph(s, b),
        marked = new Set<string>();
      for (const [key, { a, b }] of links)
        if (Math.hypot(...sub(s.points[a]!, s.points[b]!)) > limit) marked.add(key);
      if (!marked.size) return;
      splitEdges(s, marked, edge, b);
    }
  }
  check(!s.uv, "topology", "UV seams require an explicit unwrap before this operation");
  repair(s, b);
  if (op.kind === "repair") return;
  if (op.kind === "simplify") return simplify(s, count(op.triangles), b);
  check(positive(op.strength) <= 0.5, "relax", "strength exceeds 0.5");
  const { links, rings, faces } = graph(s, b),
    fixed = new Set<number>();
  reserve(count(op.iterations) * s.indices.length * 2, b.samples);
  b.samples -= op.iterations * s.indices.length * 2;
  for (const { a, b, faces } of links.values())
    if (faces.length === 1) {
      fixed.add(a);
      fixed.add(b);
    }
  for (let pass = 0; pass < op.iterations; pass++)
    for (const k of [op.strength, -op.strength]) {
      const next = s.points.map((p, i) => {
        if (fixed.has(i)) return p;
        let sum: Vec3 = [0, 0, 0];
        for (const j of rings[i]!) sum = add(sum, s.points[j]!);
        return add(p, mul(sub(mul(sum, 1 / rings[i]!.size), p), k));
      });
      for (const f of faces) check(dot(normal(s.points, f), normal(next, f)) > 0, "relax", "face folded");
      s.points = next;
    }
}
