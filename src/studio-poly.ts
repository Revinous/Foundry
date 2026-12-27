import { splitRing } from "./studio-ring.js";
import { check } from "./scene.js";
import { recalculateNormals } from "./geometry.js";
import { add, cross, dot, mul, positive, reserve, sub, unit, vector, type Budget } from "./geometry-core.js";
import type { Mesh, Vec3 } from "./types.js";

type Face = readonly [number, number, number];
const normal = (p: Vec3[], [a, b, c]: Face) => cross(sub(p[b]!, p[a]!), sub(p[c]!, p[a]!));
const rounded = (p: Vec3): Vec3 => [Math.fround(p[0]), Math.fround(p[1]), Math.fround(p[2])];

function charge(limits: Budget, samples: number) {
  reserve(samples, limits.samples);
  limits.samples -= samples;
}

// Each directed edge starts exactly one corner. Its successor around that
// vertex must close a single cycle, even at a pinch between otherwise closed shells.
function shell(points: Vec3[], faces: Face[]) {
  const rings = points.map(() => new Map<number, number>());
  let volume6 = 0;
  for (const face of faces) {
    const n = normal(points, face);
    check(Math.hypot(...n) > 0, "poly", "degenerate triangle");
    volume6 += dot(sub(points[face[0]]!, points[0]!), n);
    for (let i = 0; i < 3; i++) {
      const ring = rings[face[i]!]!,
        next = face[(i + 1) % 3]!;
      check(!ring.has(next), "poly", "inconsistent winding or non-manifold edge");
      ring.set(next, face[(i + 2) % 3]!);
    }
  }
  for (const ring of rings) {
    check(ring.size, "poly", "unused vertex");
    const start = ring.keys().next().value!;
    let at = start;
    for (let i = 0; i < ring.size; i++) {
      check(i === 0 || at !== start, "poly", "disconnected vertex fan");
      const next = ring.get(at);
      check(next !== undefined, "poly", "open boundary");
      at = next;
    }
    check(at === start && ring.size >= 3, "poly", "invalid vertex fan");
  }
  const reached = new Set([0]);
  for (const i of reached) for (const j of rings[i]!.keys()) reached.add(j);
  check(reached.size === points.length, "poly", "expected one connected shell");
  check(volume6 > 0, "poly", "expected outward winding and positive volume");
}

// Segment/triangle separating axes. The in-plane axes also catch coplanar
// overlaps. Work relative to one corner to avoid sensitivity to translation.
function hits(p: Vec3, q: Vec3, a: Vec3, b: Vec3, c: Vec3) {
  const u = sub(b, a),
    v = sub(c, a),
    n = cross(u, v);
  const x = sub(p, a),
    y = sub(q, a),
    d = sub(q, p);
  const error = 32 * Number.EPSILON * Math.hypot(...u, ...v, ...x, ...y);
  function apart(axis: Vec3) {
    const r = dot(axis, x),
      s = dot(axis, y),
      i = dot(axis, u),
      j = dot(axis, v);
    const tolerance = error * Math.hypot(...axis);
    return Math.min(r, s) > Math.max(0, i, j) + tolerance || Math.max(r, s) < Math.min(0, i, j) - tolerance;
  }
  if (apart(n) || apart(cross(n, d))) return false;
  for (const edge of [u, v, sub(c, b)]) if (apart(cross(edge, d)) || apart(cross(n, edge))) return false;
  return true;
}

function overlap(points: Vec3[], a: Face, b: Face) {
  const common = a.filter((v) => b.includes(v));
  // Adjacent, consistently wound triangles overlap only if they double back
  // in the same plane. A shared corner permits contact at that corner only.
  if (common.length === 2) {
    const u = unit(normal(points, a)),
      v = unit(normal(points, b));
    return dot(u, v) < 0 && Math.hypot(...cross(u, v)) <= 32 * Number.EPSILON;
  }
  function crosses(face: Face, [i, j, k]: Face) {
    for (let l = 0; l < 3; l++) {
      const u = face[l]!,
        v = face[(l + 1) % 3]!;
      if (u === common[0] || v === common[0]) continue;
      if (hits(points[u]!, points[v]!, points[i]!, points[j]!, points[k]!)) return true;
    }
    return false;
  }
  return common.length === 3 || crosses(a, b) || crosses(b, a);
}

