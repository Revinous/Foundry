import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { isAbsolute } from "node:path";
import { compileSampler, exportGLB, serializeScene } from "../../dist/index.js";
import { compileStudio, fingerprint } from "../../dist/studio.js";
import { createStudioRenderer, probeCuda } from "../offline/studio.mjs";

const sha = (data) => createHash("sha256").update(data).digest("hex");
const script = fileURLToPath(new URL("render-browser.py", import.meta.url));
const header = Buffer.from("89504e470d0a1a0a", "hex");

// Resolve names through the actual assembly, never by parsing a node prefix.
function inspectionNodes(draft, view) {
  const ids = new Set(draft.scene.nodes.filter(n => n.meshId).map(n => n.id));
  const paths = draft.assembly?.paths ?? [];
  const actors = view.actor === undefined ? paths : paths.filter(p => p.id === view.actor);
  if (view.actor !== undefined && !actors.length) throw Error("Unknown inspection actor");
  if (!actors.length) {
    if (view.parts?.some(part => !ids.has(part))) throw Error("Unknown inspection mesh part");
    return view.parts ?? [...ids];
  }
  return actors.flatMap(({ nodes }) => {
    if (!view.parts) return Object.values(nodes).filter(node => ids.has(node));
    return view.parts.map(part => {
      if (!Object.hasOwn(nodes, part) || !ids.has(nodes[part])) throw Error("Unknown inspection mesh part");
      return nodes[part];
    });
  });
}
function image(png, receipt, width, height) {
  if (
    !png.subarray(0, 8).equals(header) ||
    png.readUInt32BE(16) !== width ||
    png.readUInt32BE(20) !== height
  )
    throw Error("Unexpected render payload");
  return { png, receipt: { ...receipt, image: sha(png), width, height } };
}

function settings(input, trace) {
  const defaults = {
    size: trace ? 256 : 480,
    light: -43,
    exposure: 1,
    zoom: 1,
    ...(trace
      ? { samples: 16, denoise: false, bloom: 0, lens: 0, aperture: 0, focus: 1 }
      : { part: null, isolated: false, yaw: 28, pitch: 18, timeMs: 0 }),
  };
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some((k) => !Object.hasOwn(defaults, k) && !(trace && k === "device"))
  )
    throw Error("Unknown render option");
  const o = { ...defaults, ...input };
  function bound(key, min, max, integer = false) {
    if (
      !Number.isFinite(o[key]) ||
      o[key] < min ||
      o[key] > max ||
      (integer && !Number.isSafeInteger(o[key]))
    )
      throw Error("Invalid render option " + key);
  }
  bound("size", 64, trace ? 512 : 1024, true);
  bound("light", -360, 360);
  bound("zoom", trace ? 0.25 : 0.05, trace ? 4 : 8);
  bound("exposure", 0.05, 4);
  if (trace) {
    bound("samples", 1, 128, true);
    bound("bloom", 0, 1);
    bound("lens", 0, 300);
    bound("aperture", 0, 0.2);
    bound("focus", 0.1, 10);
    if (
      typeof o.denoise !== "boolean" ||
      (o.lens && o.lens < 8) ||
      (o.aperture && !o.lens) ||
      (!o.aperture && o.focus !== 1)
    )
      throw Error("Invalid trace optics options");
    if (Object.hasOwn(o, "device") && !["cpu", "cuda"].includes(o.device))
      throw Error("Invalid render option device");
  } else {
    bound("yaw", -360, 360);
    bound("pitch", -87, 87);
    bound("timeMs", 0, Number.MAX_SAFE_INTEGER);
    if (
      typeof o.isolated !== "boolean" ||
      (o.part !== null && typeof o.part !== "string") ||
      (o.isolated && !o.part)
    )
      throw Error("Isolation requires a part ID");
  }
  return o;
}

