import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {exportGLB,openProduction} from "../dist/index.js";
import {patch} from "../examples/realism/patch.mjs";
import {direct} from "../tools/organic/direct.mjs";
import {library} from "../tools/organic/library.mjs";
import {projectedLandmark} from "../tools/organic/specimen.mjs";
import {sha,bytes} from "../tools/organic/evidence.mjs";

async function fixture(t,edit=()=>{}){
  const root=await mkdtemp(join(tmpdir(),"measured-wedge-"));
  t.after(()=>rm(root,{force:true,recursive:true}));
  const {scene}=await patch({});
  scene.clips=[];
  // Four vertices with distinct distances to an asymmetric tip. Double the
  // source height in the node transform to detect scale read from raw vertices.
  scene.nodes[0].transform.scale[1]=2;
  scene.meshes[0]={id:"swatch",positions:[0,0,0,.3,0,0,0,0,.2,.06,.1,.08],
    indices:[0,1,2,0,3,1,0,2,3,1,3,2]};
  edit(scene);
  const file=join(root,"wedge.glb"),data=exportGLB(scene).bytes;
  await writeFile(file,data);
  const entry={id:"wedge",kind:"model",source:"created here",publisher:"Foundry tests",file,
    sha256:sha(data),title:"Wedge",terms:"test",attribution:"generated fixture",
    rights:{scope:"local",receipt:"studio",inspect:true,derive:true,expires:"2099-01-01"},
    measurement:{axis:1,metres:.2,tolerance:.00001},specimen:{
      version:1,basis:"fixture",units:"m",up:"Y",method:"four vertices",reference:"height",
      coverage:"closed",holes:[],uncertainty:.000001,
      held:{reference:"tip to corner",a:{nodeId:"sample",vertex:0},b:{nodeId:"sample",vertex:3},
        metres:Math.sqrt(.05),tolerance:.00001}
    }};
  const config={scope:"local",authoring:true,brief:"One wedge, twice",builder:"patch",
    entries:[entry],byteLimit:data.length,placements:[{id:"a",assetId:"wedge",translation:[0,0,0]},
      {id:"b",assetId:"wedge",translation:[2,0,0],rotation:[0,1,0,0]}]};
  return {root,config,entry,inventory:library(config)};
}

test("measured placement checks transformed scale and held landmark after fresh bake and reopen",async t=>{
  const {root,config,entry,inventory}=await fixture(t);
  const {identity}=await direct(root,config,{action:"discover"});
  const {proof}=await direct(root,config,{identity,id:"specimen",action:"author",edit:"one",params:{},revision:0});
  const {output}=await direct(root,structuredClone(config),{identity,id:"specimen",action:"bake",revision:1});
  const film=await openProduction((await bytes(join(output,"source.film.json"),proof.filmSha256)).toString());
  const [record]=proof.catalog;
  assert.equal(record.capture.qualification,"fixture");
  assert.ok(Math.abs(record.capture.primary.signedError)<1e-7);
  const stage=await inventory.stage(config.placements);
  const measured=stage.measure(film.production.scene());
  assert.deepEqual(measured,record.placements);
  const moved=film.production.scene();
  moved.nodes.find(n=>n.id==="instance.b").transform.translation[1]=1;
  assert.throws(()=>stage.measure(moved),/Stale/);
  const [a,b]=measured;
  assert.deepEqual(b.held.a,[2,0,0]);
  assert.ok(b.held.b[0]<2);
  for(const cameraDistance of [1,4,16]){
    const view=projectedLandmark(a.held,{cameraDistance,focalPixels:1600});
    assert.ok(Math.abs(view.signedErrorPixels)<view.tolerancePixels);
  }
  const edited=structuredClone(config);
  edited.placements[0].translation[0]=-.5;
  const other=await library(edited).stage(edited.placements);
  assert.notEqual(stage.lock,other.lock);
  assert.deepEqual(other.manifest[0].placements[1],b);
  const original=entry.measurement.metres;
  entry.measurement.metres=24;
  assert.throws(()=>stage.current(),/Expired/);
  entry.measurement.metres=original;
  entry.specimen.held.metres=1;
  await assert.rejects(inventory.stage(config.placements),/held/);
});

