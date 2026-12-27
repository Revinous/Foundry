import test from "node:test";
import assert from "node:assert/strict";
import {landscape} from "../modeling/nature/terrain.mjs";
import {environment} from "../examples/realism/environment.mjs";
import {inspectTopology} from "../dist/geometry.js";
import {validateWorld} from "../tools/offline/film-plan.mjs";
import {key} from "../tools/organic/evidence.mjs";

const mesh=(scene,id)=>scene.meshes.find(m=>m.id===id);
function diagnostic({scene,world,cut}){
  validateWorld(scene,world);
  const terrain=mesh(scene,"uplands");
  const water=scene.clips[0].meshSamples.find(m=>m.meshId==="glacial-water");
  const power=water.positions.reduce((sum,row)=>sum+row.reduce((s,y,i)=>
    s+(i%3===1&&y>-1?y*y:0),0),0);
  const roughness=scene.materials.find(m=>m.id==="glacial-water").roughness;
  const work=scene.meshes.reduce((s,m)=>s+(m.positions.length+m.indices.length)/3,scene.nodes.length);
  const stationary=key(scene.meshes.filter(m=>!["uplands","glacial-water"].includes(m.id)));
  const vertices=terrain.positions.length/3;
  return {power,roughness,work,stationary,vertices,
    topology:inspectTopology(terrain),camera:key(cut.shots),
    relief:world.relief["glacial-water"].scale,uvLength:terrain.uv.length};
}

test("high ridges stay watertight across refinement boundaries and calm water retains travelling waves",async()=>{
  const settings={detail:"production",wind:.15,ripple:.13,forest:false,seed:711,treeLine:22};
  const before=diagnostic(await environment(settings));
  const after=diagnostic(await environment({...settings,alpineDetail:1}));
  assert.equal(after.camera,before.camera);
  assert.equal(after.stationary,before.stationary);
  assert.ok(after.vertices>before.vertices);
  assert.equal(after.uvLength,2*after.vertices);
  assert.equal(after.topology.nonManifoldEdges,0);
  assert.equal(after.topology.inconsistentEdges,0);
  assert.equal(after.topology.degenerateFaces,0);
  // A single connected sheet without interior holes has Euler characteristic 1.
  for(const {topology:g} of [before,after])
    assert.equal(g.boundaryEdges,2*g.positions-g.triangles-2);
  assert.ok(after.power>0&&after.power<before.power);
  assert.ok(after.roughness>0&&after.roughness<before.roughness);
  assert.ok(after.relief>0&&after.relief<before.relief);
  assert.ok(after.work<=2_000_000);
});

test("alpine controls reject invalid ranges and coastal or preview modes",()=>{
  for(const invalid of [{alpineDetail:-1},{alpineDetail:2},{alpineDetail:Infinity},
    {cliffs:true,alpineDetail:1},{detail:"preview",alpineDetail:.2}]){
    assert.throws(()=>landscape(invalid),/alpine|preview/);
  }
});
