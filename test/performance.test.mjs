import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { balance } from "../examples/balance.mjs";
import { buildModel } from "../viewer/resources.mjs";
import { frame } from "../tools/offline/frame.mjs";
import { createAssembly, compileSampler, exportGLB, sceneDigest, validateScene } from "@revinous/foundry";

function asset() {
  const scene=balance(), mesh=scene.meshes[0], start=mesh.positions;
  const changed=start.map((v,i)=>i%3===0?v+.1:v);
  scene.clips=[{id:"flex",durationMs:1000,loop:false,tracks:[],
    meshSamples:[{meshId:mesh.id,timesMs:[0,500,1000],positions:[start,changed,start]}]}];
  return scene;
}

test("mesh caches validate exact mesh, shape, order and finite samples",()=>{
  const scene=asset(), at=compileSampler(scene,"flex");
  const first=at(100).meshSamples[0].positions.slice();
  at(100).meshSamples[0].positions[0]=820;
  for(const change of [
    row=>row.meshId="missing",row=>row.timesMs.reverse(),row=>row.timesMs.pop(),
    row=>row.positions[0][0]=Infinity,row=>row.positions[1].push(0),row=>row.timesMs[2]=1400
  ]){
    const bad=structuredClone(scene);
    change(bad.clips[0].meshSamples[0]);
    assert.throws(()=>validateScene(bad));
  }
  assert.throws(()=>exportGLB(scene),/vertex caches/);
  scene.clips[0].meshSamples[0].positions[0][0]=0.9;
  assert.deepEqual(at(100).meshSamples[0].positions,first);
});

test("deformation follows each actor independently, including seeks to rest and offline output",async()=>{
  const source=asset();
  const stage=await createAssembly({
    assets:[{id:"a",source,provenance:"test"}],
    instances:[{id:"held",assetId:"a",clip:"flex",clock:{speed:0}},
      {id:"moving",assetId:"a",clip:"flex",clock:{speed:1}}]
  });
  const scene=stage.scene(), id=await sceneDigest(scene), at=compileSampler(scene,"assembly");
  const preview=await buildModel(T,scene,id);
  try {
    const mesh=source.meshes[0];
    const part=source.nodes.find(n=>n.meshId===mesh.id).id;
    const objects=stage.paths.map(p=>preview.parts.get(p.nodes[part]));
    const x=()=>objects.map(obj=>obj.geometry.attributes.position.getX(0));
    const x0=x();
    for(const t of [0,500,220,500,0,500]) {
      preview.transform(at(t));
      assert.equal(x()[0],x0[0]);
      assert.ok(Math.abs(x()[1]-x0[1]-.1*t/500)<1e-6);
    }
    preview.transform(compileSampler(scene,null)(0));
    assert.deepEqual(x(),x0);
    const off=await frame(scene,id,{clip:"assembly",timeMs:500});
    const visible=scene.nodes.filter(n=>n.meshId);
    const n=visible.findIndex(n=>n.id===stage.paths[1].nodes[part]);
    assert.equal(off.parts[n].positions[0],mesh.positions[0]+.1);
  } finally {preview.dispose()}
});