function launch(python) {
  const env = {};
  for (const key of [
    "SystemRoot",
    "WINDIR",
    "TEMP",
    "TMP",
    "PATH",
    "HOME",
    "USERPROFILE",
    "LOCALAPPDATA",
    "APPDATA",
    "PLAYWRIGHT_BROWSERS_PATH",
    "XDG_CACHE_HOME",
    "LANG",
  ]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const child = spawn(python, ["-I", "-B", script], {
    env,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let failed = false;
  child.stderr.resume();
  child.stdin.on("error", () => {
    failed = true;
  });
  const done = new Promise((resolve) => {
    child.on("error", () => {
      failed = true;
    });
    child.once("close", resolve);
  });
  return {
    async send(value, timeout = 60000) {
      if (failed || !child.stdin.writable) throw Error("Preview worker unavailable");
      const line = JSON.stringify(value);
      if (Buffer.byteLength(line) > 48 * 1024 * 1024) throw Error("Preview payload exceeds 48 MiB");
      child.stdin.write(line + "\n");
      const timer = setTimeout(() => child.kill(), timeout);
      try {
        const reply = await lines.next();
        if (reply.done)
          throw Error("Preview worker stopped. Check local Playwright, Chromium and WebGL2.");
        return JSON.parse(reply.value);
      } finally {
        clearTimeout(timer);
      }
    },
    async close() {
      child.stdin.end();
      const timer = setTimeout(() => child.kill(), 5000);
      try {
        await done;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

// Host-only executable and cache configuration. Neither path is accepted in agent options.
export async function createRenderer({ python, tracePython, root, cuda = false } = {}) {
  if (typeof cuda !== "boolean") throw Error("Invalid CUDA configuration");
  const configured = tracePython && root && isAbsolute(tracePython) && isAbsolute(root);
  if (cuda && !configured) throw Error("CUDA tracer not configured");
  const hardware = cuda ? await probeCuda(tracePython, root) : undefined;
  let browser,
    closed = false,
    queue = Promise.resolve();
  let latest, displayed;
  async function run(recipe, options, tracing) {
    if (tracing && options.device === "cuda" && !hardware) throw Error("CUDA tracer not configured");
    if (tracing && !configured) throw Error("CPU tracer not configured");
    if (!tracing && !python) throw Error("Preview interpreter not configured");
    // A recipe fingerprint sorts object keys. The compiler observes material order,
    // so only reuse a compiled scene on an exact ordered input match.
    const input = JSON.stringify(recipe);
    let canonical;
    if (latest?.input !== input) {
      const scene = compileStudio(recipe);
      const bytes = exportGLB(scene).bytes;
      canonical = serializeScene(scene);
      const ids = { recipe: await fingerprint(recipe), scene: sha(canonical), glb: sha(bytes) };
      const sample = compileSampler(scene, scene.clips[0]?.id ?? null);
      latest = { input, scene, bytes, ids, sample };
    }
    const { scene, bytes, ids } = latest;
    if (!tracing && options.part !== null && !scene.meshes.some((m) => m.id === options.part))
      throw Error("Unknown component");
    if (options.timeMs && !scene.clips.length) throw Error("No animation in this model");
    if (options.timeMs && options.timeMs > scene.clips[0].durationMs)
      throw Error("Outside the motion timeline");
    const common = { ...ids, options };
    if (tracing) {
      const { size, samples, zoom, exposure, light } = options;
      const gpu = options.device === "cuda" ? hardware : undefined;
      const render = await createStudioRenderer({
        python: tracePython,
        root,
        gpu,
        size,
        samples,
        zoom,
        exposure,
        light: (light * Math.PI) / 180,
        profile: {
          previewSamples: 0,
          denoise: options.denoise,
          bloom: options.bloom,
          lens: options.lens,
          aperture: options.aperture,
          focus: options.focus,
        },
      });
      const png = await render({ bytes });
      return image(
        png,
        {
          ...common,
          ...(gpu
            ? { backend: "mitsuba-cuda", device: "CUDA", gpu }
            : { backend: "mitsuba-scalar", device: "CPU" }),
          renderer: render.identity,
          views: 6,
          perViewSize: size,
        },
        1800,
        1200,
      );
    }
    browser ??= launch(python);
    let result;
    // Browser and Node math libraries can differ on trigonometric edge cases.
    // Transfer actual compiled geometry once. Verify on the drawing side too.
    const compiled =
      displayed === ids.scene
        ? undefined
        : gzipSync(canonical ?? serializeScene(scene), { level: 1 }).toString("base64");
    const pose = latest.sample(options.timeMs);
    const rest = compiled ? latest.sample(0) : undefined;
    try {
      result = await browser.send({ compiled, revision: common.scene, options, pose, rest });
    } catch (error) {
      await browser.close();
      browser = undefined;
      displayed = undefined;
      throw error;
    }
    displayed = undefined;
    if (result.error) throw Error(result.error);
    const { data, revision, ...extra } = result;
    if (revision !== common.scene) throw Error("Stale preview");
    displayed = revision;
    return image(
      Buffer.from(data, "base64"),
      { ...common, ...extra, backend: "three-webgl2" },
      options.size,
      options.size,
    );
  }
  function filmRender(draft, options) {
    if (closed || !python) throw Error("Film renderer unavailable");
    const job = queue.then(async () => {
      // Always establish fresh rest-pose bounds. Preview may have been fitted at
      // a different clip time, even when the two scene digests are identical.
      displayed = undefined;
      const { scene, film, digest } = draft;
      const canonical = serializeScene(scene);
      if (sha(canonical) !== digest || film.cut.revision !== digest) throw Error("Stale film scene");
      const production = sha(JSON.stringify(film));
      const compiled = gzipSync(canonical, { level: 1 }).toString("base64");
      const rest = compileSampler(scene, null)(0);
      browser ??= launch(python);
      let result;
      try {
        result = await browser.send({ revision: digest, film, production, options, compiled, rest },
          options.frames ? 60000 : 600000);
      } catch (error) {
        await browser.close();
        browser = undefined;
        throw error;
      }
      if (result.error) throw Error(result.error);
      const { data, revision, ...extra } = result;
      if (revision !== digest || extra.production !== production) throw Error("Stale film reply");
      const receipt = { ...extra, scene: digest };
      const bytes = Buffer.from(data, "base64");
      if (!options.frames) return { bytes, receipt };
      return image(bytes, receipt, Math.min(2, options.frames.length) * 480,
        Math.ceil(options.frames.length / 2) * 270);
    });
    queue = job.catch(() => {});
    return job;
  }
  async function submit(recipe, options, trace) {
    if (closed) throw Error("Renderer closed");
    const config = settings(options, trace);
    const source = structuredClone(recipe);
    const job = queue.then(() => run(source, config, trace));
    queue = job.catch(() => {});
    return job;
  }
  return {
    cuda: !!hardware,
    dailies: (draft, frames, view) => filmRender(draft, view === undefined ? { frames } :
      { frames, view: structuredClone(view), nodes: inspectionNodes(draft, view) }),
    movie: (draft, width) => filmRender(draft, { width }),
    preview: (recipe, options = {}) => submit(recipe, options, false),
    trace: (recipe, options = {}) => submit(recipe, options, true),
    async close() {
      closed = true;
      await queue;
      await browser?.close();
      browser = latest = undefined;
    },
  };
}