// Bound even adversarial broad-phase overlap. Charge both the sweep and
// candidate pairs to the same budget as subsequent Studio modifiers.
function intersections(points: Vec3[], faces: Face[], limits: Budget) {
  const boxes = faces.map((face) => {
    const a = points[face[0]]!,
      b = points[face[1]]!,
      c = points[face[2]]!;
    return {
      face,
      min: a.map((v, i) => Math.min(v, b[i]!, c[i]!)),
      max: a.map((v, i) => Math.max(v, b[i]!, c[i]!)),
    };
  });
  const spans = [0, 1, 2].map((k) => {
    let low = Infinity,
      high = -Infinity,
      extent = 0;
    for (const box of boxes) {
      low = Math.min(low, box.min[k]!);
      high = Math.max(high, box.max[k]!);
      extent += box.max[k]! - box.min[k]!;
    }
    return extent / (high - low);
  });
  const axis = spans.indexOf(Math.min(...spans));
  boxes.sort((a, b) => a.min[axis]! - b.min[axis]!);
  for (const [i, a] of boxes.entries()) {
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j]!;
      if (b.min[axis]! > a.max[axis]!) break;
      charge(limits, 1);
      if (a.min.some((v, k) => v > b.max[k]! || a.max[k]! < b.min[k]!)) continue;
      charge(limits, 12);
      check(!overlap(points, a.face, b.face), "poly", "self-intersecting surface");
    }
  }
}

function extrude(points: Vec3[], faces: Face[], row: unknown[]) {
  const index = row[1] as number;
  check(
    row.length === (row[0] === "bevelFace" ? 4 : 3) &&
      Number.isSafeInteger(index) &&
      index >= 0 &&
      index < faces.length,
    String(row[0]),
    "expected zero-based face index and operation arguments",
  );
  const base = faces[index]!,
    n = unit(normal(points, base));
  const inset = row[0] === "insetFace",
    bevel = row[0] === "bevelFace";
  const delta = mul(n, inset ? 0 : positive(row[2] as number) / 1000);
  const scale = inset || bevel ? positive(row.at(-1) as number) : 1;
  check(!(inset || bevel) || scale < 1, "poly", "expected cap scale between zero and one");
  const center = mul(base.map((i) => points[i]!).reduce(add), 1 / 3);
  const start = points.length;
  for (const i of base) {
    const origin = points[i]!;
    const scaled = scale === 1 ? origin : add(center, mul(sub(origin, center), scale));
    const p = rounded(add(scaled, delta));
    vector(p);
    check(inset || dot(n, sub(p, points[i]!)) > 0, "extrudeFace", "offset collapsed at export precision");
    points.push(p);
  }
  // Replace the face in place; the two side triangles use the original
  // directed edge and the reverse of its translated copy.
  const cap: Face = [start, start + 1, start + 2];
  check(dot(n, normal(points, cap)) > 0, "extrudeFace", "folded cap");
  faces[index] = cap;
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    faces.push([base[i]!, base[j]!, cap[j]!], [base[i]!, cap[j]!, cap[i]!]);
  }
}

export function poly(
  id: string,
  args: unknown[],
  edits: unknown[][] = [],
  limits: Budget = { samples: 4000000, triangles: 250000 },
): Mesh {
  const [, vertices, triangles] = args;
  check(
    args.length === 3 &&
      Array.isArray(vertices) &&
      vertices.length >= 4 &&
      Array.isArray(triangles) &&
      triangles.length >= 4,
    "poly",
    "expected vertices and triangle triples for a closed shell",
  );
  reserve(triangles.length + 6 * edits.length, limits.triangles);
  check(vertices.length <= triangles.length, "poly", "too many vertices for a closed shell");
  const points: Vec3[] = [],
    faces: Face[] = [];
  for (const p of vertices) {
    vector(p);
    const point = rounded(mul(p, 0.001));
    vector(point);
    points.push(point);
  }
  for (const face of triangles) {
    vector(face);
    for (const i of face)
      check(Number.isSafeInteger(i) && i >= 0 && i < points.length, "poly", "invalid vertex index");
    faces.push([face[0], face[1], face[2]]);
  }
  function validate() {
    charge(limits, points.length + 3 * faces.length);
    check(new Set(points.map((p) => p.join())).size === points.length, "poly", "coincident vertices");
    shell(points, faces);
    intersections(points, faces, limits);
  }
  validate();
  for (const row of edits) {
    if (row[0] === "bevelVertex" || row[0] === "bevelEdge" || row[0] === "loopCut") {
      charge(limits, points.length + 3 * faces.length);
      splitRing(points, faces, row, limits);
    } else {
      reserve(faces.length + 6, limits.triangles);
      extrude(points, faces, row);
    }
    validate();
  }
  return recalculateNormals({ id, positions: points.flat(), indices: faces.flat() });
}
