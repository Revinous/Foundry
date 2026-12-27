import {test} from "node:test";
import assert from "node:assert/strict";
import {PNG} from "pngjs";
import {captureDigest,capturePortrait} from "../modeling/character/scan.mjs";
import {interpolateCapture} from "../modeling/character/scan-detail.mjs";
import {registerFibers} from "../modeling/character/scan-fibers.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";
import {createProduction,openProduction} from "../dist/index.js";
import {inspectTopology} from "../dist/geometry.js";
const mesh={id:"capture",positions:[0,.1,0,0,-.1,0,-.1,0,0,.1,0,0,0,0,.1,0,0,-.1,0,.1,0],
  indices:[0,2,4,6,4,3,0,3,5,0,5,2,1,4,2,1,3,4,1,5,3,1,2,5],uv:[.1,0,0,.9,.3,.2,.7,.2,.5,.4,.9,.2,.8,0]};
mesh.normals=mesh.positions.map(v=>10*v);
const baseColorPng=[...PNG.sync.write({width:2,height:2,data:Buffer.alloc(12,142)},{inputColorType:2,colorType:2,inputHasAlpha:false})];
const payload=change=>Buffer.from(JSON.stringify({mesh,baseColorPng,spec:Array(512**2).fill(60),height:Array(512**2).fill(128),...change}));
const original=payload(),id=captureDigest(original),build=()=>capturePortrait(original,id);
test("captured inputs bind geometry and registered channels before shading",()=>{
 const a=build();
 assert.equal(a.topology.boundaryEdges,0);
 validateWorld(a.scene,a.world);
 assert.throws(()=>capturePortrait(payload({height:[]}),id),/binding/);
 for(const patch of [{height:[]},{spec:null},{mesh:{...mesh,uv:undefined}},{mesh:{...mesh,indices:mesh.indices.slice(3)}}]){
  const data=payload(patch);
  assert.throws(()=>capturePortrait(data,captureDigest(data)));
 }
 assert.throws(()=>capturePortrait(original,id,{scatter:NaN}));
 assert.throws(()=>capturePortrait(original,id,{file:"any"}));
});
test("split preserves original samples, closed seam, independent UVs and registered maps",async()=>{
 const a=build(),fine=interpolateCapture(a.scene.meshes[0]);
 for(const k of ["normals","uv","positions"])assert.deepEqual(fine[k].slice(0,mesh[k].length),mesh[k]);
 assert.equal(fine.indices.length,mesh.indices.length*4);
 assert.equal(inspectTopology(fine).boundaryEdges,0);
 a.scene.meshes[0]=fine;
 validateWorld(a.scene,a.world);
 const prod=await createProduction(a.scene),file=prod.save(prod.start(null));
 const reopened=await openProduction(file);
 assert.equal(reopened.production.save(reopened.cut),file);
});
test("registered fibers stay in model space, reproducibly vary and fail closed on missed skin",()=>{
 const camera={width:800,height:640,halfWidth:.13,center:[0,0,0],eye:[0,0,.65]};
 const guides=[{kind:"lash",points:[[290,270],[335,280],[365,268]]}];
 const a=build(),b=build();
 registerFibers(a,camera,guides);
 registerFibers(b,camera,guides);
 validateWorld(a.scene,a.world);
 assert.deepEqual(a.world.curves,b.world.curves);
 assert.ok(a.world.curves.facialFibers.length>20);
 assert.ok(new Set(a.world.curves.facialFibers.map(s=>s[0][3])).size>20);
 const c=build();
 assert.throws(()=>registerFibers(c,camera,[...guides,{kind:"brow",points:[[1,1],[10,2]]}]),/contact/);
 assert.equal(c.scene.meshes.length,1);
 assert.equal(c.world.curves,undefined);
});

import {captureRelief} from "../modeling/character/scan-micro.mjs";
test("high-resolution relief stays bound to the mapped volume and cannot expand other charts",()=>{
 const bytes=Buffer.alloc(4096*4096*3,128);
 bytes.fill(156,0,3*4);
 const key=captureDigest(bytes);
 assert.throws(()=>captureRelief(bytes,"wrong"));
 const a=build(),response=captureRelief(bytes,key,1);
 assert.equal(response.values[0],135);
 assert.equal(response.values[1],128);
 a.world.relief.skin.response=response;
 validateWorld(a.scene,a.world);
 const mapped={...a.world,roughnessMap:{skin:{...a.world.roughnessMap.skin,response}}};
 validateWorld(a.scene,mapped);
 const huge={...response,width:1025,values:response.values.concat(Array(1024).fill(0))};
 assert.throws(()=>validateWorld(a.scene,{...mapped,roughnessMap:{skin:{...a.world.roughnessMap.skin,response:huge}}}),/roughness response/);
 delete a.scene.materials[0].baseColorPng;
 assert.throws(()=>validateWorld(a.scene,{...mapped,relief:{}}),/roughness response/);
 assert.throws(()=>validateWorld(a.scene,a.world),/relief response/);
});

