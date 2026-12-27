import { anterior } from "./scan-cornea.mjs";
import { radius } from "./eyes.mjs";
import { mix } from "./surface.mjs";

// Intersect a vertical slice through the actual posed skin with the
// registered anterior shell. Measurements are head-local millimetres.
export function ocularSurface({ apex: [cx, cy, z] }, x, y) {
  const r = Math.hypot(x - cx, y - cy);
  if (r >= radius) throw Error("Contact outside globe");
  const sclera = Math.sqrt(radius * radius - r * r) - radius;
  return z + (r < 6.44 ? Math.max(sclera, anterior(r)) : sclera);
}

function skinSlice(head, e) {
  const { positions: p, indices: t } = head;
  const [cx, cy, front] = e.apex;
  const outside = (a, b, c, axis, center, span) => {
    const u = p[a + axis] * 1000,
      v = p[b + axis] * 1000,
      w = p[c + axis] * 1000;
    return Math.min(u, v, w) > center + span || Math.max(u, v, w) < center - span;
  };
  const triangles = [];
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3,
      b = t[i + 1] * 3,
      c = t[i + 2] * 3;
    // Cull only when an entire face lies outside the slice volume.
    // A long triangle may cross the lid even if its first vertex is distant.
    if (outside(a, b, c, 0, cx, 24) || outside(a, b, c, 1, cy, 19) || outside(a, b, c, 2, front, 20))
      continue;
    const x = p[a] * 1000,
      y = p[a + 1] * 1000,
      z = p[a + 2] * 1000;
    const dx = p[b] * 1000 - x,
      dy = p[b + 1] * 1000 - y,
      ex = p[c] * 1000 - x,
      ey = p[c + 1] * 1000 - y;
    const det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-10) continue;
    triangles.push({
      x,
      y,
      z,
      dx,
      dy,
      ex,
      ey,
      det,
      dz: p[b + 2] * 1000 - z,
      ez: p[c + 2] * 1000 - z,
      lo: x + Math.min(0, dx, ex),
      hi: x + Math.max(0, dx, ex),
    });
  }
  return (x) => {
    const strip = triangles.filter((tr) => tr.lo <= x && x <= tr.hi);
    return (y) => {
      let highest = -Infinity;
      for (const a of strip) {
        const u = ((x - a.x) * a.ey - (y - a.y) * a.ex) / a.det;
        const v = ((y - a.y) * a.dx - (x - a.x) * a.dy) / a.det;
        if (u >= -1e-7 && v >= -1e-7 && u + v <= 1.0000001)
          highest = Math.max(highest, a.z + u * a.dz + v * a.ez);
      }
      if (!Number.isFinite(highest)) throw Error("Missing registered lid");
      return highest;
    };
  };
}

export function traceLids(head, e, steps = 80) {
  const slice = skinSlice(head, e);
  const rows = [];
  for (let i = 0; i <= steps; i++) {
    const t = 0.145 + (0.71 * i) / steps;
    const x = mix(e.innerX, e.outerX, t),
      mid = mix(e.innerY, e.outerY, t);
    const height = slice(x);
    const gap = (y) => height(y) - ocularSurface(e, x, y);
    if (gap(mid) >= 0) throw Error("Closed or unsupported eye opening");
    const ends = [];
    for (const upper of [false, true]) {
      let inside = mid,
        outside = mid + (upper ? e.upper + 2 : -e.lower - 2);
      if (gap(outside) <= 0) throw Error("Lid does not meet globe");
      for (let step = 0; step < 18; step++) {
        const y = (inside + outside) * 0.5;
        if (gap(y) < 0) inside = y;
        else outside = y;
      }
      const y = (inside + outside) / 2;
      ends.push({ x, y, z: ocularSurface(e, x, y), error: Math.abs(gap(y)) });
    }
    rows.push(ends);
  }
  const maxErrorMm = Math.max(...rows.flat().map((p) => p.error));
  if (maxErrorMm > 0.03) throw Error("Unstable lid junction");
  return { rows, maxErrorMm };
}

// An open optically thin meniscus tapering onto the globe, with a small
// elevation at the lid. No opaque highlight or painted reflection.
export function tearRibbons(surface, e, trace, sign, wetMm, margin) {
  const steps = trace.rows.length - 1;
  for (const upper of [false, true]) {
    const direction = upper ? -1 : 1;
    const width = (u) =>
      wetMm *
      (0.12 + 0.88 * Math.sin(u * Math.PI) ** 0.6) *
      (upper ? 0.64 : 1) *
      (margin ? 1 + 0.19 * Math.cos(u * 9 + sign) + 0.07 * Math.sin(27 * u + sign) + 0.16 * (1 - u) : 1);
    if (margin) {
      // The wet rim is a shallow tissue lip beneath the clear film. Its
      // outer edge intersects the lid while the inner edge meets the globe.
      margin.patch(
        steps,
        8,
        (u, v) => {
          const p = trace.rows[Math.round(u * steps)][+upper];
          const size = width(u);
          const y = p.y + direction * size * (v * 1.65 - 0.62);
          const z =
            ocularSurface(e, p.x, y) + size * (0.68 * (1 - v) ** 2 + 0.18 * Math.sin(Math.PI * v) - 0.04);
          return [p.x, y, z];
        },
        { flip: sign * direction < 0 },
      );
    }
    surface.patch(
      steps,
      6,
      (u, v) => {
        const p = trace.rows[Math.round(u * steps)][+upper];
        const size = width(u);
        const y = p.y + direction * size * (v * 1.75 - 0.09);
        const z = ocularSurface(e, p.x, y) + size * (0.035 + 1.08 * (1 - v) ** 2);
        return [p.x, y, z];
      },
      { flip: sign * direction < 0 },
    );
  }
}
