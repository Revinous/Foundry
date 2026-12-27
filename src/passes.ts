import { compileSampler, type Pose } from "./animation.js";
import type { Film, FilmFrame } from "./production.js";
import { check, sceneDigest } from "./scene.js";
import type { Mesh, Scene, Vec3 } from "./types.js";

/** One pinhole sample per pixel, rows from top to bottom. */
export interface FilmPasses {
  readonly revision: string;
  readonly frame: number;
  readonly width: number;
  readonly height: number;
  readonly ids: readonly (string | null)[];
  readonly mask: Uint32Array;
  readonly depth: Float32Array;
  readonly normals: Float32Array;
  readonly motion: Float32Array;
  readonly valid: Uint8Array;
}

type Part = { index: number; mesh: Mesh; visible: boolean };
type Bounds = { center: Vec3; radius: number };

function world(m: readonly number[], x: number, y: number, z: number): Vec3 {
  return [
    m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
    m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
    m[2]! * x + m[6]! * y + m[10]! * z + m[14]!,
  ];
}

// Three expands each transformed local geometry box, including hidden parts.
// This stays fixed over the cut, even for deformed meshes and travelling actors.
function restBounds(parts: Part[], pose: Pose): Bounds {
  const boxes = new Map<Mesh, Vec3[]>();
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const { index, mesh } of parts) {
    if (!boxes.has(mesh)) {
      const min = lo.map(() => Infinity),
        max = hi.map(() => -Infinity);
      mesh.positions.forEach((v, i) => {
        const k = i % 3;
        min[k] = Math.min(min[k]!, Math.fround(v));
        max[k] = Math.max(max[k]!, Math.fround(v));
      });
      boxes.set(
        mesh,
        Array.from({ length: 8 }, (_, i) => [
          (i & 1 ? min : max)[0]!,
          (i & 2 ? min : max)[1]!,
          (i & 4 ? min : max)[2]!,
        ]),
      );
    }
    for (const corner of boxes.get(mesh)!) {
      world(pose.nodes[index]!.worldMatrix, ...corner).forEach((v, k) => {
        lo[k] = Math.min(lo[k]!, v);
        hi[k] = Math.max(hi[k]!, v);
      });
    }
  }
  const radius = Math.hypot(...hi.map((v, k) => v - lo[k]!)) / 2;
  check(radius > 0 && radius < 1e30, "passes", "invalid scene radius");
  const mid = (k: number) => (lo[k]! + hi[k]!) / 2;
  return { radius, center: [mid(0), mid(1), mid(2)] };
}

