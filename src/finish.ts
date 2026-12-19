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
function chunk(tag: string, content: number[]) {
  const data = [...Array.from(tag, (c) => c.charCodeAt(0)), ...content];
  let crc = -1;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return [...bytes(content.length), ...data, ...bytes(~crc)];
}
// Deterministic RGB PNG with uncompressed DEFLATE blocks, usable in browsers and Node.
export function paintTile(base: unknown, layers: readonly unknown[], tileMM = 40) {
  const size = 256,
    stride = size * 3 + 1,
    raw = new Uint8Array(size * stride);
  positive(tileMM);
  const rgb = pigment(base);
  for (let i = 0; i < size * size; i++) raw.set(rgb, Math.floor(i / size) * stride + (i % size) * 3 + 1);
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
  const data = [120, 1];
  let a = 1,
    b = 0;
  for (const v of raw) {
    a = (a + v) % 65521;
    b = (b + a) % 65521;
  }
  for (let i = 0; i < raw.length; i += 32768) {
    const block = raw.subarray(i, i + 32768),
      n = block.length;
    data.push(+(i + n === raw.length), n & 255, n >>> 8, ~n & 255, (~n >>> 8) & 255, ...block);
  }
  data.push(...bytes((b << 16) | a));
  return [
    137,
    80,
    78,
    71,
    13,
    10,
    26,
    10,
    ...chunk("IHDR", [...bytes(size), ...bytes(size), 8, 2, 0, 0, 0]),
    ...chunk("IDAT", data),
    ...chunk("IEND", []),
  ];
}
