import assert from "node:assert/strict";
import {test} from "node:test";
import {samplePose,serializeScene,parseScene} from "../dist/index.js";
import {applyEdit,inspectCreative} from "../tools/workshop/creative-edit.mjs";

function fixture(){
  const mesh={id:"sheet",positions:[0,0,0,1,0,0,0,0,1],indices:[0,2,1],
    normals:[0,1,0,0,1,0,0,1,0],uv:[0,0,1,0,0,1]};
  const node={id:"main",parentId:null,meshId:"sheet",materialId:"glass",
    transform:{translation:[1,0,0],rotation:[0,0,0,1],pivot:[0,0,0],scale:[1,1,1]}};
  const glass={id:"glass",baseColor:[1,1,1],metallic:0,roughness:.1};
  const scene={version:1,units:"m",up:"Y",meshes:[mesh,{...structuredClone(mesh),id:"other"}],
    nodes:[node,{...structuredClone(node),parentId:"main",id:"child",materialId:"gold",meshId:"other"}],
    materials:[glass,{...structuredClone(glass),id:"gold"}],
    clips:[{id:"pulse",durationMs:1000,loop:false,tracks:[],meshSamples:[
      {meshId:"sheet",timesMs:[0,1000],positions:[[...mesh.positions],[0,.1,0,1,0,0,0,0,1]]}
    ]}]};
  return {scene,world:{water:["glass"]}};
}

test("inspection, directional brush, local scale and independent finish survive native replay",()=>{
  const {scene,world}=fixture(), baseline=structuredClone(scene);
  const inspected=inspectCreative(scene,world);
  assert.deepEqual(inspected.clips,[["pulse",1000]]);
  assert.deepEqual(inspected.water,["sheet"]);
  assert.deepEqual(inspected.bounds,[1,0,0,3,0,1]);
  assert.deepEqual(inspected.nodes[0].slice(-3),[1,false,true]);
  applyEdit(scene,world,{op:"sculpt",id:"sheet",center:[.25,0,0],delta:[0,.1,0],radius:.5});
  const moved=scene.meshes[0].positions[1];
  assert.ok(moved>0&&moved<.1);
  assert.equal(scene.meshes[0].positions[4],0);
  assert.ok(scene.meshes[0].normals[0]<0);
  applyEdit(scene,world,{op:"reshape",id:"sheet",scale:[1,2,1]});
  applyEdit(scene,world,{op:"material",id:"glass",roughness:.3});
  assert.equal(scene.materials[0].roughness,.3);
  assert.equal(scene.meshes[0].positions[1],2*moved);
  assert.ok(Math.abs(Math.hypot(...scene.meshes[0].normals.slice(0,3))-1)<1e-12);
  assert.deepEqual(scene.meshes[0].indices,baseline.meshes[0].indices);
  assert.deepEqual(scene.meshes[0].uv,baseline.meshes[0].uv);
  assert.deepEqual(scene.meshes[1],baseline.meshes[1]);
  assert.deepEqual(scene.nodes,baseline.nodes);
  assert.deepEqual(scene.materials[1],baseline.materials[1]);
  const copy=parseScene(serializeScene(scene));
  assert.equal(samplePose(copy,"pulse",1000).meshSamples[0].positions[1],2*(moved+.1));
});

test("authored wave field moves only animated vertices and replays deterministically",()=>{
  function run(){
    const {scene,world}=fixture();
    applyEdit(scene,world,{op:"waves",id:"sheet",retain:0,
      layers:[{heading:0,wavelength:1,amplitude:.02,phase:Math.PI/2}]});
    return scene;
  }
  const scene=run(),frames=scene.clips[0].meshSamples[0].positions;
  assert.equal(frames[0][1],.02);
  assert.notEqual(frames[1][1],.02);
  assert.equal(frames[0][4],0);
  assert.equal(frames[1][7],0);
  assert.equal(serializeScene(scene),serializeScene(run()));
});

test("invalid targets, unregistered water, nonfinite transforms and arbitrary fields fail",()=>{
  for(const cmd of [
    {op:"material",id:"missing",roughness:.1},
    {op:"material",id:"glass",roughness:.1,source:"no"},
    {op:"reshape",id:"sheet",scale:[1,Infinity,1]},
    {op:"reshape",id:"sheet",scale:[1,-1,1]},
    {op:"sculpt",id:"sheet",center:[8,0,0],delta:[0,.1,0],radius:1},
    {op:"waves",id:"other",retain:0,layers:[]},
    {op:"waves",id:"sheet",retain:0,layers:[{heading:0,phase:0,wavelength:0,amplitude:.1}]},
    {op:"read",id:"sheet"}
  ]){
    const {scene,world}=fixture();
    assert.throws(()=>applyEdit(scene,world,cmd));
  }
});