import {shortGrowth} from "../modeling/character/scan-growth.mjs";
test("a local follicle field clips growth by area and replays with the same seed",()=>{
 const a=build(),b=build(),coverage=(x,y)=>y>50?.2:0;
 for(const item of [a,b]){
  shortGrowth(item,coverage,{density:.21,length:.6,seed:121});
  validateWorld(item.scene,item.world);
  const roots=item.shortStrands.map(s=>s[0]);
  assert.ok(roots.length>100&&roots.every(r=>r[1]>.0499));
 }
 assert.deepEqual(a.shortStrands,b.shortStrands);
 assert.deepEqual(a.scene.meshes[1],b.scene.meshes[1]);
 const c=build();
 assert.throws(()=>shortGrowth(c,()=>NaN),/coverage/);
 assert.equal(c.scene.meshes.length,1);
 shortGrowth(c,()=>0);
 assert.equal(c.world.curves,undefined);
});

import {registeredField} from "../modeling/character/scan-fields.mjs";
test("a UV response stays on its local millimetre coordinates and leaves blank texels alone",()=>{
 const m={indices:[0,1,2],uv:[0,0,1,0,0,1],positions:[0,0,0,.1,0,0,0,.1,0]};
 const chart={width:4,height:4,values:Array(16).fill(10)};
 const result=registeredField(m,chart,(x,y,z,h)=>h+2*x);
 assert.deepEqual(result.values.slice(0,4),[35,85,135,185]);
 assert.equal(result.values[15],10);
 assert.equal(chart.values[0],10);
 assert.throws(()=>registeredField(m,chart,()=>NaN),/response/);
});

test("registered Workshop capture scopes discovery and rebuilds only from pinned source", async(t)=>{
  const {mkdtemp,writeFile,rm}=await import("node:fs/promises");
  const {join}=await import("node:path");
  const {tmpdir}=await import("node:os");
  const {direct}=await import("../tools/organic/direct.mjs");
  const root=await mkdtemp(join(tmpdir(),"foundry-capture-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const config={scope:"study",brief:"portrait",builder:"capture",authoring:true,
    capture:{master:id,derive:true,scope:"study",expires:"2100-01-01T00:00:00Z"}};
  const discover={action:"discover"};
  const call=(request,settings=config)=>direct(root,settings,request);
  const file=join(root,"capture.json");
  await writeFile(file,original);
  for(const bad of [{derive:false},{scope:"other"},{expires:"2010-01-01T00:00:00Z"}]){
    await assert.rejects(call(discover,{...config,capture:{...config.capture,...bad}}),/authorized/);
  }
  const catalog=await call(discover);
  assert.equal(catalog.builder.params.roughness.capability,"skinResponse");
  assert.equal(catalog.builder.params.repair,undefined);
  assert.equal(catalog.builder.params.tearFilm,undefined);
  const doc={id:"portrait",identity:catalog.identity};
  const op={...doc,action:"author",params:{roughness:.45},revision:0,edit:"edit"};
  for(const params of [{lightPitch:100},{camera:1},{repair:.1},{tearFilm:.01},{roughness:1}]){
    await assert.rejects(call({...op,params}),/Unknown|Invalid/);
  }
  const result=await call(op);
  assert.equal(result.proof.capture.master,id);
  assert.equal(result.proof.capture.identity,catalog.subject);
  assert.deepEqual(await call(op),result);
  const baked=await call({...doc,action:"bake",revision:1});
  assert.deepEqual(baked.receipt.proof,result.proof);
  const other=await call({...op,id:"variant",edit:"another",params:{roughness:.6,lightKey:1.2,lightPitch:30}});
  assert.notEqual(other.proof.filmSha256,result.proof.filmSha256);
  const reg=Buffer.from(JSON.stringify({digest:"a".repeat(64),eyes:[]}));
  await writeFile(join(root,"registration.json"),reg);
  await assert.rejects(call(discover,{...config,capture:{...config.capture,registration:captureDigest(reg)}}),/Unbound/);
  await writeFile(file,payload({spec:Array(512**2).fill(122)}));
  await assert.rejects(call(discover),/Stale/);
});
