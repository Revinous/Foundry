import { compileSampler, meshCurve, type Pose } from "./animation.js";
import { actorClock, travelTrack, type ActorClock, type TravelKey } from "./actor-clock.js";
export type { ActorClock, TravelKey } from "./actor-clock.js";
import { canonicalJSON, check, identifier, record, sceneDigest, validateScene } from "./scene.js";
import type { Material, Mesh, MeshSamples, Scene, SceneNode, Track, Transform } from "./types.js";

export interface AssemblyAsset {
  id: string;
  /** A caller-supplied attribution or archive reference. Never opened as a path. */
  provenance: string;
  source: Scene;
  /** Optional complete mesh sets keyed by source mesh ID. */
  proxy?: readonly Mesh[];
  render?: readonly Mesh[];
}
export interface VisibilityKey { timeMs: number; visible: boolean }
export interface AssemblyCollection { id: string; visibility?: readonly VisibilityKey[] }
export interface AssemblyInstance extends AssemblyCollection {
  parentId?: string;
  assetId?: string;
  collection?: string;
  transform?: Partial<Transform>;
  clip?: string;
  clock?: ActorClock;
  travel?: readonly TravelKey[];
  overrides?: readonly (Partial<Material> & { id: string })[];
}
export interface AssemblyDraft {
  assets: readonly AssemblyAsset[];
  instances: readonly AssemblyInstance[];
  collections?: readonly AssemblyCollection[];
  /** With independent clocks defaults to the longest selected source duration. */
  durationMs?: number;
}
type Detail = "source" | "proxy" | "render";
interface Entry {
  id: string;
  provenance: string;
  source: string;
  proxy: string | null;
  render: string | null;
}
interface Update {
  base: string;
  next: string;
  assetId: string;
  affected: string[];
  before: Entry;
  after: Entry;
}
export interface Assembly {
  readonly revision: string;
  readonly catalog: Entry[];
  readonly paths: { id: string; path: string; root: string; nodes: Record<string, string> }[];
  scene(detail?: Detail): Scene;
  sample(timeMs: number): Pose;
  actorTime(id: string, stageTimeMs: number): number;
  save(): string;
  draft(): AssemblyDraft;
  previewUpdate(asset: AssemblyAsset): Promise<Update>;
  applyUpdate(asset: AssemblyAsset, approval: Update): Promise<Assembly>;
}

function index<T extends { id: string }>(rows: readonly T[], path: string) {
  const result = new Map<string, T>();
  check(Array.isArray(rows), path, "expected list");
  for (const item of rows) {
    const id = identifier(item?.id, path);
    check(!result.has(id), path, "duplicate ID " + id);
    result.set(id, item);
  }
  return result;
}
async function hash(value: unknown) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalJSON(value)));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
function inspect(asset: AssemblyAsset) {
  const { id, source, provenance } = asset;
  record(asset, id, ["id", "provenance", "source"], ["proxy", "render"]);
  check(typeof provenance === "string" && provenance.trim(), id, "missing provenance");
  validateScene(source);
  const meshes = index(source.meshes, id);
  for (const detail of ["proxy", "render"] as const) {
    const variant = asset[detail];
    if (variant === undefined) continue;
    validateScene({ ...source, meshes: variant });
    check(variant.length === meshes.size && variant.every(m => meshes.has(m.id)), id, "mesh ID mismatch");
  }
}
function keepTextures(before: Scene, after: Scene) {
  const bindings = new Map(after.nodes.map(n => [n.id, n.materialId]));
  const materials = index(after.materials, "materials");
  const painted = new Set(before.materials.filter(m => m.baseColorPng).map(m => m.id));
  for (const id of painted) check(materials.get(id)?.baseColorPng, id, "update drops a texture");
  for (const node of before.nodes) {
    if (node.materialId && painted.has(node.materialId))
      check(bindings.get(node.id) === node.materialId, node.id, "update detaches a texture");
  }
}

// Length prefix prevents e.g. a.b/c and a/b.c from sharing an evaluated ID.
const scoped = (owner: string, local: string) => owner.length + "." + owner + "." + local;
const identity: Transform = { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1], pivot: [0, 0, 0] };

