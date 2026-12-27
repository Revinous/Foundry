import { paintAtlas } from "./paint.js";
import { check } from "./scene.js";
import { positive, finite } from "./geometry-core.js";
import type { Vec3 } from "./types.js";
export function pigment(hex: unknown): Vec3 {
  check(typeof hex === "string" && /^#[a-f\d]{6}$/i.test(hex), "color", "expected #rrggbb");
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Vec3;
}
export function linearColor(hex: unknown): Vec3 {
  return pigment(hex).map((b) => {
    const x = b / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  }) as unknown as Vec3;
}
function bytes(n: number) {
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
}
function chunk(out: Uint8Array, at: number, tag: string, content: number[] | Uint8Array) {
  out.set(bytes(content.length), at);
  out.set(
    Array.from(tag, (c) => c.charCodeAt(0)),
    at + 4,
  );
  out.set(content, at + 8);
  const data = out.subarray(at + 4, at + 8 + content.length);
  let crc = -1;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  out.set(bytes(~crc), at + 8 + content.length);
  return at + 12 + content.length;
}
// Deterministic RGB PNG with uncompressed DEFLATE blocks, usable in browsers and Node.
export function paintTile(base: unknown, layers: readonly unknown[], tileMM = 40, pattern?: unknown, paint?: unknown) {
  const size = 256,
    stride = size * 3 + 1,
    raw = new Uint8Array(size * stride);
  positive(tileMM);
  const rgb = pigment(base);
  for (let i = 0; i < size * size; i++) raw.set(rgb, Math.floor(i / size) * stride + (i % size) * 3 + 1);
  // Periodic harmonics close the color field at the UV seam. Bake before flecks.
  if (pattern !== undefined) {
    check(Array.isArray(pattern) && pattern.length === 5, "finish", "expected pattern controls");
    const [kind, color, cycles, strength, seed] = pattern;
    check(["brush", "vein", "grain"].includes(kind) && Number.isSafeInteger(cycles) &&
      cycles > 0 && cycles <= 48 && Number.isSafeInteger(seed) && finite(strength) >= 0 &&
      strength <= 1, "finish", "invalid pattern");
    const ink = pigment(color), tau = Math.PI * 2, phase = (seed % 65521) * 2.399963;
    for (let y = 0; y < size; y++) {
      const v = tau * y / size;
      for (let x = 0; x < size; x++) {
        const u = tau * x / size;
        const wave = Math.sin(2*u + v + phase) + .4*Math.sin(5*v - 3*u);
        const line = cycles*v + phase;
        const intensity = kind === "brush"
          ? .5 + .3*Math.sin(line + .12*Math.sin(u)) + .2*Math.cos(2*line + Math.sin(3*v + phase))
          : kind === "vein" ? Math.pow(.5 + .5*Math.cos(line + u + 2*wave), 6)
          : .5 + .35*Math.sin(line + wave) + .15*Math.sin(2*line + 3*wave);
        for (let c=0; c<3; c++)
          raw[y*stride+x*3+1+c] = Math.round(rgb[c]! + (ink[c]! - rgb[c]!) * strength * intensity);
      }
    }
  }
  check(layers.length <= 32, "finish", "too many layers");
  for (const layer of layers) {
    check(Array.isArray(layer) && layer.length === 4, "finish", "expected color, radius, coverage and seed");
    const ink = pigment(layer[0]),
      radius = (positive(layer[1]) * size) / tileMM,
      coverage = finite(layer[2]);
    let seed = layer[3];
    check(
      Number.isSafeInteger(seed) && coverage >= 0 && coverage <= 1 && radius <= size / 2 && radius >= 0.25,
      "finish",
      "invalid density, radius or seed",
    );
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const count = Math.round((coverage * size * size) / (Math.PI * radius ** 2));
    for (let i = 0; i < count; i++) {
      const cx = random() * size,
        cy = random() * size,
        r = radius * (0.45 + 1.03 * random()),
        aspect = 0.45 + 0.55 * random(),
        angle = random() * Math.PI;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      for (let y = Math.floor(cy - r); y <= cy + r; y++)
        for (let x = Math.floor(cx - r); x <= cx + r; x++) {
          const u = x - cx,
            v = y - cy;
          const a = Math.min(1, r + 0.5 - Math.hypot(u * c + v * s, (v * c - u * s) / aspect));
          if (a <= 0) continue;
          const k = ((y + size) % size) * stride + ((x + size) % size) * 3 + 1;
          for (let j = 0; j < 3; j++) raw[k + j] = Math.round(raw[k + j]! * (1 - a) + a * ink[j]!);
        }
    }
  }
  return encode(paint===undefined ? raw : paintAtlas(raw,paint,pigment),size);
}
function encode(raw:Uint8Array,size:number) {
  const data = new Uint8Array(6 + raw.length + Math.ceil(raw.length / 32768) * 5);
  data.set([120, 1]);
  let offset = 2;
  let a = 1,
    b = 0;
  for (const v of raw) {
    a = (a + v) % 65521;
    b = (b + a) % 65521;
  }
  for (let i = 0; i < raw.length; i += 32768) {
    const block = raw.subarray(i, i + 32768),
      n = block.length;
    data.set([+(i + n === raw.length), n & 255, n >>> 8, ~n & 255, (~n >>> 8) & 255], offset);
    data.set(block, offset + 5);
    offset += 5 + n;
  }
  data.set(bytes((b << 16) | a), offset);
  const png = new Uint8Array(57 + data.length);
  png.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const at = chunk(png, 8, "IHDR", [...bytes(size), ...bytes(raw.length/(size*3+1)), 8, 2, 0, 0, 0]);
  chunk(png, chunk(png, at, "IDAT", data), "IEND", []);
  // Allocate the JSON representation once, without intermediate boxed copies.
  const out = new Array<number>(png.length);
  for (let i = 0; i < png.length; i++) out[i] = png[i]!;
  return out;
}
