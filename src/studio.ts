import { check, record, identifier, validateScene, sceneDigest } from "./scene.js";
import type { Scene, SceneNode, Material, Mesh, Joint, Vec3 } from "./types.js";
import { authorMotion } from "./joints.js";
import { positive, finite, sub, cross } from "./geometry-core.js";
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
function projectTile(mesh: Mesh): Mesh {
  const positions: number[] = [],
    indices: number[] = [],
    uv: number[] = [],
    normals: number[] = [],
    seen = new Map<number, number>();
  const point = (i: number) => xyz(mesh.positions.slice(i * 3, i * 3 + 3));
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const tri = mesh.indices.slice(i, i + 3),
      [a, b, c] = tri.map(point) as [Vec3, Vec3, Vec3];
    const n = cross(sub(b, a), sub(c, a)).map(Math.abs),
      axis = n.indexOf(Math.max(...n));
    for (const j of tri) {
      const key = j * 3 + axis;
      if (!seen.has(key)) {
        seen.set(key, positions.length / 3);
        const p = point(j);
        positions.push(...p);
        normals.push(...mesh.normals!.slice(j * 3, j * 3 + 3));
        uv.push(p[(axis + 1) % 3]! / 0.04, p[(axis + 2) % 3]! / 0.04);
      }
      indices.push(seen.get(key)!);
    }
  }
  return { id: mesh.id, indices, positions, normals, uv };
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
  const materials: Material[] = Object.entries(doc.materials).map(([id, m]) => {
    identifier(id, "material");
    check(
      Array.isArray(m) && (m.length === 3 || (m.length >= 4 && m.length <= 5 && Array.isArray(m[3]))),
      "material",
      "invalid material " + id,
    );
    const opt = m.length === 5 ? record(m[4], id, [], ["emission", "opacity"]) : {};
    const texture = m[3]?.length ? paintTile(m[0], m[3]) : undefined;
    return {
      id,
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
      ms = 1000 * positive(j[3]),
      angle = (finite(j[4]) * Math.PI) / 180;
    check(!durationMs || durationMs === ms, "joint", "period mismatch");
    durationMs = ms;
    nodes.push({ id, parentId: null, transform: { ...identity, pivot } });
    return {
      id,
      nodeId: id,
      axis,
      kind: "hinge",
      min: -Math.abs(angle),
      max: Math.abs(angle),
      easing: "smoothstep",
      keys: [0, angle, 0, -angle, 0].map((value, k) => ({ value, timeMs: (k * ms) / 4 })),
    };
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
      const mesh = makeShape(id, row[2], density);
      triangles += mesh.indices.length / 3;
      check(triangles <= 750000, id, "scene exceeds triangle budget");
      meshes.push(mat.baseColorPng ? projectTile(mesh) : mesh);
    } catch (e) {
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
