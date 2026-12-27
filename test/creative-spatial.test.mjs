import assert from "node:assert/strict";
import {test} from "node:test";
import {samplePose,serializeScene,parseScene} from "../dist/index.js";
import {applyEdit,inspectCreative} from "../tools/workshop/creative-edit.mjs";
import {nearestSurface} from "../tools/workshop/creative-spatial.mjs";

function fixture(){
  const mesh={id:"scan",positions:[0,0,0,1,0,0,0,1,0],indices:[0,1,2]};
  const node=(id,x)=>({id,parentId:null,meshId:"scan",materialId:"skin",
    transform:{translation:[x,0,0],rotation:[0,0,0,1],pivot:[0,0,0],scale:[1,1,1]}});
  return {version:1,units:"m",up:"Y",meshes:[mesh],nodes:[node("a",0),node("b",2)],
    materials:[{id:"skin",baseColor:[1,1,1],metallic:0,roughness:.4}],clips:[]};
}
const fit={op:"fit",id:"seat",target:"b",near:[.1,.3,.001],tolerance:.002,
  program:{version:1,materials:{brown:["#773333",.1,.6]},
    parts:[["strand","brown",["cylinder",[0,0,0],[0,5,0],.1]]]}};

test("projection finds closest triangle, edge and endpoint with geometric normal",()=>{
  const m=fixture().meshes[0];
  assert.deepEqual(nearestSurface(m,[.1,.2,.3],1),{point:[.1,.2,0],normal:[0,0,1],face:0,distance:.3});
  assert.deepEqual(nearestSurface(m,[1,1,0],1).point,[.5,.5,0]);
  assert.deepEqual(nearestSurface(m,[-1,-1,0],2).point,[0,0,0]);
  m.positions.push(0,0,.1,1,0,.1,0,1,.1);m.indices.push(3,4,5);
  assert.equal(nearestSurface(m,[.1,.2,.12],1).face,1);
  assert.throws(()=>nearestSurface(m,[0,0,1],.2));
  assert.throws(()=>nearestSurface({...m,indices:[0,0,0]},[0,0,0],1));
});

test("fitted geometry follows just one instance with immutable source and native round trip",async()=>{
  const scene=fixture(),snapshot=structuredClone(scene);
  const {surfaces}=inspectCreative(scene,{});
  assert.equal(surfaces.targets[1][2][12],2);
  assert.deepEqual(surfaces.targets[1][3][0][2],[0,0,1]);
  await applyEdit(scene,{},fit);
  assert.deepEqual(scene.meshes[0],snapshot.meshes[0]);
  assert.deepEqual(scene.nodes.slice(0,2),snapshot.nodes);
  const copy=parseScene(serializeScene(scene));
  assert.equal(copy.nodes.at(-1).parentId,"seat");
  const matrix=samplePose(copy,null,0).nodes[2].worldMatrix;
  assert.deepEqual(matrix.slice(12,15),[2.1,.3,0]);
  assert.ok(Math.abs(matrix[6]-1)<1e-9);
});

test("stale, sampled, malformed and out-of-range attachments leave parent unchanged",async()=>{
  for(const patch of [{id:"a"},{target:"mistake"},{near:[Infinity,0,0]},{tolerance:0},{tolerance:.0001},{program:{}},{path:"file"}]){
    const scene=fixture();
    await assert.rejects(applyEdit(scene,{},{...fit,...patch}));
    assert.deepEqual(scene,fixture());
  }
  const scene=fixture();
  scene.clips.push({meshSamples:[{meshId:"scan"}]});
  await assert.rejects(applyEdit(scene,{},fit),/deforming/);
});

test("surface inspection stays bounded on many instances",()=>{
  const scene=fixture();
  for(let i=0;i<100;i++)scene.nodes.push({...scene.nodes[0],id:"n"+i});
  const {surfaces}=inspectCreative(scene,{});
  assert.equal(surfaces.eligibleInstances,102);
  assert.ok(surfaces.targets.length<=16);
});
