import * as Three from "/three.module.js";
import { createViewport } from "/viewer/three.mjs";

const canvas = document.querySelector("canvas");
let driver, scene, status;
// Inspect the exact context used for this draw. Another canvas could have
// a different adapter or be running under software emulation.
class WebGLRenderer extends Three.WebGLRenderer {
  constructor(...args) {
    super(...args);
    const gl = this.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const software = /swiftshader|llvmpipe|softpipe|software|warp|basic render/i.test(renderer);
    driver = {
      renderer,
      version: gl.getParameter(gl.VERSION),
      three: Three.REVISION,
      acceleration: software
        ? "software"
        : /nvidia|radeon|intel.*graphics|apple m\d|adreno|mali-/i.test(renderer)
          ? "hardware"
          : "unknown",
    };
  }
}

async function digest(bytes) {
  const result = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(result), n => n.toString(16).padStart(2, "0")).join("");
}

const viewport = createViewport({ ...Three, WebGLRenderer }, canvas, {
  onStatus: (result) => {
    status = result.error;
  },
});
const radians = (angle) => (angle * Math.PI) / 180;

window.render = async ({ compiled, revision, options, pose, rest, film, production }) => {
  const { size = 480, part, isolated, zoom, yaw, pitch, light, exposure } = options;
  canvas.style.width = canvas.style.height = size + "px";
  if (revision !== viewport.revision || compiled) {
    const raw = Uint8Array.fromBase64
      ? Uint8Array.fromBase64(compiled)
      : Uint8Array.from(atob(compiled), (c) => c.charCodeAt(0));
    const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"));
    const data = await new Response(stream).arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    if (revision !== Array.from(digest, (n) => n.toString(16).padStart(2, "0")).join(""))
      throw Error("Preview revision mismatch");
    const incoming = JSON.parse(new TextDecoder().decode(data));
    if (!(await viewport.replace(incoming, revision, rest, { preserve: false })))
      throw Error(status ?? "Viewport unavailable");
    scene = incoming;
  }
  if (film) {
    const bytes = new TextEncoder().encode(JSON.stringify(film));
    if (production !== await digest(bytes)) throw Error("Wrong film revision");
    const { createProduction } = await import("/dist/production.js");
    const studio = await createProduction(scene);
    const timeline = studio.compile(film.cut);
    if (studio.revision !== revision) throw Error("Wrong scene revision");
    const receipt = { revision, production, device: driver };
    let cinematicFrames = 0;
    function draw(frame, width, height) {
      const pixels = viewport.filmFrame(frame, width, height);
      if (frame.look) cinematicFrames++;
      return pixels;
    }
    function audited() {
      if (cinematicFrames) receipt.cinema = { backend: "webgl2", frames: cinematicFrames };
      return receipt;
    }
    if (options.frames) {
      const cols = Math.min(2, options.frames.length);
      const sheet = document.createElement("canvas");
      sheet.width = cols * 480;
      sheet.height = Math.ceil(options.frames.length / cols) * 270;
      const ctx = sheet.getContext("2d");
      const inspected = options.view && viewport.inspectFrames(
        options.frames.map(n => timeline.sample(n)), options.nodes, options.view);
      for (const [i, n] of options.frames.entries()) {
        const shot = inspected ? inspected[i] : draw(timeline.sample(n), 480, 270);
        ctx.drawImage(shot, i % cols * 480, Math.floor(i / cols) * 270);
      }
      if (inspected) receipt.view = options.view;
      return { ...audited(), frames: options.frames, data: sheet.toDataURL().split(",")[1] };
    }
    const { exportMP4 } = await import("/dist/video.js");
    const width = options.width, height = width * 9 / 16;
    const mp4 = await exportMP4(timeline, { width, height, maxBytes: 64 * 1024 * 1024,
      draw: frame => draw(frame, width, height) });
    const video = new Uint8Array(await mp4.arrayBuffer());
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(Error("Cannot encode film reply"));
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.readAsDataURL(mp4);
    });
    return { ...audited(), width, height, data, frames: timeline.frames, fps: timeline.fps,
      sha256: await digest(video) };
  }
  const clip = scene.clips[0]?.id ?? null;
  if (
    !viewport.show(pose, {
      selected: null,
      isolated: false,
      focus: null,
      zoom: 1,
      yaw: radians(yaw),
      pitch: radians(pitch),
      light: radians(light),
      exposure,
    })
  )
    throw Error(status ?? "Cannot display requested pose");
  if (part && !viewport.focus(part)) throw Error("Cannot frame component");
  const effectiveZoom = viewport.state.zoom * zoom;
  if (
    effectiveZoom > 500 ||
    effectiveZoom < 0.05 ||
    !viewport.show(pose, { isolated, zoom: effectiveZoom })
  )
    throw Error("Component zoom out of range");
  const image = viewport.still({ width: size, height: size, samples: 4, background: "#909ba6" });
  const mask = part ? viewport.capture(part, clip) : null;
  if (mask && (!mask.ok || (isolated && !mask.visible))) throw Error("No isolated surface visible");
  const data = image.toDataURL("image/png").split(",")[1];
  return {
    data,
    revision,
    device: driver,
    visiblePixels: mask?.visible,
    samples: 4,
    poseMs: pose.timeMs,
    effectiveZoom,
    focus: viewport.state.focus,
    triangles: viewport.stats.triangles,
  };
};
