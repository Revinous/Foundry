import { direction, project } from "./paint.js";
import { check, record, identifier, validateScene, sceneDigest } from "./scene.js";
import type { Scene, SceneNode, Material, Mesh, Joint } from "./types.js";
import { studioJoint } from "./studio-motion.js";
import { authorMotion } from "./joints.js";
import { positive, finite } from "./geometry-core.js";
import { xyz, metres, makeShape } from "./studio-shapes.js";
import { linearColor, paintTile } from "./finish.js";
import { inspectTopology } from "./geometry-sculpt.js";
export { proposeStudio, fingerprint, patchGuide, type Approval } from "./artist.js";
export { studioGuide } from "./studio-guide.js";
export { paintTile, linearColor };
const identity = {
  translation: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
  pivot: [0, 0, 0],
} as const;
function projectTile(mesh: Mesh, face?: number): Mesh {
  const p = mesh.positions,
    n = mesh.normals!;
  // Count the distinct (vertex, projection) pairs first. A chart boundary
  // duplicates a vertex, never an entire triangle or the original geometry.
  const charts = face === undefined ? 3 : 4;
  const map = face === undefined ? undefined : project(p, face);
  const seen = new Uint32Array((p.length / 3) * charts);
  let painted = false;
  const indices = new Array<number>(mesh.indices.length);
  let count = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = mesh.indices[i]! * 3,
      b = mesh.indices[i + 1]! * 3,
      c = mesh.indices[i + 2]! * 3;
    const u = p[b]! - p[a]!,
      v = p[b + 1]! - p[a + 1]!,
      w = p[b + 2]! - p[a + 2]!;
    const x = p[c]! - p[a]!,
      y = p[c + 1]! - p[a + 1]!,
      z = p[c + 2]! - p[a + 2]!;
    const nx = Math.abs(v * z - w * y),
      ny = Math.abs(w * x - u * z),
      nz = Math.abs(u * y - v * x);
    const axis = nx >= ny && nx >= nz ? 0 : ny >= nz ? 1 : 2;
    const sign = axis === 0 ? v * z - w * y : axis === 1 ? w * x - u * z : u * y - v * x;
    const chart = face === 2 * axis + Number(sign < 0) ? 3 : axis;
    painted ||= chart === 3;
    for (let j = i; j < i + 3; j++) {
      const key = mesh.indices[j]! * charts + chart;
      if (!seen[key]) seen[key] = ++count;
      indices[j] = seen[key]! - 1;
    }
  }
  check(face === undefined || painted, mesh.id, "paint has no matching face");
  const positions = new Array<number>(3 * count),
    normals = new Array<number>(3 * count),
    uv = new Array<number>(2 * count);
  for (let key = 0; key < seen.length; key++) {
    if (!seen[key]) continue;
    const axis = key % charts,
      offset = 3 * ((key - axis) / charts),
      id = seen[key]! - 1;
    for (let i = 0; i < 3; i++) {
      positions[3 * id + i] = p[offset + i]!;
      normals[3 * id + i] = n[offset + i]!;
    }
    if (map) {
      [uv[2 * id], uv[2 * id + 1]] = map(offset, axis);
      continue;
    }
    uv[2 * id] = p[offset + ((axis + 1) % 3)]! / 0.04;
    uv[2 * id + 1] = p[offset + ((axis + 2) % 3)]! / 0.04;
  }
  return { id: mesh.id, indices, positions, normals, uv };
}
const fold = "solidify: thickness collapsed or face folded";

// Probe only independent bicubic control nets after the first folded panel.
// Never compile unrelated assemblies, materials or rigging a second time.
function foldedPanels(parts: readonly unknown[], first: string, density: number, remaining: number) {
  const ids = [first];
  const message = () => "Folded panels " + JSON.stringify(ids);
  for (const row of parts) {
    if (
      !Array.isArray(row) ||
      row[0] === first ||
      typeof row[0] !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(row[0])
    )
      continue;
    const shape = row[2]?.[0] === "stack" ? row[2][1] : row[2];
    if (!Array.isArray(shape) || shape[0] !== "patch" || !Array.isArray(shape[2]) || shape[2].length !== 2)
      continue;
    const [a, b] = shape[2];
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 3 || b < 3) continue;
    const u = Math.max(3, Math.round(a * density)),
      v = Math.max(3, Math.round(b * density));
    const cost = 4 * (u * v + u + v);
    if (cost > remaining) continue;
    remaining -= cost;
    try {
      makeShape(row[0], shape, density);
    } catch (e) {
      if (!(e instanceof Error) || e.message !== fold) continue;
      ids.push(row[0]);
      if (message().length > 280) {
        ids.pop();
        break;
      }
    }
  }
  return ids.length > 1 ? message() : undefined;
}

