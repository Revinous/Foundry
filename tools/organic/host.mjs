// Opt-in, one-shot source host. Accept only a private host packet over stdin.
// The artist may propose declarative edits, never a renderer command.
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {writeFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {existsSync} from "node:fs";
import {direct} from "./direct.mjs";
import {check,bytes,inspectTake,key,sha} from "./evidence.mjs";

async function run({root,config,request,render}) {
  const result=await direct(root,config,request);
  if(request.action!=="bake"||!render) return result;
  const {output,receipt}=result;
  const {frame,width,samples,python,cuda,seconds}=render;
  check([frame,width,samples,seconds].every(Number.isSafeInteger)&&frame>=0&&frame<receipt.proof.frames&&
    width>0&&width%16===0&&samples>0&&seconds>0,"Invalid trace policy");
  const film=join(output,"source.film.json"),world=join(output,"source.world.json");
  const frames=join(root,"still-"+key({frame,width,samples,cuda,world:receipt.proof.worldSha256,pin:render.pin}));
  if(!existsSync(frames)){
    await promisify(execFile)(python,["-I","-B",fileURLToPath(new URL("../offline/film.py",import.meta.url)),
      film,frames,"--world",world,"--start",String(frame),"--count","1","--steps","1",
      "--width",String(width),"--samples",String(samples),"--timeout",String(seconds),"--denoise",
      ...(cuda?["--cuda"]:[])],{windowsHide:true}).catch(async e=>{
        // Keep renderer diagnostics private. Do not return file paths or
        // native stderr to agents, even when a local trace is rejected.
        await writeFile(join(root,"trace-"+randomUUID()+".log"),
          String(e.stderr||e.code).slice(-3072),{flag:"wx"});
        throw e;
      });
  }
  const proof=await inspectTake({film,world,frames});
  const image=join(frames,String(frame).padStart(6,"0")+".png");
  const trace=JSON.parse(await bytes(join(frames,"receipt.json"),proof.traceReceipt));
  check(proof.start===frame&&proof.stop===frame+1&&proof.filmSha256===receipt.proof.filmSha256&&
    trace.width===width&&trace.samples===samples&&trace.steps===1&&trace.denoise===true&&
    trace.variant===(cuda?"cuda_ad_rgb":"scalar_rgb"),"Wrong inspection policy");
  const timing=key({frame,frames:trace.length,fps:trace.fps,shot:trace.frames[0].shot,
    samples:trace.frames[0].layers.map(({timeMs,local,look})=>[timeMs,local,look.shutter])});
  return {proof,receipt,image,timing,sha256:sha(await bytes(image,trace.frames[0].png))};
}
const chunks=[];
for await(const chunk of process.stdin)chunks.push(chunk);
try{
  console.log(JSON.stringify(await run(JSON.parse(Buffer.concat(chunks)))));
}catch(e){
  console.log(JSON.stringify({error:e?.code??"invalid production",step:e?.name,diagnostic:e?.diagnostic}));
  process.exitCode=1;
}
