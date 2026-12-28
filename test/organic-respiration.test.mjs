import {test} from "node:test";
import assert from "node:assert/strict";
import {buildPerformance,measurePerformance,retargetPerformance} from "../modeling/performance/index.mjs";
import {anthropometry} from "../modeling/performance/motion.mjs";
import {checkRespiration} from "../modeling/performance/respiration.mjs";
import {compileSampler} from "../dist/index.js";

const respiration={upper:[[0,0],[.2,4],[.4,0],[1,0]],lower:[[0,0],[.4,0],[.5,5],[.6,0],[1,0]],
  abdomen:[[0,0],[.6,0],[.8,6],[1,0]]};
test("respiration rejects incomplete, duplicate and non-finite knots",()=>{
  for(const c of [{},{lung:[[0,1],[1,0]]},{upper:[[0,0],[.9,2]]},{upper:[[0,0],[0,2],[1,0]]},
    {abdomen:[[0,NaN],[1,2]]},{upper:[[0,0],[,.2],[1,0]]}])assert.throws(()=>checkRespiration(c),/respiration/);
});
for(const options of [{variant:"amber",height:1.72,load:1},{variant:"cedar",height:1.866,legRatio:.976,armRatio:1.024,load:0}]){
 test("regional breath preserves neck and existing morphs with contacts on "+options.variant,t=>{
  const controls={...options,gripStyle:"wrapped",weightShift:1,drape:.78,tailoring:.96,step:.255,lift:.12};
  const base=buildPerformance(controls);
  const take=buildPerformance({...controls,respiration});
  const mesh=take.scene.meshes.find(m=>m.id==="wool");
  const b=anthropometry(take.controls);
  const at=scene=>compileSampler(scene,"carry");
  const before=at(base.scene),after=at(take.scene);
  const sample=(key,id)=>key.meshSamples.find(m=>m.meshId===id).positions;
  for(const [f,region] of [[0,-1],[.2,0],[.5,1],[.8,2],[1,-1]]){
    const time=take.controls.durationMs*f;
    const a=before(time),z=after(time);
    for(const id of ["face","neck","knit",...(options.variant==="amber"?["brass"]:[])])assert.deepEqual(sample(a,id),sample(z,id));
    const p=sample(a,"wool"),q=sample(z,"wool");
    let peak=0;
    for(let i=0;i<p.length;i+=3){
      const d=Math.hypot(p[i]-q[i],p[i+2]-q[i+2])*b.k*1000;
      const y=(-mesh.positions[i+1]-.235)/((b.eyes/b.k-20)*.001-.235);
      if(region<0||y<=[0,.2,.44][region]||y>=[.4,.7,1][region])assert.ok(d<1e-7);
      peak=Math.max(peak,d);
    }
    if(region>=0)assert.ok(peak>3&&peak<=6.0001);
  }
  const restored=retargetPerformance(JSON.parse(JSON.stringify(take.controls)),{});
  const garment=s=>s.scene.clips[0].meshSamples.filter(m=>["wool","welt"].includes(m.meshId));
  assert.deepEqual(garment(restored),garment(take));
  const proof=measurePerformance(restored,{steps:2});
  assert.deepEqual(proof.violations,[]);
  t.diagnostic(JSON.stringify({samples:proof.samples,mm:proof.mm}));
 });
}
