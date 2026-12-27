// Single non-fragmented AVC track. One chunk, decode order = presentation
// order. The writer rejects reordered or reconfigured streams at admission.
const bytes = (...values: number[]) => new Uint8Array(values);
const u16 = (n: number) => bytes(n >>> 8, n);
const u32 = (n: number) => bytes(n >>> 24, n >>> 16, n >>> 8, n);
const ascii = (s: string) => new TextEncoder().encode(s);
const pad = (n: number) => new Uint8Array(n);
const matrix = [u32(65536), pad(12), u32(65536), pad(12), u32(0x40000000)];

function join(parts: Uint8Array[]) {
  const data = pad(parts.reduce((n, a) => n + a.length, 0));
  let offset = 0;
  for (const a of parts) {
    data.set(a, offset);
    offset += a.length;
  }
  return data;
}
function box(name: string, ...parts: Uint8Array[]) {
  return join([u32(8 + parts.reduce((n, a) => n + a.length, 0)), ascii(name), ...parts]);
}
function table(name: string, ...values: number[]) {
  return box(name, pad(4), ...values.map(u32));
}

export function movie(width: number, height: number, fps: number, config: Uint8Array,
  samples: Uint8Array<ArrayBuffer>[], sync: number[], size: number) {
  const n = samples.length;
  const ftyp = box("ftyp", ascii("isom"), u32(512), ascii("isomiso2avc1mp41"));
  const mvhd = box("mvhd", pad(12), u32(fps), u32(n), u32(65536), u16(256),
    pad(10), ...matrix, pad(24), u32(2));
  const tkhd = box("tkhd", u32(7), pad(8), u32(1), pad(4), u32(n), pad(16),
    ...matrix, u32(width * 65536), u32(height * 65536));
  const mdhd = box("mdhd", pad(12), u32(fps), u32(n), u16(0x55c4), pad(2));
  const hdlr = box("hdlr", pad(8), ascii("vide"), pad(12), ascii("Foundry\0"));
  const vmhd = box("vmhd", u32(1), pad(8));
  const dinf = box("dinf", box("dref", pad(4), u32(1), box("url ", u32(1))));
  const avc = box("avc1", pad(6), u16(1), pad(16), u16(width), u16(height),
    u32(72 * 65536), u32(72 * 65536), pad(4), u16(1), pad(32), u16(24), u16(65535),
    box("avcC", config));
  const stbl = box("stbl", box("stsd", pad(4), u32(1), avc),
    table("stts", 1, n, 1), box("stss", pad(4), u32(sync.length), join(sync.map(u32))),
    table("stsc", 1, 1, n, 1), box("stsz", pad(8), u32(n), join(samples.map(a => u32(a.length)))),
    table("stco", 1, ftyp.length + 8));
  const mdia = box("mdia", mdhd, hdlr, box("minf", vmhd, dinf, stbl));
  const moov = box("moov", mvhd, box("trak", tkhd, mdia));
  return new Blob([ftyp, u32(size + 8), ascii("mdat"), ...samples, moov], { type: "video/mp4" });
}