function minus(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function dot(a: Vec3, b: Vec3) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function camera(frame: FilmFrame, { center, radius }: Bounds, height: number) {
  const { yaw, pitch, aim, distance, lens } = frame.camera;
  const a = (yaw * Math.PI) / 180,
    b = (pitch * Math.PI) / 180;
  const back: Vec3 = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
  const right: Vec3 = [Math.cos(a), 0, -Math.sin(a)];
  const up = cross(back, right);
  const focal = (height * lens) / 24;
  const origin = (k: number) => center[k]! + radius * (aim[k]! + distance * back[k]!);
  const eye: Vec3 = [origin(0), origin(1), origin(2)];
  const deformed = new Map(frame.pose.meshSamples?.map((m) => [m.meshId, m.positions]));
  return {
    near: 0.001 * radius,
    far: radius * (distance + Math.hypot(...aim) + 100),
    vertices({ index, mesh }: Part) {
      const node = frame.pose.nodes[index]!;
      if (node.hidden) return;
      const p = deformed.get(mesh.id) ?? mesh.positions;
      check(p.length === mesh.positions.length, "passes", "wrong deformation length");
      const result: { point: Vec3; screen: Vec3 }[] = [];
      for (let i = 0; i < p.length; i += 3) {
        const point = world(node.worldMatrix, Math.fround(p[i]!), Math.fround(p[i + 1]!), Math.fround(p[i + 2]!));
        const dir = minus(point, eye);
        const screen: Vec3 = [dot(dir, right) * focal, dot(dir, up) * focal, -dot(dir, back)];
        check(Math.max(...screen.map(Math.abs)) < 1e42, "passes", "projection overflow");
        result.push({ point, screen });
      }
      return result;
    },
  };
}

type Camera = ReturnType<typeof camera>;

// Rasterize current pixel centres. Revisit the same material points at their
// exact fractional positions in the previous frame to test history visibility.
// A rounded-pixel depth lookup would reject slanted surfaces and miss thin occluders.
function raster(parts: Part[], output: FilmPasses, now: Camera, previous?: Camera) {
  const { width, height, mask, depth, normals, motion, valid } = output;
  const n = width * height;
  const nearest = new Float64Array(n).fill(Infinity);
  const oldX = new Float64Array(n),
    oldY = new Float64Array(n),
    oldZ = new Float64Array(n);
  const heads = new Int32Array(n).fill(-1),
    next = new Int32Array(n);
  let budget = 150_000_000;

  function draw(view: Camera, history: boolean) {
    for (const part of parts) {
      if (!part.visible) continue;
      const vertices = view.vertices(part);
      if (!vertices) continue;
      const prior = history ? undefined : previous?.vertices(part);
      const indices = part.mesh.indices;
      for (let i = 0; i < indices.length; i += 3) {
        const ia = indices[i]!,
          ib = indices[i + 1]!,
          ic = indices[i + 2]!;
        const A = vertices[ia]!,
          B = vertices[ib]!,
          C = vertices[ic]!;
        const a = A.screen,
          b = B.screen,
          c = C.screen;
        const min = Math.min(a[2], b[2], c[2]);
        if (Math.max(a[2], b[2], c[2]) < view.near || min > view.far) continue;
        // Homogeneous edge functions keep perspective-correct barycentrics
        // across the near plane, including triangles with one vertex behind us.
        const u = cross(b, c),
          det = dot(a, u);
        if (det <= 0) continue;
        const v = cross(c, a),
          w = cross(a, b);
        let x0 = 0,
          y0 = 0,
          x1 = width - 1,
          y1 = height - 1;
        if (min > 0) {
          const ax = a[0] / a[2],
            bx = b[0] / b[2],
            cx = c[0] / c[2];
          const ay = a[1] / a[2],
            by = b[1] / b[2],
            cy = c[1] / c[2];
          x0 = Math.max(0, Math.floor(width / 2 + Math.min(ax, bx, cx)));
          x1 = Math.min(x1, Math.floor(width / 2 + Math.max(ax, bx, cx)));
          y0 = Math.max(0, Math.floor(height / 2 - Math.max(ay, by, cy)));
          y1 = Math.min(y1, Math.floor(height / 2 - Math.min(ay, by, cy)));
        }
        if (x0 > x1 || y0 > y1) continue;
        // The previous-frame buckets contain arbitrary subpixel positions.
        // Only clip current-frame rows, where samples are at pixel centers.
        const edges = !history && x1 - x0 >= 8 ? [u, v, w] : null;
        const normal = cross(minus(B.point, A.point), minus(C.point, A.point));
        const norm = Math.hypot(...normal);
        if (!norm) continue;
        const p = prior?.[ia]?.screen,
          q = prior?.[ib]?.screen,
          r = prior?.[ic]?.screen;
        const faced = p && q && r && dot(p, cross(q, r)) > 0;
        for (let y = y0; y <= y1; y++) {
          let left = x0, right = x1;
          if (edges) {
            const sy = height / 2 - (y + 0.5);
            for (const e of edges) {
              // Each half-plane is monotone along x. Verify the last
              // excluded center using the exact inner-loop arithmetic.
              if (!e[0]) continue;
              const cut = width / 2 - 0.5 - (e[1] * sy + e[2]) / e[0];
              if (e[0] > 0) {
                const first = Math.min(right + 1, Math.ceil(cut));
                if (first > left && e[0] * (first - 0.5 - width / 2) + e[1] * sy + e[2] < 0)
                  left = first;
              } else {
                const last = Math.max(left - 1, Math.floor(cut));
                if (last < right && e[0] * (last + 1.5 - width / 2) + e[1] * sy + e[2] < 0)
                  right = last;
              }
              if (left > right) break;
            }
          }
          budget -= Math.max(1, right - left + 1);
          check(budget >= 0, "passes", "raster work exceeded");
          for (let x = left; x <= right; x++) {
            const index = y * width + x;
            for (let j = history ? heads[index]! : index; j >= 0; j = history ? next[j]! : -1) {
              if (history && --budget < 0) throw new RangeError("Raster work exceeded");
              const sx = (history ? oldX[j]! : x + 0.5) - width / 2;
              const sy = height / 2 - (history ? oldY[j]! : y + 0.5);
              const l = u[0] * sx + u[1] * sy + u[2];
              const m = v[0] * sx + v[1] * sy + v[2];
              const h = w[0] * sx + w[1] * sy + w[2];
              if (l < 0 || m < 0 || h < 0) continue;
              const sum = l + m + h,
                z = det / sum;
              if (z < view.near || z > view.far || z >= nearest[j]!) continue;
              nearest[j] = z;
              if (history) {
                valid[j] = +(mask[j] === part.index + 1 && Math.abs(oldZ[j]! - z) <= z * 1e-8);
                continue;
              }
              depth[j] = z;
              check(depth[j]! > 0 && Number.isFinite(depth[j]), "passes", "unrepresentable depth");
              mask[j] = part.index + 1;
              for (let k = 0; k < 3; k++) normals[3 * j + k] = normal[k]! / norm;
              oldZ[j] = 0;
              if (faced) {
                const d = l * p[2] + m * q[2] + h * r[2],
                  prev = d / sum;
                if (prev < previous!.near || prev > previous!.far) continue;
                oldX[j] = width / 2 + (l * p[0] + m * q[0] + h * r[0]) / d;
                oldY[j] = height / 2 - (l * p[1] + m * q[1] + h * r[1]) / d;
                oldZ[j] = prev;
              }
            }
          }
        }
      }
    }
  }
  draw(now, false);
  if (!previous) return;
  for (let j = 0; j < n; j++) {
    if (!oldZ[j]) continue;
    const x = Math.floor(oldX[j]!),
      y = Math.floor(oldY[j]!);
    if (x < 0 || x >= width || y < 0 || y >= height) continue;
    const bucket = y * width + x;
    next[j] = heads[bucket]!;
    heads[bucket] = j;
  }
  nearest.fill(Infinity);
  draw(previous, true);
  for (let j = 0; j < n; j++)
    if (valid[j]) {
      motion[2 * j] = (j % width) + 0.5 - oldX[j]!;
      motion[2 * j + 1] = Math.floor(j / width) + 0.5 - oldY[j]!;
    }
}

/** Build reusable ungraded reference passes, bound to the evaluated film scene. */
export async function createFilmPasses(input: Scene, film: Film, width: number, height: number) {
  check(
    Number.isSafeInteger(width) &&
      Number.isSafeInteger(height) &&
      width > 0 &&
      height > 0 &&
      width * 9 === height * 16 &&
      width * height <= 3840 * 2160,
    "passes",
    "expected 16:9 up to 2160p",
  );
  const scene = structuredClone(input);
  const revision = await sceneDigest(scene);
  check(revision === film.revision, "passes", "scene revision mismatch");
  const parts: Part[] = [];
  const meshes = new Map(scene.meshes.map((m) => [m.id, m]));
  const opacity = new Map(scene.materials.map((m) => [m.id, m.opacity ?? 1]));
  // Each source buffer is retained once. Raster visits instances serially,
  // allocating only one part's current/previous vertices at a time.
  const resident = new Set<string>();
  let cost = scene.nodes.length;
  let visits = scene.nodes.length;
  scene.nodes.forEach((node, index) => {
    if (!node.meshId) return;
    const mesh = meshes.get(node.meshId)!;
    const work = (mesh.positions.length + mesh.indices.length) / 3;
    visits += work;
    if (!resident.has(mesh.id)) cost += work;
    resident.add(mesh.id);
    check(visits <= 12_000_000, "passes", "instance traversal budget exceeded");
    check(cost <= 2_000_000 && mesh.positions.length <= 1_500_000, "passes", "geometry budget exceeded");
    parts.push({ index, mesh, visible: opacity.get(node.materialId!)! > 0 });
  });
  const bounds = restBounds(parts, compileSampler(scene, null)(0));
  const ids = Object.freeze([null, ...scene.nodes.map((node) => node.id)]);
  function sample(frame: number): FilmPasses {
    const current = film.sample(frame);
    const previous = current.local > 0 ? film.sample(frame - 1) : undefined;
    for (const row of [current, previous])
      if (row) {
        check(
          row.revision === revision &&
            row.shot === current.shot &&
            row.pose.nodes.length === scene.nodes.length &&
            row.pose.nodes.every((node, i) => node.id === scene.nodes[i]!.id),
          "passes",
          "mismatched pose",
        );
      }
    const count = width * height;
    const output: FilmPasses = {
      revision,
      frame,
      width,
      height,
      ids,
      mask: new Uint32Array(count),
      depth: new Float32Array(count),
      normals: new Float32Array(3 * count),
      motion: new Float32Array(2 * count),
      valid: new Uint8Array(count),
    };
    raster(parts, output, camera(current, bounds, height), previous && camera(previous, bounds, height));
    return output;
  }
  return Object.freeze({ sample });
}
