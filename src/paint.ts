// Local paint is baked in the same RGB PNG that travels with the GLB.
// The lower half is a clean copy. An opposite face never samples the design.
import { check } from "./scene.js";
import { finite, positive, reserve, vector } from "./geometry-core.js";
import type { Vec3 } from "./types.js";

const faces = ["+x", "-x", "+y", "-y", "+z", "-z"];
const size = 256,
  gutter = 4,
  span = size - 2 * gutter;
const pixel = (v: number) => gutter + span * v;
export function direction(paint: unknown) {
  check(
    Array.isArray(paint) && paint.length >= 2 && faces.includes(paint[0]),
    "paint",
    "expected signed axis and at least one stroke",
  );
  return faces.indexOf(paint[0]);
}
export function project(positions: readonly number[], face: number) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  positions.forEach((v, i) => {
    lo[i % 3] = Math.min(lo[i % 3]!, v);
    hi[i % 3] = Math.max(hi[i % 3]!, v);
  });
  const pos = (offset: number, axis: number) => {
    const span = hi[axis]! - lo[axis]!;
    return span > 0 ? (positions[offset + axis]! - lo[axis]!) / span : 0.5;
  };
  return (offset: number, chart: number) => {
    const axis = chart === 3 ? Math.floor(face / 2) : chart;
    const u = pos(offset, axis === 0 ? 2 : 0),
      v = pos(offset, axis === 1 ? 2 : 1);
    const reverseU = chart === 3 && (face === 0 || face === 5);
    const reverseV = chart === 3 && face === 2;
    return [
      pixel(reverseU ? 1 - u : u) / size,
      (pixel(reverseV ? v : 1 - v) + (chart === 3 ? 0 : size)) / (2 * size),
    ] as const;
  };
}

export function paintAtlas(original: Uint8Array, paint: unknown, rgb: (color: unknown) => Vec3) {
  direction(paint);
  const raw = new Uint8Array(original.length * 2);
  raw.set(original);
  raw.set(original, original.length);
  const mask = new Float32Array(size * size);
  let remaining = 4000000;
  // Work scales with the covered area. A path may cross a pixel many times
  // but its opacity must be applied only once at the strongest coverage.
  const touched = new Uint32Array(mask.length);
  const strokes = paint as unknown[];
  for (let n = 1; n < strokes.length; n++) {
    const layer = strokes[n];
    check(Array.isArray(layer) && layer.length === 4, "paint", "expected color, diameter, opacity and path");
    const [color, diameter, opacity, points] = layer;
    const ink = rgb(color),
      r = (positive(diameter) * span) / 2;
    check(
      r <= span / 2 && finite(opacity) > 0 && opacity <= 1,
      "paint",
      "expected positive normalized diameter and opacity",
    );
    check(Array.isArray(points) && points.length >= 1, "paint", "expected one or more points");
    let used = 0;
    let x = 0,
      y = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      vector(p, 2);
      check(
        p.every((x: number) => x >= 0 && x <= 1),
        "paint",
        "coordinates must be normalized",
      );
      const u = pixel(p[0]),
        v = pixel(1 - p[1]);
      if (!i) {
        x = u;
        y = v;
      }
      const dx = u - x,
        dy = v - y,
        len = dx * dx + dy * dy;
      const start = (a: number, b: number) => Math.max(0, Math.floor(Math.min(a, b) - r - 1));
      const end = (a: number, b: number) => Math.min(size, Math.ceil(Math.max(a, b) + r + 1));
      const x0 = start(x, u),
        x1 = end(x, u),
        y0 = start(y, v),
        y1 = end(y, v);
      const work = (x1 - x0) * (y1 - y0);
      reserve(work, remaining);
      remaining -= work;
      for (let j = y0; j < y1; j++)
        for (let k = x0; k < x1; k++) {
          const a = k + 0.5 - x,
            b = j + 0.5 - y;
          const t = len ? Math.max(0, Math.min(1, (a * dx + b * dy) / len)) : 0;
          const alpha = Math.min(1, r + 0.5 - Math.hypot(a - t * dx, b - t * dy)) * opacity;
          const idx = j * size + k;
          if (alpha > mask[idx]!) {
            const value = Math.fround(alpha);
            if (!mask[idx] && value > 0) touched[used++] = idx;
            mask[idx] = value;
          }
        }
      x = u;
      y = v;
    }
    for (let n = 0; n < used; n++) {
      const i = touched[n]!;
      const a = mask[i]!;
      mask[i] = 0;
      const start = 3 * i + Math.floor(i / size) + 1;
      for (let k = 0; k < 3; k++) raw[start + k] = Math.round((1 - a) * raw[start + k]! + a * ink[k]!);
    }
  }
  return raw;
}
