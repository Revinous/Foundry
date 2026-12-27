import type { Surface, Budget } from "./geometry-core.js";
import { reserve } from "./geometry-core.js";

// Dual grid for smooth fields. A sign-changing lattice edge produces one
// quad. Ambiguous checkerboard faces use the existing tetrahedral extractor
// for the entire field so adjacent cells can never choose opposing diagonals.
export function surfaceNet(
  samples: Float64Array,
  nx: number,
  ny: number,
  nz: number,
  lo: number[],
  pitch: number,
  budget: Budget,
): Surface | undefined {
  const plane = nx * ny;
  const stride = [1, nx, plane];
  const offsets = [0, 1, nx, nx + 1, plane, plane + 1, plane + nx, plane + nx + 1];
  const cells = new Int32Array(samples.length);
  const points: Surface["points"] = [],
    indices: number[] = [];
  const faces = [0x0f, 0xf0, 0x33, 0xcc, 0x55, 0xaa];
  // Also reject disconnected corners, which can pinch two sheets at a vertex.
  const ambiguous = new Uint8Array(256);
  for (let mask = 1; mask < 255; mask++) {
    for (const face of faces) {
      const pattern = mask & face;
      if (pattern === (0x69 & face) || pattern === (0x96 & face)) ambiguous[mask] = 1;
    }
    if ([129, 66, 36, 24].some((pair) => mask === pair || mask === 255 - pair)) ambiguous[mask] = 1;
  }
  for (let z = 0; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        const i = z * plane + y * nx + x;
        let mask = 0;
        for (let c = 0; c < 8; c++) if (samples[i + offsets[c]!]! < 0) mask |= 1 << c;
        if (!mask || mask === 255) continue;
        if (ambiguous[mask]) return;
        let sx = 0,
          sy = 0,
          sz = 0,
          n = 0;
        for (let axis = 0; axis < 3; axis++) {
          const bit = 1 << axis;
          for (let c = 0; c < 8; c++) {
            if (c & bit || !(((mask >> c) ^ (mask >> (c + bit))) & 1)) continue;
            const a = i + offsets[c]!,
              u = samples[a]!,
              v = samples[a + stride[axis]!]!;
            const t = u / (u - v);
            sx += axis === 0 ? t : c & 1;
            sy += axis === 1 ? t : (c >> 1) & 1;
            sz += axis === 2 ? t : (c >> 2) & 1;
            n++;
          }
        }
        const id = points.length;
        cells[i] = id + 1;
        const inset = (s: number) => Math.max(0.001, Math.min(0.999, s / n));
        points.push([
          lo[0]! + (x - 0.5 + inset(sx)) * pitch,
          lo[1]! + (y - 0.5 + inset(sy)) * pitch,
          lo[2]! + (z - 0.5 + inset(sz)) * pitch,
        ]);
        for (let axis = 0; axis < 3; axis++) {
          if (!((mask ^ (mask >> (1 << axis))) & 1)) continue;
          const a = stride[(axis + 1) % 3]!,
            b = stride[(axis + 2) % 3]!;
          const j = cells[i - a]! - 1,
            k = cells[i - a - b]! - 1,
            l = cells[i - b]! - 1;
          if (!(j >= 0 && k >= 0 && l >= 0)) return;
          reserve(indices.length / 3 + 2, budget.triangles);
          if (mask & 1) indices.push(id, j, k, id, k, l);
          else indices.push(id, l, k, id, k, j);
        }
      }
  return indices.length ? { points, indices } : undefined;
}