function compile(draft: AssemblyDraft) {
  const assets = index(draft.assets, "assets");
  const instances = index(draft.instances, "instances");
  const groups = index(draft.collections === undefined ? [] : draft.collections, "collections");
  const nodes: SceneNode[] = [], materials: Material[] = [], tracks: Track[] = [];
  const meshes: Record<Detail, Mesh[]> = { source: [], proxy: [], render: [] };
  const used = new Set<string>();
  const samples: MeshSamples[] = [];
  let durationMs = draft.durationMs, loop: boolean | undefined;
  const independent = draft.instances.some(i => i.clock !== undefined || i.travel !== undefined);
  const clocks = new Map<string, (timeMs:number) => number>();
  const budget = { remaining: 250_000 };
  let lastVisibility = 0;
  if (draft.durationMs !== undefined)
    check(Number.isFinite(draft.durationMs) && draft.durationMs > 0, "durationMs", "expected positive duration");
  function visibility(target: AssemblyCollection) {
    if (target.visibility === undefined) return [];
    check(Array.isArray(target.visibility) && target.visibility.length, target.id, "empty visibility track");
    let previous = -1;
    for (const k of target.visibility) {
      record(k, target.id, ["timeMs", "visible"]);
      check(Number.isFinite(k.timeMs) && k.timeMs >= 0 && k.timeMs > previous &&
        typeof k.visible === "boolean", target.id, "invalid visibility key");
      previous = k.timeMs;
    }
    lastVisibility = Math.max(lastVisibility, previous);
    return target.visibility;
  }
  for (const group of groups.values()) {
    record(group, group.id, ["id"], ["visibility"]);
    visibility(group);
  }
  for (const asset of assets.values()) inspect(asset);
  if (independent && durationMs === undefined) {
    for (const i of instances.values()) {
      const clip = assets.get(i.assetId ?? "")?.source.clips.find(c => c.id === i.clip);
      if (clip) durationMs = Math.max(durationMs ?? 0, clip.durationMs);
    }
  }
  const paths = draft.instances.map(instance => {
    const { id, assetId, parentId, collection, clip, overrides = [] } = instance;
    record(instance, id, ["id"], ["assetId", "parentId", "transform", "clip", "collection", "visibility", "overrides", "clock", "travel"]);
    check(instance.clock === undefined || clip !== undefined, id, "clock requires an animated clip");
    if (parentId !== undefined) check(instances.has(parentId), id, "unknown parent");
    if (collection !== undefined) check(groups.has(collection), id, "unknown collection");
    if (instance.transform !== undefined)
      record(instance.transform, id, [], ["translation", "pivot", "scale", "rotation"]);
    const root = "instance." + id, gate = "gate." + id;
    nodes.push({ id: gate, parentId: parentId ? "instance." + parentId : null, transform: structuredClone(identity) },
      { id: root, parentId: gate, transform: structuredClone({ ...identity, ...instance.transform }) });
    if (instance.travel !== undefined)
      tracks.push(travelTrack(root, instance.travel, instance.transform?.translation ?? identity.translation, durationMs));

    // Parent gates propagate in the ordinary pose sampler. Combine the two local step clocks once.
    const local = visibility(instance);
    const shared = collection ? groups.get(collection)!.visibility ?? [] : [];
    if (local.length || shared.length) {
      const a = new Map(local.map(k => [k.timeMs, k.visible]));
      const b = new Map(shared.map(k => [k.timeMs, k.visible]));
      const times = new Set([0, ...a.keys(), ...b.keys()]);
      let x = true, y = true;
      const keys = [...times].sort((s, t) => s - t).map(timeMs => {
        x = a.get(timeMs) ?? x;
        y = b.get(timeMs) ?? y;
        return { timeMs, value: x && y };
      });
      tracks.push({ channel: "visibility", nodeId: gate, interpolation: "step", keys });
    }
    const path = { id, path: "", root, nodes: {} as Record<string, string> };
    if (assetId === undefined) {
      check(clip === undefined && instance.overrides === undefined, id, "group needs an asset to bind");
      return path;
    }
    const asset = assets.get(assetId);
    check(asset, id, "unknown asset");
    const { source } = asset;
    if (!used.has(assetId)) {
      used.add(assetId);
      for (const detail of ["source", "proxy", "render"] as const) {
        const list = detail === "source" ? source.meshes : asset[detail] ?? source.meshes;
        for (const m of list) meshes[detail].push({ ...m, id: scoped(assetId, m.id) });
      }
      for (const m of source.materials) materials.push({ ...m, id: scoped(assetId, m.id) });
    }
    const patches = index(overrides, id);
    for (const [materialId, patch] of patches) {
      const original = source.materials.find(m => m.id === materialId);
      check(original && source.nodes.some(n => n.materialId === materialId), id, "unbound override " + materialId);
      materials.push({ ...structuredClone(original), ...patch, id: "override." + scoped(id, materialId) });
    }
    // Deformation belongs to a performance. A retimed actor cannot write a sibling's geometry.
    const deformed = new Map<string,string>();
    const motion = clip === undefined ? undefined : source.clips.find(c => c.id === clip);
    for (const {meshId} of motion?.meshSamples ?? []) {
      const mapped = "deformed." + scoped(id, meshId);
      deformed.set(meshId, mapped);
      const m = source.meshes.find(mesh => mesh.id === meshId)!;
      for (const detail of ["source", "render", "proxy"] as const) {
        const other = detail === "source" ? undefined : asset[detail]?.find(row => row.id === meshId);
        check(!other || canonicalJSON(other) === canonicalJSON(m), id, "deformation needs the original mesh");
        meshes[detail].push({ ...m, id:mapped });
      }
    }
    for (const n of source.nodes) {
      const nodeId = scoped(id, n.id);
      path.nodes[n.id] = nodeId;
      nodes.push({ ...structuredClone(n), id: nodeId, parentId: n.parentId ? scoped(id, n.parentId) : root,
        ...(n.meshId && n.materialId ? { meshId: deformed.get(n.meshId) ?? scoped(assetId, n.meshId),
          materialId: patches.has(n.materialId) ? "override." + scoped(id, n.materialId)
            : scoped(assetId, n.materialId) } : {}) });
    }
    if (clip !== undefined) {

      check(motion, id, "unknown actor clip");

      durationMs ??= motion.durationMs;
      loop ??= independent ? false : motion.loop;
      check(independent || durationMs === motion.durationMs && loop === motion.loop, id, "incompatible actor clock");
      const clock = independent ? actorClock(id, motion, durationMs, instance.clock ?? {}, budget) : null;
      clocks.set(id, clock?.sourceTime ?? (time => time));
      for (const cache of motion.meshSamples ?? []) {
        const meshId = deformed.get(cache.meshId)!;
        if (!clock) {
          samples.push({ ...cache, meshId });
          continue;
        }
        // Project cache knot times with the same piecewise map as a linear channel.
        // The dummy channel only carries knot times, values come from the real sampler.
        const knots = clock.bake({ channel:"translation", interpolation:"linear", nodeId:root,
          keys:cache.timesMs.map(timeMs => ({timeMs,value:[0,0,0]})) });
        const timesMs = knots.keys.map(k => k.timeMs);
        const first = cache.positions[0]!, last = cache.positions.at(-1)!;
        check(!motion.loop || first.every((x,i) => x===last[i]), id, "looping deformations must close for retiming");
        const values = meshCurve(cache);
        samples.push({ meshId, timesMs, positions:timesMs.map(t=>values(clock.sourceTime(t))) });
      }
      for (const t of motion.tracks)
        tracks.push({ ...(clock ? clock.bake(t) : structuredClone(t)), nodeId: scoped(id, t.nodeId) });
    }
    return path;
  });
  check(used.size && nodes.some(n => n.meshId), "instances", "no renderable asset");
  if (tracks.length)
    check(durationMs && lastVisibility <= durationMs,
      "durationMs", "visibility must fit the stage or actor clock");
  const clips = tracks.length || samples.length ? [{
    id: "assembly", durationMs: durationMs!, loop: loop ?? false, tracks,
    ...(samples.length ? { meshSamples:samples } : {}),
  }] : [];
  const evaluate = (detail: Detail): Scene => {
    check(detail === "render" || detail === "proxy" || detail === "source", "detail", "unknown mesh set");
    return { version: 1, units: "m", up: "Y", meshes: meshes[detail], materials, nodes, clips };
  };
  // Validate even dormant variants and overrides before allowing any renderer to see a scene.
  const sample = compileSampler(evaluate("render"), clips[0]?.id ?? null);
  if (draft.assets.some(a => a.render)) validateScene(evaluate("source"));
  if (draft.assets.some(a => a.proxy || a.render)) validateScene(evaluate("proxy"));
  // validateScene has already ruled out parent cycles.
  for (const item of paths) {
    const ids = [item.id];
    let parent = instances.get(item.id)!.parentId;
    while (parent) { ids.push(parent); parent = instances.get(parent)!.parentId; }
    item.path = ids.reverse().join("/");
  }
  function actorTime(id:string, stageTimeMs:number) {
    check(instances.has(id) && Number.isFinite(stageTimeMs), id, "unknown actor or invalid time");
    return clocks.get(id)?.(stageTimeMs) ?? 0;
  }
  return { paths, evaluate, sample, actorTime };
}

