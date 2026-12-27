import test from "node:test";
import assert from "node:assert/strict";
import { applyBuild, buildGuide } from "../tools/workshop/creative-build.mjs";
import { timepiece } from "../examples/realism/timepiece.mjs";
import { createProduction, samplePose } from "../dist/index.js";

test("procedural copies use parent motion and survive reconstruction",async()=>{
  const {scene,world,cut}=await timepiece();
  const command={...buildGuide.example,parent:"second"};
  const copy=structuredClone(scene);
  await applyBuild(scene,world,command);
  await applyBuild(copy,world,JSON.parse(JSON.stringify(command)));
  const production=await createProduction(scene);
  cut.revision=production.revision;
  assert.equal((await createProduction(copy)).save(cut),production.save(cut));
  assert.equal(scene.nodes.at(-1).id,"stud-2");
  assert.equal(scene.nodes.at(-1).parentId,"second");
  const coords=scene.meshes.at(-1).positions.filter((_,i)=>!(i%3));
  assert.ok(Math.abs((Math.max(...coords)+Math.min(...coords))/2-.004)<1e-7);
  const matrix=t=>samplePose(scene,"movement",t).nodes.at(-1).worldMatrix;
  assert.notDeepEqual(matrix(0),matrix(1000));
});

test("independent added rotor preserves existing tracks",async()=>{
  const {scene}=await timepiece();
  const command={op:"build",program:{version:1,materials:{steel:["#888899",.8,.27]},
    joints:[["rotor",[0,0,0],[0,0,1],4,{kind:"rotor",easing:"linear",keys:[[0,0],[1,360]]}]],
    parts:[["rod","steel",["cylinder",[0,0,0],[0,5,0],.16],"rotor"]]}};
  const previous=structuredClone(scene.clips[0].tracks);
  await applyBuild(scene,{},command);
  assert.deepEqual(scene.clips[0].tracks.slice(0,-1),previous);
  assert.equal(scene.clips[0].tracks.at(-1).nodeId,"rotor");
});

test("incompatible builds leave host unchanged",async()=>{
  const {scene}=await timepiece();
  const before=structuredClone(scene);
  for(const patch of [{units:"cm"},{parent:"missing"},{file:"no"},
    {program:{...buildGuide.example.program,parts:[["hour","bronze",["ellipsoid",[0,0,0],[1,1,1]]]]}},
    {program:{...buildGuide.example.program,parts:[{repeat:513,index:"i",parts:buildGuide.example.program.parts}]}},
    {timeline:{kind:"rigid",part:"stud-1",timeMs:500}}]){
    await assert.rejects(applyBuild(scene,{}, {...buildGuide.example,...patch}));
  }
  assert.deepEqual(scene,before);
});

test("gravity pose and translation timeline use Studio millimetres",async()=>{
  const program={version:1,materials:{ink:["#345566",.1,.7]},
    parts:[["ball","ink",["ellipsoid",[0,80,0],[10,10,10]]]]};
  const spec={kind:"rigid",part:"ball",timeMs:200};
  const first=await timepiece(),second=await timepiece();
  await applyBuild(first.scene,{}, {op:"build",program,pose:spec});
  const heights=first.scene.meshes.at(-1).positions.filter((_,i)=>i%3===1);
  assert.ok(Math.min(...heights)>=-1e-5 && Math.max(...heights)<.07);
  await applyBuild(second.scene,{}, {op:"build",program,timeline:{...spec,timeMs:4000}});
  const track=second.scene.clips[0].tracks.at(-1);
  assert.equal(track.nodeId,"ball");
  assert.equal(track.channel,"translation");
  assert.ok(track.keys.some(k=>k.value[1]<-.06));
});
