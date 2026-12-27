import { encodeLayers } from "./material-layers.js";
import { validateScene, check, canonicalJSON } from "./scene.js";
import type { Scene } from "./types.js";
import { run, Writer, unitNormals } from "./glb-binary.js";

function identity(item: { id: string; name?: string }, fields = {}) {
  return {
    name: item.name ?? item.id,
    extras: {
      foundry: {
        id: item.id,
        ...(item.name === undefined ? {} : { named: true }),
        ...fields,
      },
    },
  };
}

type Row = Record<string, unknown>;
const optional = (list: unknown[]) => (list.length ? list : undefined);
const indices = (items: readonly { id: string }[]) => new Map(items.map(({ id }, i) => [id, i]));

/** Produce a portable derivative. The editable master is never rewritten. */
export function exportGLB(input: Scene) {
  return run((report) => {
    const scene = validateScene(input);
    check(scene.nodes.length, "nodes", "empty scene");
    const w = new Writer(report);
    const images: Row[] = [];
    const used = new Set<string>();
    const materials = scene.materials.map((m) => {
      let baseColorTexture;
      if (m.baseColorPng) {
        const bufferView = w.append(Uint8Array.from(m.baseColorPng));
        baseColorTexture = { index: images.push({ bufferView, mimeType: "image/png" }) - 1 };
      }
      return {
        ...identity(m),
        extensions: encodeLayers(m, used),
        ...(m.opacity!==undefined?{alphaMode:"BLEND"}:{}),
        ...(m.emission?{emissiveFactor:m.emission}:{}),
        pbrMetallicRoughness: {
          baseColorFactor: [...m.baseColor, m.opacity??1],
          metallicFactor: m.metallic,
          roughnessFactor: m.roughness,
          baseColorTexture,
        },
      };
    });

    // glTF binds materials to primitives, Foundry binds them per instance.
    // Distinct bindings share accessors. Keep the first binding in scene order.
    const meshIds = indices(scene.meshes),
      materialIds = indices(scene.materials);
    const uses = scene.meshes.map(() => new Map<string, number>());
    for (const n of scene.nodes) if (n.meshId) uses[meshIds.get(n.meshId)!]!.set(n.materialId!, -1);
    const meshes: Row[] = new Array(scene.meshes.length);
    scene.meshes.forEach((mesh, i) => {
      const p = "meshes." + mesh.id;
      const attributes: Row = { POSITION: w.write(mesh.positions, 3, p + ".positions", "position") };
      if (mesh.normals) {
        unitNormals(mesh.normals, p + ".normals");
        attributes.NORMAL = w.write(mesh.normals, 3, p + ".normals", "attribute");
      }
      if (mesh.uv) attributes.TEXCOORD_0 = w.write(mesh.uv, 2, p + ".uv", "attribute");
      const indices = w.write(mesh.indices, 1, p + ".indices", "index");
      const bindings = uses[i]!;
      if (!bindings.size) bindings.set("", -1);
      for (const id of bindings.keys()) {
        const index = meshes[i] ? meshes.length : i;
        bindings.set(id, index);
        meshes[index] = {
          ...identity(mesh),
          primitives: [{ attributes, indices, material: materialIds.get(id) }],
        };
      }
    });

    const nodeIds = indices(scene.nodes);
    const children = scene.nodes.map(() => [] as number[]);
    const roots: number[] = [];
    scene.nodes.forEach((n, i) =>
      (n.parentId === null ? roots : children[nodeIds.get(n.parentId)!]!).push(i),
    );
    const joints = scene.nodes.map((_, i) => i);
    const nodes: Row[] = new Array(scene.nodes.length);
    scene.nodes.forEach((n, i) => {
      const { translation, rotation, scale, pivot } = n.transform;
      const mesh = n.meshId ? uses[meshIds.get(n.meshId)!]!.get(n.materialId!) : undefined;
      const body = { mesh, children: optional(children[i]!) };
      if (!pivot.some(Boolean)) {
        nodes[i] = { ...identity(n), translation, rotation, scale, ...body };
        return;
      }
      // T(t) T(p) R S T(-p). Independent viewers see a normal joint hierarchy.
      const joint = nodes.length;
      joints[i] = joint;
      nodes[i] = { ...identity(n, { pivot: true }), translation, children: [joint] };
      nodes.push(
        { translation: pivot, rotation, scale, children: [joint + 1], extras: { foundry: { joint: n.id } } },
        { translation: pivot.map((x) => -x), ...body, extras: { foundry: { offset: n.id } } },
      );
    });

    const animations = scene.clips.map((clip) => {
      const path = "clips." + clip.id;
      check(!clip.meshSamples, path, "vertex caches require an editable scene or film project");
      check(clip.tracks.length, path, "empty clip");
      const samplers: Row[] = [];
      const needsHold = clip.tracks.every((t) => t.keys.at(-1)!.timeMs < clip.durationMs);
      const channels = clip.tracks.map((track, sampler) => {
        const p = path + "." + track.nodeId + "." + track.channel;
        const index = nodeIds.get(track.nodeId)!;
        const gate = track.channel === "visibility";
        if (gate) {
          report.push({ path: p, detail: "GLB players use stepped zero/unit scale for visibility." });
        }
        const timeMs = track.keys.map((k) => k.timeMs);
        const values: number[] = [];
        for (const key of track.keys) {
          if (typeof key.value === "boolean") {
            const n = Number(key.value);
            values.push(n, n, n);
            continue;
          }
          if (track.channel === "scale")
            check(
              key.value.every((x) => Math.fround(x) > 0),
              p,
              "scale underflow",
            );
          values.push(...key.value);
        }
        // Other players infer duration from the longest sampler.
        const hold = needsHold && sampler === 0;
        if (hold) {
          timeMs.push(clip.durationMs);
          values.push(...values.slice(track.channel === "rotation" ? -4 : -3));
        }
        const input = w.write(
          timeMs.map((t) => t / 1000),
          1,
          p + ".seconds",
          "time",
        );
        const output = w.write(values, track.channel === "rotation" ? 4 : 3, p, "key");
        samplers.push({
          input,
          output,
          interpolation: track.interpolation.toUpperCase(),
          extras: { foundry: { timeMs, ...(hold ? { hold } : {}), ...(gate ? { visibility: true } : {}) } },
        });
        const node = track.channel === "translation" ? index : joints[index]!;
        return { sampler, target: { node, path: gate ? "scale" : track.channel } };
      });
      if (clip.motion)
        report.push({
          path,
          detail:
            "Editable joints and event bindings use Foundry metadata. Other viewers play baked channels.",
        });
      report.push({ path, detail: "Loop and exact milliseconds use Foundry metadata." });
      return {
        ...identity(clip, {
          durationMs: clip.durationMs,
          loop: clip.loop,
          ...(clip.motion ? { motion: JSON.parse(canonicalJSON(clip.motion)) } : {}),
        }),
        channels,
        samplers,
      };
    });
    const bytes = w.finish({
      asset: { version: "2.0", generator: "Foundry" },
      extensionsUsed: optional([...used]),
      scene: 0,
      scenes: [{ nodes: roots }],
      nodes,
      meshes: optional(meshes),
      materials: optional(materials),
      animations: optional(animations),
      images: optional(images),
      textures: optional(images.map((_, source) => ({ source }))),
    });
    const identities = {
      nodes: scene.nodes.map(({ id }, index) => ({ id, index, joint: joints[index]! })),
      meshes: scene.meshes.map(({ id }, i) => ({ id, indices: [...uses[i]!.values()] })),
      materials: scene.materials.map(({ id }, index) => ({ id, index })),
      clips: scene.clips.map(({ id }, index) => ({ id, index })),
    };
    return { bytes, identities, report };
  });
}