export function compileStudio(document: unknown, density = 1): Scene {
  check(Number.isFinite(density) && density > 0 && density <= 1, "density", "use a fraction in (0,1]");
  const doc = record(document, "design", ["version", "materials", "parts", "joints"]);
  const { parts, joints } = doc;
  check(
    doc.version === 1 &&
      Array.isArray(parts) &&
      parts.length > 0 &&
      parts.length <= 512 &&
      Array.isArray(joints) &&
      joints.length <= 64,
    "studio",
    "expected a bounded v1 document",
  );
  check(
    doc.materials &&
      typeof doc.materials === "object" &&
      !Array.isArray(doc.materials) &&
      Object.keys(doc.materials).length <= 64,
    "materials",
    "invalid palette",
  );
  const paintSides = new Map<string, number>();
  const materials: Material[] = Object.entries(doc.materials).map(([id, m]) => {
    identifier(id, "material");
    check(
      Array.isArray(m) && (m.length === 3 || (m.length >= 4 && m.length <= 5 && Array.isArray(m[3]))),
      "material",
      "invalid material " + id,
    );
    const opt =
      m.length === 5
        ? record(
            m[4],
            id,
            [],
            [
              "pattern",
              "paint",
              "emission",
              "opacity",
              "emissionStrength",
              "transmission",
              "anisotropy",
              "clearcoat",
              "clearcoatRoughness",
            ],
          )
        : {};
    if (opt.paint !== undefined) paintSides.set(id, direction(opt.paint));
    const texture =
      m[3]?.length || opt.pattern !== undefined || opt.paint !== undefined
        ? paintTile(m[0], m[3], 40, opt.pattern, opt.paint)
        : undefined;
    return {
      id,
      ...Object.fromEntries(
        ["emissionStrength", "transmission", "anisotropy", "clearcoat", "clearcoatRoughness"]
          .filter((k) => opt[k] !== undefined)
          .map((k) => [k, finite(opt[k] as number)]),
      ),
      ...(opt.emission !== undefined ? { emission: linearColor(opt.emission) } : {}),
      ...(opt.opacity !== undefined ? { opacity: finite(opt.opacity as number) } : {}),
      baseColor: texture ? [1, 1, 1] : linearColor(m[0]),
      metallic: finite(m[1]),
      roughness: finite(m[2]),
      ...(texture ? { baseColorPng: texture } : {}),
    };
  });
  const nodes: SceneNode[] = [],
    meshes: Mesh[] = [];
  let durationMs = 0;
  const hinges: Joint[] = joints.map((j) => {
    check(Array.isArray(j) && j.length === 5, "joint", "invalid joint");
    const id = identifier(j[0], "joint"),
      pivot = metres(xyz(j[1])),
      axis = xyz(j[2]),
      ms = 1000 * positive(j[3]);
    check(!durationMs || durationMs === ms, "joint", "period mismatch");
    durationMs = ms;
    nodes.push({ id, parentId: null, transform: { ...identity, pivot } });
    return studioJoint(id, axis, ms, j[4]);
  });
  let triangles = 0;
  for (const row of parts) {
    check(
      Array.isArray(row) && (row.length === 3 || row.length === 4),
      "part",
      "expected id, finish, shape and optional joint",
    );
    const id = identifier(row[0], "part"),
      materialId = identifier(row[1], "material"),
      mat = materials.find((m) => m.id === materialId);
    check(mat, id, "unknown material");
    const parentId = row.length === 4 ? identifier(row[3], "joint") : null;
    check(!parentId || hinges.some((h) => h.nodeId === parentId), id, "unknown joint");
    try {
      const mesh = makeShape(id, row[2], density, (ref) => {
        const target = meshes.find((m) => m.id === ref);
        check(
          target && nodes.some((n) => n.meshId === ref && n.parentId === parentId),
          id,
          "shrinkwrap needs an earlier part on the same joint",
        );
        return target;
      });
      triangles += mesh.indices.length / 3;
      check(triangles <= 750000, id, "scene exceeds triangle budget");
      meshes.push(mat.baseColorPng || mat.anisotropy ? projectTile(mesh, paintSides.get(materialId)) : mesh);
    } catch (e) {
      const base = row[2]?.[0] === "stack" ? row[2][1] : row[2];
      if (base?.[0] === "patch" && e instanceof Error && e.message === fold) {
        const grouped = foldedPanels(parts, id, density, 750000 - triangles);
        if (grouped) throw new Error(grouped);
      }
      throw new Error(id + ": " + (e as Error).message);
    }
    nodes.push({ id, materialId, meshId: id, parentId, transform: identity });
  }
  const scene = validateScene({ version: 1, units: "m", up: "Y", materials, nodes, meshes, clips: [] });
  if (!hinges.length) return scene;
  const clip = authorMotion(scene, {
    id: "rock",
    durationMs,
    loop: true,
    motion: {
      version: 1,
      driver: "timeline",
      fixed: nodes.filter((n) => n.meshId && !n.parentId).map((n) => n.id),
      joints: hinges,
    },
  });
  return validateScene({ ...scene, clips: [clip] });
}
export async function inspectStudio(scene: Scene) {
  const digest = await sceneDigest(scene);
  return {
    digest,
    components: scene.nodes.map((n) => {
      const mesh = scene.meshes.find((m) => m.id === n.meshId);
      if (!mesh) return { id: n.id, pivot: n.transform.pivot };
      const min = [Infinity, Infinity, Infinity],
        max = min.map((v) => -v);
      mesh.positions.forEach((v, i) => {
        min[i % 3] = Math.min(min[i % 3]!, v);
        max[i % 3] = Math.max(max[i % 3]!, v);
      });
      return {
        id: n.id,
        parent: n.parentId,
        material: n.materialId,
        localBoundsMetres: { min, max },
        topology: inspectTopology(mesh),
      };
    }),
  };
}
