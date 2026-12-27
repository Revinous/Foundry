import test from "node:test";
import assert from "node:assert/strict";
import {validateScene} from "../dist/index.js";
import {buildPerformance} from "../modeling/performance/index.mjs";
import {applyPhysics,inspectPhysics} from "../tools/workshop/creative-physics.mjs";

test("measures rigid proxy contact and fits sampled grip without editing adjacent digits",()=>{
  const {scene,world}=buildPerformance({gripStyle:"wrapped"});
  const contacts=()=>inspectPhysics(scene,world).contacts.filter(c=>c.target==="vessel");
  const first=contacts();
  assert.equal(first.filter(c=>c.id.startsWith("pad")).length,5);
  const read=()=>contacts().find(c=>c.id==="pad0");
  assert.deepEqual(read().intervals,[[650,1950]]);
  assert.ok(read().slip<1e-6);
  const pad=scene.clips[0].meshSamples.find(c=>c.meshId==="pad0");
  const original=structuredClone(pad.positions[0]);
  const other=first.find(c=>c.id==="pad1");
  const command={op:"contact",id:"pad0",target:"vessel",clip:"carry",startMs:590,endMs:2010,maxMove:.001,gap:.0005};
  assert.throws(()=>applyPhysics(scene,world,{...command,maxMove:.0001}),/displacement/);
  applyPhysics(scene,world,command);
  validateScene(scene);
  assert.ok(Math.abs(read().minGap-.0005)<1e-6);
  assert.deepEqual(pad.positions[0],original);
  assert.deepEqual(contacts().find(c=>c.id==="pad1"),other);
  applyPhysics(scene,world,{...command,gap:0});
  assert.ok(Math.abs(read().minGap)<1e-6);
});

test("finite-depth packet respects onset and stationary boundary",()=>{
  const p=[0,0,0,1,0,0,0,0,1];
  const sample={meshId:"sheet",timesMs:[0,100],positions:[p.slice(),[0,.1,0,1,0,0,0,0,1]]};
  const scene={meshes:[{id:"sheet",positions:p}],nodes:[{meshId:"sheet",materialId:"liquid"}],
    clips:[{meshSamples:[sample]}]};
  const command={op:"ripples",id:"sheet",center:[0,0],startMs:0,depth:1,radius:2,wavelength:1,amplitude:.03};
  assert.throws(()=>applyPhysics(scene,{},command),/Water only/);
  applyPhysics(scene,{water:["liquid"]},command);
  assert.deepEqual(sample.positions[0],p);
  assert.deepEqual(sample.positions[1].slice(2),p.slice(2));
  assert.notEqual(sample.positions[1][1],.1);
});
