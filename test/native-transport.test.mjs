import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./native-fixture.mjs";
import {createProduction} from "../dist/index.js";
import {prepare,validateWorld} from "../tools/offline/film-plan.mjs";

const options={width:128,height:72,start:0,count:0,steps:2};

test("local prototypes survive reopen, visibility changes and separate shutter poses",async()=>{
  const {scene,world}=await fixture({leaf:true,cutout:true});
  const studio=await createProduction(scene),cut=studio.start("motion",2);
  cut.shots[0].look=[{frame:0,shutter:180}];
  const text=studio.save(cut), {plan,sample}=await prepare(text,world,options);
  assert.equal(plan.prototypes.length,1);
  assert.equal(plan.prototypes[0].maps.leaf,.35);
  assert.deepEqual(plan.prototypes[0].maps.cutout,world.cutout.green);
  assert.deepEqual(plan.parts.slice(0,4).map(p=>p.prototype),[0,0,0,0]);
  assert.ok(!plan.parts[0].positions && plan.parts[4].positions);
  assert.deepEqual(plan.parts[4].baseColor,[.85,.06,.03]);
  assert.deepEqual((await prepare(text,world,options)).plan,plan);
  const [a,b]=sample(1).samples;
  assert.ok(a.geometry[0]);
  assert.equal(b.geometry[0],null);
  assert.notDeepEqual(a.geometry[2].matrix,b.geometry[2].matrix);
  assert.deepEqual(a.geometry[1].matrix,b.geometry[1].matrix);
});

test("coverage requires numerical linear UV data and cannot silently contaminate raster masks",async()=>{
  const {scene,world}=await fixture({leaf:true,cutout:true});
  const cut=world.cutout.green;
  for(const invalid of [{...cut,width:-1},{...cut,values:[0]}, {...cut,file:"unsafe"},
    {...cut,values:[1,1,1,0,0,0,0,1.1]}])
    assert.throws(()=>validateWorld(scene,{cutout:{green:invalid}}),/cutout/);
  for(const value of [1.01,-1,NaN,"clear"])assert.throws(()=>validateWorld(scene,{leaf:{green:value}}),/leaf/);
  assert.throws(()=>validateWorld(scene,{...world,sunYaw:0,sunPitch:45,sky:1,power:1,haze:.05,turbidity:2}),/raster/);
  delete scene.meshes[0].uv;
  assert.throws(()=>validateWorld(scene,world),/cutout/);
});

test("native strands retain editable proxies, require positive taper and rigid placements",async()=>{
  const {scene,text,world}=await fixture({curves:true});
  const {plan,sample}=await prepare(text,world,options);
  assert.deepEqual(plan.prototypes[0].curves,world.curves.blade);
  assert.ok(!plan.prototypes[0].indices);
  assert.notDeepEqual(sample(1).samples[0].geometry[2],sample(0).samples[0].geometry[2]);
  assert.throws(()=>validateWorld(scene,{curves:{ghost:[]}}),/proxy/);
  for(const p of [[0,.1,0,-.03],[4,.1,0,.03],[-.1,-.45,0,.09],[0,.1,0,.3]]){
    const changed=structuredClone(world);
    changed.curves.blade[0][1]=p;
    assert.throws(()=>validateWorld(scene,changed),/curve|taper/);
  }
  scene.nodes[1].transform.scale=[1,2,1];
  const studio=await createProduction(scene);
  const changed=await prepare(studio.save(studio.start()),world,options);
  assert.throws(()=>changed.sample(0),/uniform scale/);
});
