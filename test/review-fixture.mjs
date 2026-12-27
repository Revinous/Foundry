// Only receipt plumbing is simulated. Film edits, opening, hashing, sample
// generation, filesystem journal and policy enforcement are real.
import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {mkdtemp,mkdir,rm,writeFile,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {execFileSync} from "node:child_process";
import {createProduction} from "../dist/index.js";
import {prepare} from "../tools/offline/film-plan.mjs";
import {sha} from "../tools/organic/evidence.mjs";
import {criteria, openReview, inspectTake, compareTakes, resolveReferences, releaseReferences, contextFor, reportTrials} from "../tools/organic/review.mjs";

const brief="A brass relief against a neutral slate surface";
const scope="sample";
const roles=["scale","surface","motion"];
const expires="2090-01-01T00:00:00Z";
function reference(role){
  const bytes=Buffer.from("fixture "+role);
  return {role,id:role,source:"controlled fixture",terms:"local evaluation",camera:"known fixture",
    uncertainty:"not visual evidence",rights:{scope,receipt:role,context:true,review:true,retention:"session",expires},
    sha256:sha(bytes),bytes};
}
const resolve=(supplied=roles.map(reference))=>resolveReferences({scope,brief,supplied});

const usage=receipt=>({receipt,elapsedMs:10,tokens:1,interventions:0});
async function encode(draft,tag,changes={}) {
  const folder=draft.film+".test";
  await mkdir(folder);
  const source=await readFile(draft.film);
  const world=JSON.parse(await readFile(draft.world)).world;
  const config={start:0,count:0,width:32,height:18,steps:1};
  const {plan,sample}=await prepare(source.toString(),world,config);
  const filmSha256=sha(source);
  const engine=sha("engine"), variant="scalar_rgb";
  const modules=Object.fromEntries(["film.py","film-worker.py","film-plan.mjs","bridge.py","daylight.py","stage.py","imaging.py","render.py"].map(name=>[name,sha(name)]));
  const frames=[];
  for(let i=0;i<plan.frames;i++){
    const png=Buffer.alloc(25);
    Buffer.from("89504e470d0a1a0a","hex").copy(png);
    png.writeUInt32BE(32,16);png.writeUInt32BE(18,20);png[24]=tag;
    const log='Rendering using the "scalar_rgb" variant. Rendering finished.';
    const stem=join(folder,String(i).padStart(6,"0"));
    await writeFile(stem+".png",png);
    await writeFile(stem+"-0.log",log);
    const {shot,local,look,optics,camera,timeMs}=sample(i).samples[0];
    frames.push({frame:i,shot,png:sha(png),layers:[{seed:0,local,timeMs,camera,look,optics,log:sha(log),raw:engine,trace:engine,pose:engine}]});
  }
  const receipt=JSON.stringify({version:1,filmSha256,revision:plan.revision,width:32,height:18,variant,engine,
    modules,runtime:{mitsuba:"test"},fps:plan.fps,length:plan.frames,world,frames,start:0,stop:plan.frames,
    samples:8,steps:1,denoise:false,bounces:3,...changes});
  const movie=Buffer.concat([Buffer.alloc(4),Buffer.from("ftyp"),Buffer.of(tag)]);
  await writeFile(join(folder,"receipt.json"),receipt);
  await writeFile(join(folder,"film.mp4"),movie);
  await writeFile(join(folder,"delivery.json"),JSON.stringify({filmSha256,traceReceipt:sha(receipt),frames:plan.frames,
    width:32,height:18,fps:plan.fps,start:0,movie:sha(movie)}));
  return {film:draft.film,world:draft.world,frames:folder,video:folder,usage:usage("render")};
}
function reviewer({seed=true,score=86,changes={},regress=false}={}){
  let calls=0;
  return {identity:"independent",get calls(){return calls;},
    async render(draft){ calls++; return encode(draft,3,changes); },
    async verify({proof}){return {receipt:sha("clearance"),take:proof.id,checks:{contacts:true}};},
    async screen({movies}){
      assert.equal(movies.length,3);
      assert(movies.every(m=>Object.keys(m).length===2 && !m.path));
      return {usage:usage("playback"),items:movies.map(({token})=>({token,motion:"motion inspected",fullSpeed:true,frame:1}))};
    },
    async assess({screens,references}){
      assert.equal(references.length,3);
      return {usage:usage("review"),items:screens.map(({token,images})=>{
        const tag=images[0].bytes.at(-1);
        return {token,score:tag===3?score:75,answers:criteria.map(criterion=>({
          criterion,frame:0,observation:"fixture result "+tag,confidence:"high",remedy:"retry",
          verdict:(criterion==="surfaces" && (tag===1 || tag===2&&seed)) || (criterion==="action" && regress && tag===3)?"block":"pass"}))};
      })};
    }};
}


export {brief,scope,resolve,usage,encode,reviewer};
