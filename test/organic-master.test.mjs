import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {PerspectiveCamera,Vector3} from "three";
import {createProduction,openProduction} from "../dist/index.js";
import {patch} from "../examples/realism/patch.mjs";
import {createMaster,detailForPixels,openMaster,serializeMaster} from "../modeling/organic/master.mjs";

const binding={
  node:"sample",
  origin:{name:"Original two-island swatch",type:"procedural",restrictions:"Repository license"},
  parameters:{width:.48,height:.30,seed:19},
  landmarks:[
    {id:"middle",at:[0,0,0],copies:2,locked:false},
    {id:"higher",at:[0,.0125,0],copies:2,locked:false},
    {id:"left",at:[-.24,0,0],copies:1,locked:true},
    {id:"rim",at:[0,.15,0],copies:2,locked:false},
  ],
};
const split={kind:"split",id:"join",from:"middle",to:"higher"};
const sculpt={kind:"reshape",id:"join",delta:[0,0,.003],radius:.0375};
const near=(n,m)=>assert.ok(Math.abs(n-m)<1e-10,n+" vs "+m);
const point=(p,i)=>p.slice(i*3,i*3+3);

async function swatch(){
  const asset=await patch();
  const {scene}=asset;
  scene.meshes.push({id:"chip",positions:[0,0,0,.015,0,0,0,.015,0],indices:[0,1,2]});
  scene.nodes.push({...structuredClone(scene.nodes[0]),id:"reference",meshId:"chip"});
  asset.cut.revision=(await createProduction(scene)).revision;
  return asset;
}

test("split both UV islands, stamp, rewind, restore and replay the edited animation",async()=>{
  const asset=await swatch();
  const original=structuredClone(asset.scene.meshes[0]);
  const base=await createMaster(asset,binding);
  const before=await base.bake();
  const splitMaster=await base.edit(base.revision,split);
  const changed=await splitMaster.edit(splitMaster.revision,sculpt);
  const undo=await changed.undo(changed.revision);
  assert.equal((await undo.bake()).film,(await splitMaster.bake()).film);
  const stored=await undo.save();
  assert.equal(stored.kind,"rest-preview");
  assert.deepEqual(JSON.parse(stored.archive.snapshot).clips,[]);
  const reopened=await openMaster(structuredClone(stored));
  const redo=await reopened.redo(reopened.revision);
  assert.equal(redo.revision,changed.revision);
  const after=await redo.bake();
  assert.deepEqual(after,await changed.bake());
  assert.equal(after.manifest.components.chip,before.manifest.components.chip);
  assert.deepEqual(after.manifest.materials,before.manifest.materials);
  assert.deepEqual(after.manifest.landmarks.left,before.manifest.landmarks.left);
  const {production,cut}=await openProduction(after.film);
  const mesh=production.scene().meshes[0];
  const vertex=original.positions.length/3;
  assert.equal(mesh.indices.length,original.indices.length+6);
  assert.deepEqual(mesh.uv.slice(0,original.uv.length),original.uv);
  assert.notEqual(mesh.uv[vertex*2],mesh.uv[vertex*2+2]);
  assert.deepEqual(point(mesh.positions,vertex),point(mesh.positions,vertex+1));
  near(mesh.positions[3*vertex+2],.003);
  const sampler=production.compile(cut);
  for(let i=0;i<sampler.frames;i++){
    const {timeMs,meshSamples}=sampler.sample(i).pose;
    const row=meshSamples[0].positions;
    assert.deepEqual(point(row,vertex),point(row,vertex+1));
    const phase=1-Math.abs(timeMs/500-1);
    near(point(row,vertex)[2],.003+.00625*.2*phase);
  }
  assert.deepEqual(asset.scene.meshes[0].positions,original.positions);
});

test("a fresh process reopens the archived authoring history and reproduces the edited derivative",async()=>{
  const source=await createMaster(await swatch(),binding);
  const a=await source.edit(source.revision,split);
  const b=await a.edit(a.revision,sculpt);
  const stored=await serializeMaster(await b.undo(b.revision));
  const module=new URL("../modeling/organic/master.mjs",import.meta.url).href;
  const result=execFileSync(process.execPath,["--input-type=module","-e",`
    import {readFileSync} from "node:fs";
    import {parseMaster} from ${JSON.stringify(module)};
    const source=await parseMaster(readFileSync(0,"utf8"));
    const edited=await source.redo(source.revision);
    console.log(JSON.stringify((await edited.bake("working")).manifest));
  `],{input:stored,encoding:"utf8",windowsHide:true});
  assert.deepEqual(JSON.parse(result),(await b.bake("working")).manifest);
});

test("detail hysteresis preserves protected landmarks and projected boundaries at every cut",async()=>{
  const source=await createMaster(await swatch(),binding);
  const edited=await source.edit(source.revision,split);
  const data=await Promise.all(["proxy","working","final"].map(level=>edited.bake(level)));
  const shapes=await Promise.all(data.map(async p=>(await openProduction(p.film)).production.scene().meshes[0]));
  const vertices=shapes[0].positions.length/3;
  const border=[];
  for(let i=0;i<vertices;i++){
    const [x,y]=point(shapes[0].positions,i);
    if(Math.abs(x)===.24||Math.abs(y)===.15)border.push(i);
  }
  assert.ok(border.length>100);
  assert.equal(shapes[2].indices.length,16*shapes[0].indices.length);
  let current="proxy";
  const path=[1,3.2,2.7,8.4,7.1,5.7,1.5],levels=[];
  const camera=new PerspectiveCamera(40,16/9,.001,100);
  for(const pixels of [...path,...path]){
    current=detailForPixels(pixels,current);
    levels.push(current);
    camera.position.set(.03,.02,1/pixels);
    camera.lookAt(0,0,0);camera.updateMatrixWorld();
    const derivative=shapes[["proxy","working","final"].indexOf(current)];
    for(const i of border){
      const a=new Vector3(...point(shapes[0].positions,i));
      const b=new Vector3(...point(derivative.positions,i));
      near(a.distanceTo(b)*1000,0);
      near(a.project(camera).distanceTo(b.project(camera))*960,0);
    }
  }
  const expected=["proxy","working","working","final","final","working","proxy"];
  assert.deepEqual(levels,[...expected,...expected]);
});

test("ambiguous, stale, unsupported and damaged edits leave the retained master unchanged",async()=>{
  const asset=await swatch(), source=await createMaster(asset,binding);
  const control=await source.bake();
  const bad=structuredClone(binding);
  bad.landmarks[0].copies=1;
  await assert.rejects(createMaster(asset,bad),/ambiguous remap middle/);
  await assert.rejects(source.edit(source.revision,{...split,to:"rim"}),/matching edge/);
  await assert.rejects(source.edit(source.revision,{...sculpt,id:"rim"}),/protected landmark/);
  await assert.rejects(source.edit(source.revision,{...sculpt,id:"left"}),/protected landmark/);
  await assert.rejects(source.edit(source.revision,{...sculpt,weights:[]}),/unknown field/);
  assert.throws(()=>source.edit("stale",split),/stale/);
  const damaged=await source.save();
  damaged.archive.original[0]^=1;
  await assert.rejects(openMaster(damaged),/mismatch/);
  assert.deepEqual(await source.bake(),control);
});
