// Trusted host only. Isolate native imports from the package and provider environment.
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { stat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { importGLB } from "../../dist/index.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const sha = b => createHash("sha256").update(b).digest("hex");

async function version() {
  const files = [];
  for (const path of [here, resolve(here,"../../dist")]) {
    for (const name of (await readdir(path)).sort()) {
      if (/\.(js|mjs|py|txt)$/.test(name)) files.push([name, sha(await readFile(join(path, name)))]);
    }
  }
  return sha(JSON.stringify(files));
}

async function trace(python, cwd, spec, signal, onProgress) {
  signal?.throwIfAborted();
  const env = Object.fromEntries(["SystemRoot","WINDIR","TEMP","TMP","PATH"].map(k => [k,process.env[k]]));
  const arg = spec === null ? "--probe-cuda" : JSON.stringify(spec);
  const worker = spawn(python, ["-I","-B",join(here,"studio.py"), arg], {
    cwd, env, windowsHide:true, stdio:["ignore","pipe","pipe"]
  });
  let errors = "";
  worker.stderr.on("data", b => { errors = (errors + b).slice(-2500); });
  const done = new Promise((accept, reject) => {
    worker.on("error", reject);
    worker.on("close", code => code === 0 ? accept() : reject(Error("Studio trace failed " + errors)));
  });
  // Let bounded native jobs drain on cancellation so no orphan can publish a late image.
  let gpu;
  const progress = async () => {
    for await (const line of createInterface({ input:worker.stdout })) {
      if (spec === null) {
        if (gpu) throw Error("Unexpected CUDA probe output");
        gpu = JSON.parse(line);
        continue;
      }
      const {index,samples} = JSON.parse(line);
      if (!Number.isInteger(index) || index < 0 || index > 5) throw Error("Invalid preview");
      if (!signal?.aborted && onProgress)
        await onProgress({index,samples,preview:await readFile(join(cwd,"preview"+index+".png"))});
    }
  };
  const results = await Promise.allSettled([done, progress()]);
  signal?.throwIfAborted();
  for (const result of results) if (result.status === "rejected") throw result.reason;
  return gpu;
}

const verified = new WeakSet();
export async function probeCuda(python, root) {
  await mkdir(root, { recursive:true, mode:0o700 });
  const tmp = await mkdtemp(join(root, ".probe-"));
  try {
    const gpu = await trace(python,tmp,null);
    if (gpu?.variant !== "cuda_ad_rgb" || typeof gpu.model !== "string" || !gpu.model ||
        !Number.isSafeInteger(gpu.driver) || gpu.driver <= 0 || !/^[a-f0-9]{64}$/.test(gpu.engine))
      throw Error("Missing hardware identity");
    verified.add(Object.freeze(gpu));
    return gpu;
  } catch (cause) {
    throw Error("CUDA probe failed: " + cause.message, { cause });
  } finally {
    await rm(tmp,{recursive:true,force:true});
  }
}

export async function createStudioRenderer({
  python, root, samples=96, size=480, timeout=180, exposure=1, light=-.75, zoom=1,
  profile={previewSamples:8,denoise:true}, hdr, onProgress, gpu
}) {
  if (gpu !== undefined && !verified.has(gpu)) throw Error("Unverified CUDA runtime");
  if (!Number.isSafeInteger(size) || size < 1 || size > 4096 || !Number.isSafeInteger(samples) ||
      samples < 1 || ![timeout, exposure, light, zoom].every(Number.isFinite) || timeout <= 0)
    throw Error("Invalid capture settings");
  if (hdr && (await stat(hdr)).size > 4096*2048*12 + 128) throw Error("Oversized HDR map");
  const sky = hdr ? await readFile(hdr) : null;
  const cfg = {adapter:await version(),samples,size,timeout,exposure,light,zoom,
    profile:structuredClone(profile),hdr:sky ? sha(sky) : null};
  if (gpu) cfg.gpu = gpu;
  const identity = (gpu ? "mitsuba-cuda-v1-" : "mitsuba-scalar-v1-") + sha(JSON.stringify(cfg));
  const directory = resolve(root, identity);
  const executable = resolve(python);
  await mkdir(directory, {recursive:true,mode:0o700});
  async function render({bytes,signal}) {
    signal?.throwIfAborted();
    const glb = Buffer.from(bytes);
    const id = sha(glb);
    const {scene} = importGLB(glb);
    const spec = {...cfg,duration:scene.clips[0]?.durationMs ?? 0};
    const components = scene.nodes.filter(n=>n.meshId).map(n=>n.id);
    const dest = join(directory,id);
    async function verify(tmp) {
      const png = await readFile(join(tmp,"sheet.png"));
      const data = JSON.parse(await readFile(join(tmp,"visual.json")));
      if (JSON.stringify(data.components) !== JSON.stringify(components) || sha(await readFile(join(tmp,"input.glb"))) !== id || data.glb !== id || data.sha !== sha(png) || data.frames.length !== 6 ||
          JSON.stringify(data.spec) !== JSON.stringify(spec) || cfg.adapter !== await version())
        throw Error("Renderer or capture changed");
      for (let i=0;i<6;i++) {
        const folder = join(tmp,String(i));
        const receipt = await readFile(join(folder,"receipt.json"));
        const r = JSON.parse(receipt);
        if (r.device !== (gpu?.variant ?? "scalar_rgb") || JSON.stringify(r.gpu) !== JSON.stringify(gpu))
          throw Error("Frame device mismatch");
        if (gpu) {
          if (r.rendererSha256 !== gpu.engine) throw Error("CUDA engine mismatch");
          for (const name of [...(cfg.profile.previewSamples ? ["pass0","pass1"] : ["beauty"]), "mask","ids"]) {
            const log = await readFile(join(folder,name+".log"));
            if (sha(log) !== r.hashes[name+".log"] || !log.includes('Rendering using the "cuda_ad_rgb" variant.') ||
                !log.includes("OptiX ready.") || !log.includes("Rendering finished."))
              throw Error("CUDA execution evidence mismatch");
          }
        }
        if (r.count !== components.length || data.frames[i].ids !== r.hashes["ids.png"] ||
            data.frames[i].ids !== sha(await readFile(join(folder,"ids.png"))) || r.sourceSha256 !== id || r.samples !== samples || r.hashes["beauty.png"] !== data.frames[i].image ||
            r.timeMs !== data.frames[i].timeMs || data.frames[i].index !== i || data.frames[i].receipt !== sha(receipt) ||
            data.frames[i].image !== sha(await readFile(join(folder,"beauty.png"))))
          throw Error("Frame evidence mismatch");
      }
      signal?.throwIfAborted();
      return png;
    }
    // One verified sheet per scene and capture recipe, even across independent studies.
    const cached = await stat(dest).catch(e => {
      if (e.code !== "ENOENT") throw e;
    });
    if (cached) return verify(dest);
    const tmp = await mkdtemp(join(directory,".work-"));
    try {
      await writeFile(join(tmp,"input.glb"),glb);
      if (sky) await writeFile(join(tmp,"sky.pfm"),sky);
      await trace(executable,tmp,spec,signal,onProgress);
      const manifest = join(tmp,"visual.json");
      const data = JSON.parse(await readFile(manifest));
      await writeFile(manifest, JSON.stringify({...data, components}, null, 2));
      const png = await verify(tmp);
      await rename(tmp,dest);
      return png;
    } finally {
      await rm(tmp,{recursive:true,force:true});
    }
  }
  return Object.defineProperties(render,{identity:{value:identity},directory:{value:directory}});
}
