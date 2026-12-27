import { movie } from "./mp4.js";
import type { Film, FilmFrame } from "./production.js";

export interface VideoOptions {
  width: number;
  height: number;
  /** Render only the requested frame, with no editor overlays. */
  draw: (frame: FilmFrame) => HTMLCanvasElement | OffscreenCanvas | Promise<HTMLCanvasElement | OffscreenCanvas>;
  signal?: AbortSignal;
  progress?: (submitted: number, total: number) => void;
  maxBytes?: number;
}

const stamp = (i: number, fps: number) => Math.round(i * 1_000_000 / fps);
const unsupported = "Local H.264 encoding unavailable. Try a supported browser on localhost or HTTPS.";

/** Offline render, independent of playback speed. No screen or microphone access. */
export async function exportMP4(film: Film, options: VideoOptions): Promise<Blob> {
  const { width, height, signal, draw, progress, maxBytes = 256 * 1024 * 1024 } = options;
  const { frames, fps } = film;
  signal?.throwIfAborted();
  if (![width, height].every(n => Number.isInteger(n) && n >= 16 && n % 2 === 0) ||
      width > 1920 || height > 1080 || width * 9 !== height * 16 ||
      !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 0xffffffff - 8 ||
      !Number.isInteger(frames) || frames < 1 || frames > 216000 ||
      !Number.isInteger(fps) || fps < 1 || fps > 60) {
    throw new RangeError("Use even 16:9 dimensions up to 1080p, 1–60 fps and at most 216000 frames");
  }
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") throw Error(unsupported);
  const config: VideoEncoderConfig = {
    codec: width <= 1280 && fps <= 30 ? "avc1.42001f" : "avc1.42002a",
    width, height, framerate: fps, bitrate: Math.max(500000, Math.round(width * height * fps * .24)),
    latencyMode: "realtime", avc: { format: "avc" },
  };
  if (!(await VideoEncoder.isConfigSupported(config)).supported) throw Error(unsupported);
  signal?.throwIfAborted();
  let failure: Error | undefined, description: Uint8Array | undefined, size = 0;
  const samples: Uint8Array<ArrayBuffer>[] = [], sync: number[] = [];
  const encoder = new VideoEncoder({
    error(e) { failure = e; },
    output(chunk, meta) {
      if (failure) return;
      try {
        const raw = meta?.decoderConfig?.description;
        if (raw) {
          const avc = ArrayBuffer.isView(raw)
            ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength) : new Uint8Array(raw);
          if (avc[0] !== 1 || avc.length < 7 || (description &&
            (avc.length !== description.length || !avc.every((v, i) => v === description![i]))))
            throw Error("Unexpected AVC configuration change");
          description = avc.slice();
        }
        if (chunk.timestamp !== stamp(samples.length, fps) || !chunk.byteLength)
          throw Error("Missing or reordered video frame");
        if ((size += chunk.byteLength) > maxBytes) throw Error("Encoded video exceeds memory budget");
        const sample = new Uint8Array(chunk.byteLength);
        chunk.copyTo(sample);
        if (chunk.type === "key") sync.push(samples.length + 1);
        samples.push(sample);
      } catch (e) { failure = e as Error; }
    },
  });
  const cancel = () => { if (encoder.state !== "closed") encoder.close(); };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    encoder.configure(config);
    let previous = "";
    for (let i = 0; i < frames; i++) {
      signal?.throwIfAborted();
      if (failure) throw failure;
      const pose = film.sample(i), canvas = await draw(pose);
      signal?.throwIfAborted();
      if (canvas.width !== width || canvas.height !== height) throw Error("Incorrect frame dimensions");
      const timestamp = stamp(i, fps);
      const frame = new VideoFrame(canvas, { timestamp, duration: stamp(i + 1, fps) - timestamp });
      try {
        encoder.encode(frame, { keyFrame: previous !== pose.shot || i % (fps * 2) === 0 });
        previous = pose.shot;
      } finally { frame.close(); }
      progress?.(i + 1, frames);
      // Bound outstanding frames even with a slow device. Yield to cancel and paint.
      if (encoder.encodeQueueSize >= 4 || i % 4 === 0) {
        do {
          await new Promise(resolve => setTimeout(resolve, 0));
          signal?.throwIfAborted();
          if (failure) throw failure;
        } while (encoder.encodeQueueSize >= 4);
      }
    }
    signal?.throwIfAborted();
    await encoder.flush();
    signal?.throwIfAborted();
    if (failure) throw failure;
    if (!description || samples.length !== frames || sync[0] !== 1)
      throw Error("Incomplete video output");
    return movie(width, height, fps, description, samples, sync, size);
  } catch (e) {
    signal?.throwIfAborted();
    throw failure ?? e;
  } finally {
    signal?.removeEventListener("abort", cancel);
    cancel();
  }
}
