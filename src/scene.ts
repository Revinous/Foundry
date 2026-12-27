import { validateMotion } from "./joints.js";
import type { Scene, Clip, SceneNode } from "./types.js";

export class SceneError extends Error {
  constructor(readonly path: string, reason: string) {
    super(path + ": " + reason);
    this.name = "SceneError";
  }
}

type Row = Record<string, unknown>;

export function check(ok: unknown, path: string, reason: string): asserts ok {
  if (!ok) throw new SceneError(path, reason);
}

export function record(value: unknown, path: string, required: string[], optional: string[] = []): Row {
  check(value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.getPrototypeOf(value) === Object.prototype, path, "expected plain object");
  for (const key of required) check(Object.hasOwn(value, key), path + "." + key, "missing");
  for (const key of Object.keys(value)) {
    check(required.includes(key) || optional.includes(key), path + "." + key, "unknown field");
    check((value as Row)[key] !== undefined, path + "." + key, "undefined field");
  }
  return value as Row;
}

function list(value: unknown, path: string): unknown[] {
  check(Array.isArray(value), path, "expected array");
  return value;
}

export function identifier(value: unknown, path: string): string {
  check(typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value), path, "invalid ID");
  return value;
}

function scalar(value: unknown, path: string): number {
  check(typeof value === "number" && Number.isFinite(value), path, "expected finite number");
  return value;
}

function factor(value: unknown, path: string) {
  const x = scalar(value, path);
  check(x >= 0 && x <= 1, path, "expected value in [0,1]");
}

function vector(value: unknown, path: string, kind: string) {
  const a = list(value, path);
  check(a.length === (kind === "rotation" ? 4 : 3), path, "invalid vector length");
  for (const x of a) {
    const n = scalar(x, path);
    if (kind === "scale") check(n > 0, path, "scale must be positive");
    if (kind === "baseColor") factor(n, path);
  }
  if (kind === "rotation") {
    check(Math.abs(Math.hypot(...a as number[]) - 1) <= 1e-6, path, "expected unit quaternion");
  }
}

function table(value: unknown, path: string, required: string[], optional: string[] = []) {
  const rows = new Map<string, Row>();
  let i = 0;
  for (const item of list(value, path)) {
    const label = path + "[" + i++ + "]";
    const row = record(item, label, ["id", ...required], ["name", ...optional]);
    if (row.name !== undefined) check(typeof row.name === "string", label + ".name", "invalid name");
    const id = identifier(row.id, label + ".id");
    check(!rows.has(id), label, "duplicate ID " + id);
    rows.set(id, row);
  }
  return rows;
}

function mesh(row: Row, path: string) {
  const p = list(row.positions, path + ".positions");
  check(p.length >= 9 && p.length % 3 === 0, path, "expected xyz vertices");
  for (const field of ["positions", "normals", "uv"]) {
    if (!Object.hasOwn(row, field)) continue;
    const a = list(row[field], path + "." + field);
    check(a.length === (field === "uv" ? p.length / 3 * 2 : p.length), path, "attribute count mismatch");
    for (const x of a) scalar(x, path + "." + field);
  }
  const idx = list(row.indices, path + ".indices");
  check(idx.length > 0 && idx.length % 3 === 0, path, "expected indexed triangles");
  for (const x of idx) {
    check(typeof x === "number" && Number.isInteger(x) && x >= 0 && x < p.length / 3,
      path + ".indices", "invalid vertex index");
  }
}

