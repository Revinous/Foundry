import { check, record, SceneError } from "./scene.js";

type Row = Record<string, unknown>;
export type Report = { path: string; detail: string }[];
export class InterchangeError extends SceneError {
  constructor(
    path: string,
    readonly report: Report,
  ) {
    super(path, report.at(-1)!.detail);
    this.name = "InterchangeError";
  }
}

export function run<T>(work: (report: Report) => T): T {
  const report: Report = [];
  try {
    return work(report);
  } catch (error) {
    const path = error instanceof SceneError ? error.path : "glb";
    const message = error instanceof Error ? error.message : "invalid data";
    report.push({ path, detail: error instanceof SceneError ? message.slice(path.length + 2) : message });
    throw new InterchangeError(path, report);
  }
}

export function array(value: unknown, path: string): unknown[] {
  check(Array.isArray(value), path, "expected array");
  return value;
}
export function uint(value: unknown, path: string): number {
  check(
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0,
    path,
    "invalid unsigned integer",
  );
  return value;
}
export function ref<T>(list: readonly T[], value: unknown, path: string): T {
  const index = uint(value, path);
  check(index < list.length, path, "reference out of range");
  return list[index]!;
}
export function unitNormals(data: readonly number[], path: string) {
  for (let i = 0; i < data.length; i += 3)
    check(Math.abs(Math.hypot(data[i]!, data[i + 1]!, data[i + 2]!) - 1) < 0.0005, path, "non-unit normal");
}

const magic = 0x46546c67,
  json = 0x4e4f534a,
  bin = 0x004e4942;
const align = (n: number) => Math.ceil(n / 4) * 4;

export function unpack(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const read = (at: number) => view.getUint32(at, true);
  check(
    bytes.length >= 20 && read(0) === magic && read(4) === 2 && read(8) === bytes.length,
    "header",
    "expected GLB 2.0 and exact file length",
  );
  let next = 12;
  function chunk(tag: number) {
    const start = next + 8;
    check(start <= bytes.length && read(next + 4) === tag, "chunk", "unexpected chunk");
    next = start + read(next);
    check(next > start && next % 4 === 0 && next <= bytes.length, "chunk", "invalid chunk length");
    return bytes.subarray(start, next);
  }
  const data: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(chunk(json)));
  const binary = next < bytes.length ? chunk(bin) : new Uint8Array();
  check(next === bytes.length, "chunk", "unexpected extra data");
  return { data, binary };
}

function bounds(values: readonly number[], width: number) {
  const min = values.slice(0, width).map(Math.fround),
    max = min.slice();
  values.forEach((x, i) => {
    x = Math.fround(x);
    const k = i % width;
    min[k] = Math.min(x, min[k]!);
    max[k] = Math.max(x, max[k]!);
  });
  return { min, max };
}

export class Writer {
  private pieces: Uint8Array[] = [];
  private length = 0;
  private views: Row[] = [];
  private accessors: Row[] = [];
  constructor(private report: Report) {}

  append(bytes: Uint8Array, target?: number) {
    const byteOffset = this.length;
    this.length += align(bytes.length);
    this.pieces.push(bytes);
    return this.views.push({ buffer: 0, byteOffset, byteLength: bytes.length, target }) - 1;
  }

  write(
    values: readonly number[],
    width: 1 | 2 | 3 | 4,
    path: string,
    kind: "index" | "position" | "attribute" | "time" | "key",
  ) {
    const index = kind === "index";
    const raw = new DataView(new ArrayBuffer(values.length * 4));
    let error = 0;
    values.forEach((v, i) => {
      if (index) raw.setUint32(i * 4, v, true);
      else {
        // Match the canonical JSON snapshot, which represents -0 as 0.
        const n = Math.fround(v === 0 ? 0 : v);
        check(Number.isFinite(n), path, "outside float32 range");
        if (kind === "time" && i)
          check(n > raw.getFloat32((i - 1) * 4, true), path, "key times collapse in seconds");
        raw.setFloat32(i * 4, n, true);
        error = Math.max(error, Math.abs(n - v));
      }
    });
    if (error) this.report.push({ path, detail: "float32 maximum absolute error " + error });
    const target = index ? 34963 : kind === "attribute" || kind === "position" ? 34962 : undefined;
    return (
      this.accessors.push({
        bufferView: this.append(new Uint8Array(raw.buffer), target),
        componentType: index ? 5125 : 5126,
        count: values.length / width,
        type: ["", "SCALAR", "VEC2", "VEC3", "VEC4"][width],
        ...(kind === "time" || kind === "position" ? bounds(values, width) : {}),
      }) - 1
    );
  }

