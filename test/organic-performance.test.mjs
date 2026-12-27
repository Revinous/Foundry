import assert from "node:assert/strict";
import test from "node:test";
import { createProduction,openProduction,compileSampler } from "../dist/index.js";
import {validateWorld} from "../tools/offline/film-plan.mjs";
import {buildPerformance,retargetPerformance,measurePerformance} from "../modeling/performance/index.mjs";
import {performance} from "../examples/realism/performance.mjs";

function checkContact(result){
  const evidence=measurePerformance(result,{steps:2});
  assert.equal(evidence.continuous,false);
  assert.deepEqual(evidence.violations,[]);
  for(const [name,gap] of Object.entries(evidence.mm))
    assert(gap < (name==="rigResidual"?1:.001),name+" gap "+gap+" mm");
  return evidence;
}

test("clothed actor steps between moving supports, lifts a prop and keeps the authored portrait",async t=>{
  const result=await performance();
  const {scene,cut,world,ticks,constraints,controls,spec}=result;
  validateWorld(scene,world);
  assert.equal(controls.face.version,1);
  assert.equal(scene.meshes.find(m=>m.id==="lip").positions.length,3*69*16);
  assert.equal(spec.chains.length,4);
  assert.equal(spec.deform.length,4);
  assert(constraints.every(row=>row.length===4 && row.every(c=>c.gap<1e-8)));
  assert(scene.clips[0].meshSamples.some(s=>s.meshId==="face"));
  assert(scene.clips[0].meshSamples.some(s=>s.meshId==="westBoot"));
  assert.equal(scene.clips[0].meshSamples.find(s=>s.meshId==="eastLeg").timesMs.length,ticks.length);
  const production=await createProduction(scene);
  const saved=production.save(cut);
  const restored=await openProduction(saved);
  assert.equal(restored.production.revision,production.revision);
  assert.deepEqual(restored.cut,cut);
  const proof=checkContact({...result,scene:restored.production.scene()});
  assert(proof.samples>3*cut.shots[0].frames);
  t.diagnostic(JSON.stringify(proof.mm));
  const at=compileSampler(scene,"carry");
  const p=(n,t)=>at(t*controls.durationMs).nodes.find(j=>j.id===n).worldMatrix.slice(12,15);
  assert(p("vessel",.5)[1]>p("vessel",0)[1]+.15);
  assert(p("vessel",1)[0]>p("vessel",0)[0]+.25);
  assert(p("eastFoot",.39)[1]>p("westFoot",.39)[1]+.04);
  assert(p("westFoot",.59)[1]>p("eastFoot",.59)[1]+.04);
  assert(Math.abs(p("eastHand",1)[2]-p("vessel",1)[2])>.22);
  // Deliberately move only one planted shoe. Binding and geometry checks
  // must observe actual pose data, not infer clearance from the controls.
  const shoe=scene.clips[0].tracks.find(t=>t.nodeId==="westFoot" && t.channel==="translation");
  shoe.keys[4].value[0]+=.01;
  const negative=measurePerformance(result,{steps:1});
  assert(negative.mm.slide>9.99 && negative.mm.rigResidual>9.99);
});

test("retarget changes anatomy, rise and platform motion while retaining grip",t=>{
  const c={height:1.866,legRatio:.976,armRatio:1.024,variant:"cedar",platform:-.05,rise:.055,step:.25};
  const result=retargetPerformance({version:1,variant:"amber",height:1.72},c);
  validateWorld(result.scene,result.world);
  const evidence=checkContact(result);
  assert.equal(result.controls.variant,"cedar");
  assert.equal(result.controls.height,c.height);
  t.diagnostic(JSON.stringify(evidence.mm));
  const reopened=retargetPerformance(JSON.parse(JSON.stringify(result.controls)),{});
  assert.deepEqual(reopened.controls,result.controls);
  assert.deepEqual(reopened.spec,result.spec);
});

test("hand camera tracks the prop and impossible reach is refused",async ()=>{
  const {scene,cut}=await performance({view:"hands",fps:8});
  const shot=cut.shots[0];
  assert.equal(shot.keys.length,shot.frames);
  assert(shot.keys.at(-1).aim[0]>shot.keys[0].aim[0]);
  assert.equal((await createProduction(scene)).compile(cut).frames,shot.frames);
  assert.throws(()=>buildPerformance({height:1.53,legRatio:.96,armRatio:.96,step:.32}),/Unreachable/);
  assert.throws(()=>buildPerformance({step:NaN}),/Invalid/);
  assert.throws(()=>buildPerformance({action:"guess"}),/Unknown/);
});
