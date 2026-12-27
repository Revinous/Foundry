import test from "node:test";
import assert from "node:assert/strict";
import { balance } from "../examples/balance.mjs";
import { createProduction } from "../dist/index.js";
import { prepare, validateWorld } from "../tools/offline/film-plan.mjs";

const options={width:160,height:90,start:0,count:0,steps:2};
test("offline film holds the camera gate, samples moving geometry and clamps the shutter at each cut",async()=>{
  const studio=await createProduction(balance()), cut=studio.start(), first=cut.shots[0];
  first.look=[{frame:0,shutter:180,keyYaw:0},{frame:3,keyYaw:45}];
  cut.shots.push({...structuredClone(first),id:"alternate",look:[{frame:0,shutter:180,keyYaw:-70}]});
  const {plan,sample}=await prepare(studio.save(cut),{},options);
  const f=sample(1).samples, c=f[0].camera;
  assert.equal(plan.revision,studio.revision);
  assert.equal(f.length,2);
  assert.notDeepEqual(f[0].geometry,f[1].geometry);
  assert.ok(f[0].look.keyYaw < f[1].look.keyYaw);
  assert.notDeepEqual(c.eye,f[1].camera.eye);
  const d=Math.hypot(...c.eye.map((x,i)=>x-c.center[i]));
  assert.ok(Math.abs(c.halfWidth*9/16 - d*12/f[0].optics.lens)<1e-8);
  const next=sample(first.frames).samples;
  assert.equal(next[0].local,0);
  assert.equal(next[0].look.keyYaw,-70);
  assert.ok(next.every(x=>x.shot==="alternate"));
  const old=await prepare(studio.save(studio.start()),{},options);
  assert.equal(old.sample(0).samples.length,1);
});

test("cinematic atmosphere uses visible geometry and rejects stale surfaces and untrusted settings",async()=>{
  const scene=balance(),studio=await createProduction(scene), text=studio.save(studio.start());
  const outdoor={sunYaw:20,sunPitch:15,sky:1,power:1,haze:.001,turbidity:3,clouds:.5};
  const {sample}=await prepare(text,outdoor,options);
  const z=sample(0).depth;
  assert.equal(z.length,160*90);
  assert(z.some(v=>v>0)&&z.some(v=>v===0));
  const id=scene.nodes.find(n=>n.materialId).materialId;
  for(const spec of [{...outdoor,clouds:-1},{sunYaw:0},{skin:{missing:1}},{fabric:[id,id]},
    {hair:["ghost"]},{...outdoor,script:"no"},{...outdoor,haze:Infinity},{skin:null}])
    assert.throws(()=>validateWorld(scene,spec));
  await assert.rejects(prepare(text,{}, {...options,count:100000}),/range/);
  const cut=studio.start();cut.revision="stale";
  await assert.rejects(prepare(JSON.stringify({scene,cut}),{},options),/revision/);
});

test("skin rejects unwound, inverted and open surfaces instead of silently treating them as solid",()=>{
  const scene={materials:[{id:"face"}],nodes:[{materialId:"face",meshId:"shell"}],
    meshes:[{id:"shell",positions:[0,0,0,1,0,0,0,1,0,0,0,1],indices:[0,2,1,0,1,3,0,3,2,1,2,3]}]};
  const spec={skin:{face:.5}};
  assert.equal(validateWorld(scene,spec).get("face"),"skin");
  const mesh=scene.meshes[0];
  mesh.indices.reverse();
  assert.throws(()=>validateWorld(scene,spec),/closed outward/);
  mesh.indices.reverse().splice(0,3);
  assert.throws(()=>validateWorld(scene,spec),/closed outward/);
});