  finish(document: Row) {
    if (this.length)
      Object.assign(document, {
        buffers: [{ byteLength: this.length }],
        bufferViews: this.views,
        accessors: this.accessors,
      });
    const text = new TextEncoder().encode(JSON.stringify(document));
    const offset = 20 + align(text.length);
    const size = offset + (this.length ? 8 + this.length : 0);
    check(size <= 0xffffffff, "header", "file too large");
    const out = new Uint8Array(size),
      view = new DataView(out.buffer);
    const put = (at: number, n: number) => view.setUint32(at, n, true);
    [magic, 2, size, offset - 20, json].forEach((n, i) => put(i * 4, n));
    out.set(text, 20);
    out.fill(32, 20 + text.length, offset);
    if (this.length) {
      put(offset, this.length);
      put(offset + 4, bin);
      let at = offset + 8;
      for (const bytes of this.pieces) {
        out.set(bytes, at);
        at += align(bytes.length);
      }
    }
    return out;
  }
}

export function reader(doc: Row, binary: Uint8Array) {
  const buffers = array(doc.buffers, "buffers");
  check(buffers.length === 1, "buffers", "expected one embedded buffer");
  const size = uint(
    record(buffers[0], "buffers[0]", ["byteLength"], ["name"]).byteLength,
    "buffers[0].byteLength",
  );
  check(
    size > 0 && align(size) === binary.length && binary.subarray(size).every((x) => x === 0),
    "buffers",
    "invalid BIN length or padding",
  );
  const views = array(doc.bufferViews, "bufferViews").map((entry, i) => {
    const p = "bufferViews[" + i + "]";
    const v = record(entry, p, ["buffer", "byteLength"], ["byteOffset", "byteStride", "target", "name"]);
    const start = v.byteOffset === undefined ? 0 : uint(v.byteOffset, p);
    const length = uint(v.byteLength, p);
    check(v.buffer === 0 && length && start + length <= size, p, "invalid buffer range");
    const stride = v.byteStride === undefined ? undefined : uint(v.byteStride, p);
    check(stride === undefined || (stride >= 4 && stride <= 252 && stride % 4 === 0), p, "invalid stride");
    return { bytes: binary.subarray(start, start + length), start, stride, target: v.target };
  });
  const accessors = array(doc.accessors, "accessors").map((entry, i) => {
    const p = "accessors[" + i + "]";
    const a = record(
      entry,
      p,
      ["bufferView", "componentType", "count", "type"],
      ["byteOffset", "min", "max", "name"],
    );
    const view = ref(views, a.bufferView, p);
    const type = uint(a.componentType, p),
      count = uint(a.count, p);
    const width = ["", "SCALAR", "VEC2", "VEC3", "VEC4"].indexOf(String(a.type));
    const unit = type === 5121 ? 1 : type === 5123 ? 2 : 4;
    const offset = a.byteOffset === undefined ? 0 : uint(a.byteOffset, p);
    const stride = view.stride ?? width * unit;
    check(
      count &&
        width > 0 &&
        [5121, 5123, 5125, 5126].includes(type) &&
        stride >= width * unit &&
        offset % unit === 0 &&
        (offset + view.start) % unit === 0 &&
        offset + (count - 1) * stride + width * unit <= view.bytes.length,
      p,
      "invalid accessor format, alignment or range",
    );
    return { a, view, type, width, count, unit, offset, stride, p };
  });
  const cache = new Map<unknown, number[]>();
  function read(id: unknown, format: string, path: string, kind: "vertex" | "index" | "key" = "vertex") {
    const { a, view, type, width, count, unit, offset, stride, p } = ref(accessors, id, path);
    const target = kind === "vertex" ? 34962 : kind === "index" ? 34963 : undefined;
    check(
      a.type === format &&
        (kind === "index" ? type !== 5126 : type === 5126) &&
        (view.target === undefined || view.target === target) &&
        (kind === "vertex" || view.stride === undefined),
      path,
      "incompatible accessor",
    );
    if (path.endsWith(".POSITION") || path.endsWith(".input")) check(a.min && a.max, path, "bounds required");
    if (cache.has(id)) return cache.get(id)!;
    const v = new DataView(binary.buffer, view.bytes.byteOffset, view.bytes.length);
    const data: number[] = [];
    for (let i = 0; i < count; ++i)
      for (let j = 0; j < width; ++j) {
        const at = offset + i * stride + j * unit;
        const n =
          type === 5126
            ? v.getFloat32(at, true)
            : unit === 4
              ? v.getUint32(at, true)
              : unit === 2
                ? v.getUint16(at, true)
                : v.getUint8(at);
        check(Number.isFinite(n) && (kind !== "index" || n !== 2 ** (unit * 8) - 1), p, "invalid component");
        data.push(n);
      }
    const range = bounds(data, width);
    for (const key of ["min", "max"] as const)
      if (a[key] !== undefined) {
        const declared = array(a[key], p);
        check(
          declared.length === width &&
            declared.every(
              (n, k) => typeof n === "number" && (type === 5126 ? Math.fround(n) : n) === range[key][k],
            ),
          p + "." + key,
          "incorrect accessor bounds",
        );
      }
    cache.set(id, data);
    return data;
  }
  function image(id: unknown, path: string) {
    const v = ref(views, id, path);
    check(v.target === undefined && v.stride === undefined, path, "invalid image buffer view");
    return Array.from(v.bytes);
  }
  return { read, image };
}