// Check the container without decoding pixels or executing an image loader.
function validatePng(value: unknown, path: string) {
  const data = list(value, path);
  for (const x of data) check(typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 255, path, "expected bytes");
  const bytes = Uint8Array.from(data as number[]);
  const view = new DataView(bytes.buffer);
  check(bytes.length >= 45 && [137,80,78,71,13,10,26,10].every((v,i) => bytes[i] === v), path, "expected PNG");
  let pixels = false;
  for (let i = 8; i + 12 <= bytes.length;) {
    const size = view.getUint32(i), end = i + 12 + size;
    check(end <= bytes.length, path, "truncated PNG");
    const tag = String.fromCharCode(...bytes.subarray(i+4,i+8));
    let crc = 0xffffffff;
    for (const byte of bytes.subarray(i+4,end-4)) {
      crc ^= byte;
      for (let b = 0; b < 8; ++b) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    check((~crc >>> 0) === view.getUint32(end-4), path, "PNG checksum mismatch");
    if (i === 8) {
      check(tag === "IHDR" && size === 13 && view.getUint32(16) && view.getUint32(20) &&
        bytes[24] === 8 && bytes[25] === 2 && !bytes[26] && !bytes[27] && !bytes[28], path, "expected 8-bit RGB PNG");
    } else if (tag === "IDAT") pixels ||= size > 0;
    else if (tag === "IEND" && size === 0 && end === bytes.length && pixels) return;
    else check(tag === "sRGB" && !pixels, path, "unsupported PNG chunk " + tag);
    i = end;
  }
  throw new SceneError(path, "incomplete PNG");
}

function hierarchy(nodes: Map<string, Row>) {
  const complete = new Set<string>();
  for (const id of nodes.keys()) {
    const chain = new Set<string>();
    let cursor: string | null = id;
    while (cursor !== null && !complete.has(cursor)) {
      check(!chain.has(cursor), "nodes." + cursor, "parent cycle");
      chain.add(cursor);
      const parent: unknown = nodes.get(cursor)!.parentId;
      cursor = parent === null ? null : identifier(parent, "parentId");
      check(cursor === null || nodes.has(cursor), "nodes." + id, "unknown parent");
    }
    for (const part of chain) complete.add(part);
  }
}

function clip(row: Row, path: string, nodes: Map<string, Row>) {
  const duration = scalar(row.durationMs, path + ".durationMs");
  check(duration > 0 && typeof row.loop === "boolean", path, "expected positive duration and boolean loop");
  const channels = new Set<string>();
  for (const item of list(row.tracks, path + ".tracks")) {
    const track = record(item, path, ["nodeId", "channel", "interpolation", "keys"]);
    const id = identifier(track.nodeId, path + ".nodeId");
    check(nodes.has(id), path, "unknown target " + id);
    const channel = track.channel;
    check(channel === "translation" || channel === "scale" || channel === "rotation" ||
      channel === "visibility", path, "unknown channel");
    const key = id + "/" + channel;
    if (channel === "visibility" || channel === "scale") {
      check(!channels.has(id + (channel === "scale" ? "/visibility" : "/scale")),
        path, "visibility needs a separate wrapper from animated scale");
    }
    if (channel === "visibility")
      check((nodes.get(id) as unknown as SceneNode).transform.scale.every(n => n === 1),
        path, "visibility needs a unit-scale wrapper");
    check(!channels.has(key), path, "duplicate track " + key);
    channels.add(key);
    check(track.interpolation === "linear" || track.interpolation === "step", path, "unknown interpolation");
    const keys = list(track.keys, path + "." + key);
    check(keys.length, path, "empty track " + key);
    let previous = -1;
    for (const entry of keys) {
      const frame = record(entry, path + "." + key, ["timeMs", "value"]);
      const t = scalar(frame.timeMs, path + "." + key);
      check(t >= 0 && t <= duration && t > previous, path + "." + key, "invalid key time");
      if (channel === "visibility") {
        check(track.interpolation === "step" && typeof frame.value === "boolean",
          path + "." + key, "expected stepped boolean visibility");
      } else vector(frame.value, path + "." + key, channel);
      previous = t;
    }
  }
}

/** Check a plain JSON data document. Returns the input, without normalizing or mutating it. */
export function validateScene(value: unknown): Scene {
  const doc = record(value, "scene", ["version", "units", "up", "nodes", "meshes", "materials", "clips"]);
  check(doc.version === 1 && doc.units === "m" && doc.up === "Y", "scene", "expected v1, metres, Y up");
  const meshes = table(doc.meshes, "meshes", ["positions", "indices"], ["normals", "uv"]);
  const materials = table(doc.materials, "materials", ["baseColor", "metallic", "roughness"], ["baseColorPng","opacity","emission","emissionStrength","clearcoat","clearcoatRoughness","transmission","anisotropy"]);
  const nodes = table(doc.nodes, "nodes", ["parentId", "transform"], ["meshId", "materialId"]);
  const clips = table(doc.clips, "clips", ["durationMs", "loop", "tracks"], ["motion", "meshSamples"]);
  for (const [id, item] of meshes) mesh(item, "meshes." + id);
  for (const [id, item] of materials) {
    const p = "materials." + id;
    vector(item.baseColor, p + ".baseColor", "baseColor");
    factor(item.metallic, p + ".metallic");
    factor(item.roughness, p + ".roughness");
    if(item.opacity!==undefined)factor(item.opacity,p+".opacity");
    if(item.emission!==undefined)vector(item.emission,p+".emission","baseColor");
    for (const key of ["clearcoat","clearcoatRoughness","transmission","anisotropy"])
      if (item[key] !== undefined) factor(item[key], p+"."+key);
    if (item.clearcoatRoughness !== undefined) check(item.clearcoat !== undefined, p, "missing clearcoat");
    if (item.emissionStrength !== undefined) {
      const strength = scalar(item.emissionStrength,p+".emissionStrength");
      check(item.emission !== undefined && strength >= 0 && Number.isFinite(Math.fround(strength)), p, "invalid emission strength");
    }
    if (item.baseColorPng !== undefined) validatePng(item.baseColorPng, p + ".baseColorPng");
  }
  for (const [id, item] of nodes) {
    const p = "nodes." + id;
    const fields = ["translation", "rotation", "scale", "pivot"];
    const transform = record(item.transform, p + ".transform", fields);
    for (const k of fields) vector(transform[k], p + "." + k, k);
    if (item.meshId !== undefined || item.materialId !== undefined) {
      check(meshes.has(identifier(item.meshId, p + ".meshId")), p, "unknown mesh");
      check(materials.has(identifier(item.materialId, p + ".materialId")), p, "unknown material");
      const finish = materials.get(item.materialId as string)!;
      if (finish.baseColorPng || finish.anisotropy)
        check(meshes.get(item.meshId as string)!.uv, p, "textured or directional mesh requires UVs");
    }
  }
  hierarchy(nodes);
  for (const [id, item] of clips) {
    clip(item, "clips." + id, nodes);
    if (item.meshSamples !== undefined) {
      const path = "clips." + id + ".meshSamples";
      const seen = new Set<string>();
      const samples = list(item.meshSamples, path);
      check(samples.length, path, "empty deformation cache");
      for (const sample of samples) {
        const entry = record(sample, path, ["meshId", "timesMs", "positions"]);
        const meshId = identifier(entry.meshId, path);
        const target = meshes.get(meshId);
        check(target && !seen.has(meshId), path, "missing or duplicate mesh");
        seen.add(meshId);
        const times = list(entry.timesMs, path), values = list(entry.positions, path);
        check(times.length && times.length === values.length, path, "missing vertex samples");
        let prev = -1;
        for (let i = 0; i < times.length; i++) {
          const t = scalar(times[i], path);
          check(t > prev && t >= 0 && t <= (item.durationMs as number), path, "invalid time");
          prev = t;
          const row = list(values[i], path);
          check(row.length === (target.positions as number[]).length, path, "vertex count mismatch");
          for (const v of row) check(Number.isFinite(Math.fround(scalar(v, path))), path, "vertex overflow");
        }
      }
    }
    if (item.motion !== undefined)
      validateMotion(nodes as unknown as Map<string, SceneNode>, item as unknown as Clip, "clips." + id);
  }
  return value as Scene;
}

export function parseScene(text: string): Scene {
  return validateScene(JSON.parse(text));
}

/** Stable object key order. Array order is part of the document identity. */
export function serializeScene(scene: Scene): string {
  return canonicalJSON(validateScene(scene));
}

export function canonicalJSON(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
      : v);
}

export async function sceneDigest(scene: Scene): Promise<string> {
  const bytes = new TextEncoder().encode(serializeScene(scene));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}