test("prototype replacement binds both versions and the exact dependent set",async t=>{
  const {entry,config}=await fixture(t);
  const {entry:changed}=await fixture(t,s=>{s.materials[0].roughness=.8;});
  const sibling=structuredClone(entry);
  sibling.id="other";
  changed.id="changed";
  config.entries.push(changed,sibling);
  config.byteLimit=Math.max(config.byteLimit,(await bytes(changed.file)).length);
  config.placements.push({id:"untouched",assetId:"other",translation:[-2,0,0]});
  const stage=await library(config).stage(config.placements);
  const plan=await stage.previewReplacement("wedge","changed");
  assert.deepEqual(plan.update.affected,["a","b"]);
  const stale=structuredClone(plan);
  stale.update.affected.pop();
  await assert.rejects(stage.applyReplacement(stale),/Stale/);
  changed.rights.derive=false;
  await assert.rejects(stage.applyReplacement(plan),/permission/);
  changed.rights.derive=true;
  const {stage:next,placements}=await stage.applyReplacement(plan);
  assert.equal(next.lock,plan.next);
  assert.deepEqual(placements.map(p=>p.assetId),["changed","changed","other"]);
  assert.deepEqual(next.manifest.find(a=>a.id==="other"),stage.manifest.find(a=>a.id==="other"));
  assert.equal(config.placements[0].assetId,"wedge");
  assert.equal((await library(config).stage(placements)).lock,plan.next);
});

test("external use requires explicit separate grants, source revalidation and permitted derivative",async t=>{
  const {entry,inventory,config}=await fixture(t);
  const staged=await inventory.stage(config.placements);
  await assert.rejects(staged.authorize("export"),/permission/);
  entry.rights.export=true;
  assert.deepEqual((await staged.authorize("export")).credits[0].placements,["a","b"]);
  await assert.rejects(staged.authorize("disclose"),/permission/);
  entry.specimen.derivative={master:sha("original"),method:"stripped texture",losses:["normal"],repairs:false};
  await assert.rejects(inventory.stage(config.placements),/diagnostic/);
  entry.rights.diagnostic=true;
  const diagnostic=await inventory.stage(config.placements);
  assert.equal(diagnostic.manifest[0].capture.qualification,"diagnostic");
  await assert.rejects(diagnostic.authorize("export"),/Diagnostic/);
  entry.rights.derive=false;
  assert.throws(()=>diagnostic.current(),/Expired/);
  assert.equal((await inventory.inspectSpecimen("wedge")).accepted,true);
  await assert.rejects(inventory.stage(config.placements),/permission/);
  entry.rights.derive=true;
  delete entry.specimen.derivative;
  const updated=await inventory.stage(config.placements);
  await writeFile(entry.file,"changed");
  await assert.rejects(updated.authorize("export"),/Changed/);
});

test("reject duplicate, collapsed, flipped or broken UV faces with a loss diagnostic",async t=>{
  for(const [change,expected] of [
    [m=>m.indices.push(0,1,2),"duplicateFaces"],
    [m=>m.indices.splice(0,3,0,1,0),"degenerateFaces"],
    [m=>m.indices.splice(0,3,0,2,1),"inconsistentEdges"],
    [m=>m.uv=new Array(8).fill(0),"collapsedUV"],
    [m=>m.normals=[0,1,0,0,1,0,0,1,0,0,1,0],"reversedNormals"]]){
    const {inventory,config}=await fixture(t,s=>change(s.meshes[0]));
    const report=await inventory.inspectSpecimen("wedge");
    assert.equal(report.accepted,false);
    assert.ok(report.losses.some(l=>l.issue===expected),expected);
    await assert.rejects(inventory.stage(config.placements),/lossless/);
  }
});

test("moving closer returns source and neither preview edits the original",async t=>{
  const {entry,inventory}=await fixture(t,s=>{
    const positions=[],indices=[],N=12;
    for(let i=0;i<=N;i++)for(let j=0;j<=N;j++){
      const k=positions.length/3;
      positions.push(.3*j/N,.1*i/N,0);
      if(i&&j)indices.push(k-N-2,k-N-1,k,k-N-2,k,k-1);
    }
    s.meshes[0]={id:"swatch",positions,indices};
  });
  delete entry.specimen.held;
  const previews=await inventory.previews("wedge",{triangles:[250,120]});
  const [near,far]=previews.levels;
  assert.ok(far.triangles<near.triangles);
  assert.ok(near.maxDeviation<far.maxDeviation);
  const select=n=>previews.select({pixelsPerMetre:n,errorPixels:1});
  assert.equal(select(.1).detail,"distant");
  assert.equal(select(1/((near.maxDeviation+far.maxDeviation)/2)).detail,"middle");
  const original=select(100);
  assert.equal(original.detail,"source");
  assert.equal(original.mesh.indices.length,864);
  assert.equal(original.source,entry.sha256);
  original.mesh.positions[0]=42;
  assert.equal(select(100).mesh.positions[0],0);
  await bytes(entry.file,entry.sha256);
  entry.rights.derive=false;
  assert.throws(()=>select(10),/Expired/);
});
