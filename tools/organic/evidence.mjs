// Paths come from the trusted host, never from the scene, reviewer or search results.
import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { canonicalJSON } from "../../dist/scene.js";
import { openProduction, filmLookChannels } from "../../dist/index.js";
import { validateWorld } from "../offline/film-plan.mjs";

export const sha = bytes => createHash("sha256").update(bytes).digest("hex");
export const key = data => sha(canonicalJSON(data));
export const digest = s => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
export const text = s => typeof s === "string" && s.trim().length > 0;
export function check(ok, why) {
  if (!ok) throw Error(why);
}
export async function bytes(file, expected) {
  check((await lstat(file)).isFile(), "Missing regular file");
  const data = await readFile(file);
  if (expected !== undefined) check(digest(expected) && sha(data) === expected, "Stale artifact " + file);
  return data;
}
const read = async path => JSON.parse(await bytes(path));
const time = i => String(i).padStart(6, "0");
const defaults = Object.fromEntries(Object.entries(filmLookChannels).map(([k,v]) => [k,v[2]]));
const gradeDefaults = {exposureEV:0,warmth:0,tint:0,contrast:1.08,saturation:1,rolloff:.4,black:.002,vignette:.1};

function frameSize(file,width,height) {
  return file.length >= 24 && file.subarray(0,8).toString("hex") === "89504e470d0a1a0a" &&
    file.readUInt32BE(16) === width && file.readUInt32BE(20) === height;
}

async function checkGrade(folder,row,receipt) {
  const {denoise,width,height,world,modules} = receipt;
  const {grade,frame,layers,linear,neutral,unfiltered} = row;
  check(["grade.py","surfaces.py","native.py","checkpoint.py"].every(name=>digest(modules[name])),
        "Missing finishing module identity");
  check(digest(linear) && digest(neutral) && (!denoise || digest(unfiltered)), "Missing grade source hashes");
  const bloom = layers.reduce((sum,layer)=>sum+layer.look.bloom,0)/layers.length;
  check(grade?.display==="sRGB" && grade.settings && key(grade.settings)===key({...gradeDefaults,...world.grade}) &&
        Number.isFinite(grade.bloom) && Math.abs(grade.bloom-bloom)<1e-12 &&
        Number.isFinite(grade.peak) && grade.peak>=0, "Stale grade settings");
  const base = join(folder,time(frame));
  check(frameSize(await bytes(base+".neutral.png",neutral),width,height),"Wrong neutral display dimensions");
  const header = Buffer.from(`PF\n${width} ${height}\n-1\n`);
  async function verifyLinear(suffix,hash) {
    const data = await bytes(base+suffix,hash);
    check(data.length===header.length+width*height*12 && data.subarray(0,header.length).equals(header),
          "Wrong linear frame format");
  }
  await verifyLinear(".linear.pfm",linear);
  if (denoise) await verifyLinear(".raw.pfm",unfiltered);
}

export async function sourceOf({film,world}) {
  const content = await bytes(film), filmSha256 = sha(content);
  const {production,cut} = await openProduction(content.toString());
  const scene = production.scene();
  const binding = world ? await read(world) : {filmSha256,world:{}};
  check(binding.filmSha256 === filmSha256, "World belongs to a different film");
  validateWorld(scene,binding.world);
  return {production,scene,cut,filmSha256,world:binding.world};
}

