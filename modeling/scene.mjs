import { buildDesign, buildGeometry, modifyGeometry } from "../dist/geometry.js";
import { isDeepStrictEqual as equal } from "node:util";
import { applyEdits, parseScene, validateScene } from "../dist/index.js";

export function requireThat(ok, message) {
  if (!ok) throw new Error(message);
}

export function fields(row, keys) {
  requireThat(
    row &&
      Object.getPrototypeOf(row) === Object.prototype &&
      Object.keys(row).length === keys.length &&
      keys.every((k) => Object.hasOwn(row, k)),
    "Unexpected request fields",
  );
}

function binding(scene, id) {
  const part = scene.nodes.find((n) => n.id === id);
  requireThat(part?.meshId, "Unknown drawable");
  requireThat(
    !scene.nodes.some((n) => n !== part && n.meshId === part.meshId),
    "Shared geometry requires a separate binding before editing",
  );
  return scene.meshes.find((m) => m.id === part.meshId);
}

// Validate the entire returned assembly. Only the requested mesh may enter a transaction.
// Host clip tracks are independent of a static modeling engine.
export async function propose(before, base, target, candidate) {
  validateScene(candidate);
  if (!before) return candidate;
  const mesh = binding(before, target);
  const next = binding(candidate, target);
  requireThat(mesh.id === next.id && mesh.name === next.name, "Mesh identity changed");
  requireThat(equal(before.nodes, candidate.nodes), "Binding, hierarchy or pivot changed");
  requireThat(equal(before.materials, candidate.materials), "Finish changed");
  requireThat(!candidate.clips.length || equal(before.clips, candidate.clips), "Animation changed");
  requireThat(
    equal(
      before.meshes,
      candidate.meshes.map((m) => (m === next ? mesh : m)),
    ),
    "Unrelated geometry changed",
  );
  requireThat((!mesh.normals || next.normals) && (!mesh.uv || next.uv), "Vertex attributes lost");
  requireThat(
    !equal(mesh.positions, next.positions) || !equal(mesh.indices, next.indices),
    "Geometry did not change",
  );
  const revision = await applyEdits(before, {
    base,
    edits: [{ op: "replace", table: "meshes", value: next }],
  });
  return revision.scene;
}

// A native recipe never grants execution or selects its own target.
export function geometryAdapter(options = {}) {
  const limits = structuredClone(options);
  return {
    name: "foundry-geometry",
    version: "1",
    capabilities: ["create", "revise"],
    async evaluate(bytes, { scene, target, capability }) {
      const request = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      if (capability === "create") return { scene: buildDesign(request, limits) };
      requireThat(capability === "revise" && request.version === 1, "Expected revision v1");
      const mesh = binding(scene, target);
      const rebuild = Object.hasOwn(request, "geometry");
      fields(request, ["version", rebuild ? "geometry" : "modifiers"]);
      const next = rebuild
        ? buildGeometry(request.geometry, limits)
        : modifyGeometry(mesh, request.modifiers, limits);
      requireThat(next.id === mesh.id && next.name === mesh.name, "Mesh identity changed");
      return { scene: { ...scene, meshes: scene.meshes.map(m => m === mesh ? next : m) } };
    },
  };
}

// A non-executing reference adapter for approved snapshots and local mesh edits.
export function sceneAdapter() {
  return {
    name: "foundry-scene",
    version: "1",
    capabilities: ["create", "resize"],
    async evaluate(bytes, { scene, target, capability }) {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (capability === "create") return { scene: parseScene(text) };
      const request = JSON.parse(text);
      fields(request, ["scale", "center"]);
      const { scale, center } = request;
      for (const v of [scale, center])
        requireThat(Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), "Invalid vector");
      requireThat(
        scale.every((n) => n > 0),
        "Scale must be positive",
      );
      const mesh = binding(scene, target);
      const positions = mesh.positions.map((x, i) => x * scale[i % 3] + center[i % 3] * (1 - scale[i % 3]));
      const next = { ...mesh, positions };
      if (mesh.normals) {
        const normals = mesh.normals.map((x, i) => x / scale[i % 3]);
        for (let i = 0; i < normals.length; i += 3) {
          const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
          requireThat(length > 0 && Number.isFinite(length), "Invalid normal");
          for (let k = 0; k < 3; k++) normals[i + k] /= length;
        }
        next.normals = normals;
      }
      return { scene: { ...scene, meshes: scene.meshes.map((m) => (m === mesh ? next : m)) } };
    },
  };
}