/** Snapshot all caller data before any asynchronous digest operation. */
export async function createAssembly(input: AssemblyDraft | string): Promise<Assembly> {
  const data = typeof input === "string" ? JSON.parse(input) : structuredClone(input);
  const saved = data && Object.hasOwn(data, "format")
    ? record(data, "assembly", ["format", "revision", "draft"]) : null;
  const draft = record(saved ? saved.draft : data, "draft", ["assets", "instances"],
    ["collections", "durationMs"]) as unknown as AssemblyDraft;
  const runtime = compile(draft);
  const catalog = await Promise.all(draft.assets.map(async a => ({
    id: a.id, provenance: a.provenance, source: await sceneDigest(a.source),
    proxy: a.proxy ? await hash(a.proxy) : null, render: a.render ? await hash(a.render) : null,
  })));
  const revision = await hash({ ...draft, assets: catalog });
  if (saved) check(saved.format === "foundry-assembly-1" && revision === saved.revision,
    "assembly", "wrong version or stale assembly");

  async function propose(input: AssemblyAsset) {
    const asset = structuredClone(input);
    inspect(asset);
    const i = draft.assets.findIndex(a => a.id === asset.id);
    check(i >= 0, "update", "unknown asset");
    keepTextures(draft.assets[i]!.source, asset.source);
    const assets = [...draft.assets];
    assets[i] = asset;
    const next = await createAssembly({ ...draft, assets });
    const affected = draft.instances.filter(x => x.assetId === asset.id).map(x => x.id).sort();
    const preview = { base: revision, next: next.revision, assetId: asset.id, affected,
      before: structuredClone(catalog[i]!), after: next.catalog[i]! };
    return { preview, next };
  }
  return Object.freeze({
    revision, get catalog() { return structuredClone(catalog); },
    get paths() { return structuredClone(runtime.paths); },
    scene: (detail: Detail = "render") => structuredClone(runtime.evaluate(detail)),
    sample: runtime.sample,
    actorTime: runtime.actorTime,
    draft: () => structuredClone(draft),
    save: () => canonicalJSON({ format: "foundry-assembly-1", revision, draft }),
    async previewUpdate(asset: AssemblyAsset) { return (await propose(asset)).preview; },
    async applyUpdate(asset: AssemblyAsset, approval: Update) {
      const expected = canonicalJSON(approval);
      const { preview, next } = await propose(asset);
      check(expected === canonicalJSON(preview), "approval", "stale update or changed dependencies");
      return next;
    },
  });
}

export async function openAssembly(json: string) {
  const data = JSON.parse(json);
  record(data, "assembly", ["format", "revision", "draft"]);
  return createAssembly(data);
}
