import {readFileSync as read,writeFileSync} from "node:fs";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {openGNM} from "../modeling/character/gnm-head.mjs";
import {clayBust} from "../modeling/character/clay-bust.mjs";
import {fitPortrait} from "../modeling/character/dense-fit.mjs";
import {closeContact} from "../modeling/character/clay-contact.mjs";
import {validateScene,exportGLB} from "../dist/index.js";
import assert from "node:assert/strict";

const [dir,name]=process.argv.slice(2),file=n=>join(dir,n);
const obs=n=>JSON.parse(read(file("../"+n+".json")));
const sha=v=>createHash("sha256").update(v).digest("hex");
const models=["fit","fitClosed","gnmFit","gnmFinal"];
if(!name){
  const records=[];
  for(let i=0;i<5;i++)for(const n of models.slice(i%4).concat(models.slice(0,i%4))){
    records.push(JSON.parse(execFileSync(process.execPath,[fileURLToPath(import.meta.url),dir,n])));
  }
  writeFileSync(file("resources.json"),JSON.stringify(records,null,2));
  for(const n of models){
    const rows=records.filter(x=>x.name===n);
    console.log(n,Object.fromEntries(Object.keys(rows[0]).filter(k=>typeof rows[0][k]==="number")
      .map(k=>[k,Number(rows.map(r=>r[k]).sort((a,b)=>a-b)[2].toFixed(2))])));
  }
}else{
  assert(models.includes(name));
  const gnm=name.startsWith("gnm"),extra=name==="gnmFinal",target=obs("reference");
  assert.equal(sha(read(file("../../reference.png"))),target.image);
  const source=obs(gnm?"gnmNeutral":"neutral"),second=extra?obs("gnmIdentity"):null;
  assert.equal(sha(read(file(gnm?"gnmNeutral.png":"../anatomy/neutral.png"))),source.image);
  if(extra)assert.equal(sha(read(file("gnmIdentity.png"))),second.image);
  const start=performance.now(),cpu=process.cpuUsage();
  const provider=gnm?openGNM(read(file("gnm_head.npz"))):null;
  let c=gnm?provider.build():clayBust(f=>read(file("../anatomy/"+f)));
  const built=performance.now();
  if(gnm){
    const direction=extra?provider.estimateIdentity({source,target}):{};
    c=provider.fit(direction,{source:second??source,target});
  }else{
    fitPortrait(c,{source,target});
    if(name==="fitClosed")c=closeContact(c);
  }
  const end=performance.now(),used=process.cpuUsage(cpu);
  const metrics={name,build:built-start,fit:end-built,total:end-start,cpuMs:(used.user+used.system)/1000,
    peakMiB:process.resourceUsage().maxRSS/1024,triangles:c.scene.meshes.reduce((s,m)=>s+m.indices.length/3,0)};
  const raw=JSON.stringify(c);
  if(gnm){
    validateScene(c.scene);
    const replay=provider.reopen(JSON.parse(JSON.stringify(c.recipe)),{source:second??source,target});
    assert.equal(sha(JSON.stringify(replay)),sha(raw));
    assert.equal(sha(exportGLB(c.scene).bytes),sha(exportGLB(replay.scene).bytes));
  }else assert.equal(sha(raw),sha(read(file("../anatomy/"+name+".json"))));
  writeFileSync(file(name+".json"),raw);
  console.log(JSON.stringify(metrics));
}
