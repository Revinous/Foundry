import { inspectTopology } from "./geometry-sculpt.js";
import { check } from "./scene.js";
import { add, cross, sub, dot, mul } from "./geometry-core.js";
import type { Mesh, Vec3 } from "./types.js";

// Solid angle winding avoids parity errors for rays through vertices and shared edges.
// Use the actual closest triangle for a metric signed field. Charge every triangle visit.
export function meshField(mesh: Mesh) {
  const report = inspectTopology(mesh);
  check(
    !(report.boundaryEdges || report.degenerateFaces || report.nonManifoldEdges || report.inconsistentEdges),
    "solid",
    "expected closed oriented triangle mesh",
  );
  const pos = mesh.positions;
  const vertex = (i: number): Vec3 => [pos[3 * i]!, pos[3 * i + 1]!, pos[3 * i + 2]!];
  const faces: {
    a: Vec3;
    b: Vec3;
    c: Vec3;
    n: Vec3;
    len: number;
    edges: { start: Vec3; d: Vec3; inward: Vec3; l: number }[];
  }[] = [];
  const half = [0, 0, 0] as [number, number, number];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = mesh.indices.slice(i, i + 3).map(vertex) as [Vec3, Vec3, Vec3];
    for (const p of [a, b, c]) for (let j = 0; j < 3; j++) half[j] = Math.max(half[j]!, Math.abs(p[j]!));
    const n = cross(sub(b, a), sub(c, a));
    const edges = (
      [
        [a, b],
        [b, c],
        [c, a],
      ] as const
    ).map(([start, end]) => {
      const d = sub(end, start);
      return { start, d, inward: cross(n, d), l: dot(d, d) };
    });
    faces.push({ a, b, c, n, edges, len: Math.hypot(...n) });
  }
  return {
    half,
    distance: (x: number, y: number, z: number) => {
      const p: Vec3 = [x, y, z];
      let nearest = Infinity,
        sum = 0;
      for (const { a, b, c, n, edges, len } of faces) {
        const u = sub(a, p),
          v = sub(b, p),
          w = sub(c, p);
        const i = Math.hypot(...u),
          j = Math.hypot(...v),
          k = Math.hypot(...w);
        const side = dot(n, u);
        sum += Math.atan2(side, i * j * k + dot(u, v) * k + dot(v, w) * i + dot(w, u) * j);
        if (Math.abs(side) >= nearest * len) continue;
        if (edges.every((e) => dot(sub(p, e.start), e.inward) >= 0)) nearest = Math.abs(side) / len;
        else
          for (const e of edges) {
            const t = Math.min(1, Math.max(0, dot(sub(p, e.start), e.d) / e.l));
            nearest = Math.min(nearest, Math.hypot(...sub(p, add(e.start, mul(e.d, t)))));
          }
      }
      return Math.abs(sum) > Math.PI ? -nearest : nearest;
    },
  };
}