export async function inspectTake(paths) {
  const {frames,video} = paths;
  const {production,scene,cut,filmSha256,world} = await sourceOf(paths);
  const film = production.compile(cut);
  const receipt = await bytes(join(frames,"receipt.json"));
  const r = JSON.parse(receipt);
  const {width,height,fps,start,stop,samples,steps,bounces,denoise,variant,gpu,engine,modules,runtime} = r;
  const plugins = r.plugins;
  if (plugins !== undefined) check(plugins && typeof plugins==="object" && !Array.isArray(plugins) &&
    Object.keys(plugins).length && Object.values(plugins).every(digest), "Invalid renderer plugin identities");
  check(r.version === 1 && r.filmSha256 === filmSha256 && r.revision === production.revision &&
        r.length === film.frames && fps === film.fps && key(r.world) === key(world), "Stale trace identity");
  check([width,height,start,stop,samples,steps,bounces].every(Number.isSafeInteger) &&
        width*9 === height*16 && height > 0 && typeof denoise === "boolean" &&
        start >= 0 && stop > start && stop <= film.frames && r.frames.length === stop-start &&
        samples > 0 && steps > 0 && bounces > 0, "Invalid trace policy or missing frames");
  check(digest(engine) && ["scalar_rgb","cuda_ad_rgb"].includes(variant) &&
        (variant !== "cuda_ad_rgb" || (gpu?.variant === variant && gpu.engine === engine && text(gpu.model))) &&
        runtime?.mitsuba && ["film.py","film-worker.py","film-plan.mjs","bridge.py","daylight.py","stage.py","imaging.py","render.py"]
          .every(module => digest(modules?.[module])) && Object.values(modules).every(digest), "Missing renderer identity");
  const images = [], observed = [];
  for (let i=start; i<stop; i++) {
    const {frame,shot,png,layers} = r.frames[i-start];
    const base = film.sample(i);
    const count = base.look?.shutter ? steps : 1;
    check(frame === i && shot === base.shot && layers.length === count && digest(png), "Unmatched frame or shutter count");
    const file = await bytes(join(frames,time(i)+".png"),png);
    check(frameSize(file,width,height), "Wrong PNG size");
    if (world.grade) await checkGrade(frames,r.frames[i-start],r);
    images.push(png);
    for (let j=0; j<count; j++) {
      const layer = layers[j], {local,timeMs,look,camera,optics,seed} = layer;
      const sample = count === 1 ? base : base.subframe(((j+.5)/count-.5)*base.look.shutter/360);
      check([layer.raw,layer.pose,layer.trace,layer.log].every(digest) && seed === j &&
            timeMs === sample.pose.timeMs && local === sample.local && camera.width === width &&
            camera.height === height && optics.lens === sample.camera.lens &&
            key(look) === key(sample.look ?? defaults), "Unbound exposure");
      const log = (await bytes(join(frames,time(i)+"-"+j+".log"),layer.log)).toString();
      check(log.includes('Rendering using the "' + variant + '" variant.') && log.includes("Rendering finished.") &&
            (variant !== "cuda_ad_rgb" || log.includes("OptiX ready.")), "Missing native trace evidence");
      observed.push({local,timeMs,look,camera,optics,seed});
    }
  }
  const traceReceipt = sha(receipt);
  let movie = null, delivery = null;
  if (video) {
    const data = await bytes(join(video,"delivery.json"));
    delivery = sha(data);
    const d = JSON.parse(data);
    check(d.filmSha256 === filmSha256 && d.traceReceipt === traceReceipt && d.frames === stop-start &&
          d.start === start && d.width === width && d.height === height && d.fps === fps &&
          digest(d.movie), "Stale movie receipt");
    movie = d.movie;
    const mp4 = await bytes(join(video,"film.mp4"),movie);
    check(mp4.subarray(4,8).toString() === "ftyp", "Missing MP4 header");
  }
  const {revision,...shots} = cut;
  const controls = {
    cut:key(shots), cameraAndLight:key(observed), world:key(world),
    timeline:key(scene.clips), device:key({variant,gpu,runtime,engine,modules,...(plugins?{plugins}:{})}),
    policy:key({width,height,fps,start,stop,samples,steps,bounces,denoise}),
  };
  const id = key({filmSha256,traceReceipt,delivery});
  return {id,filmSha256,revision,controls,traceReceipt,delivery,movie,images,variant,width,height,
    fps,start,stop,complete:start===0 && stop===film.frames && !!movie,
    seconds:(stop-start)/fps, exposures:observed.length,primarySamples:width*height*samples*observed.length};
}

export function matched(base,candidate) {
  const differences = Object.keys(base.controls).filter(k=>base.controls[k] !== candidate.controls[k]);
  const changedFrames = candidate.images.flatMap((v,i)=>base.images[i]===v?[]:[i+candidate.start]);
  return {matched:!differences.length,differences,changedFrames,base:base.id,candidate:candidate.id};
}
export async function compareTakes(base,candidate) {
  return matched(await inspectTake(base),await inspectTake(candidate));
}
