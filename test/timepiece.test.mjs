import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {samplePose} from "../dist/index.js";
import {resolveReferences,releaseReferences} from "../tools/organic/review.mjs";
import {openOrganicWorkshop} from "../tools/workshop/organic.mjs";

// Extract the actual cut outline instead of regenerating the teeth in the test.
function outline(scene,id){
  const {positions}=scene.meshes.find(m=>m.id===id);
  const points=new Map();
  for(let i=0;i<positions.length;i+=3){
    const x=positions[i],y=positions[i+1];
    points.set([x,y].join(","),[x,y]);
  }
  const sorted=[...points.values()].sort(([x,y],[u,v])=>Math.atan2(y,x)-Math.atan2(v,u));
  return pose=>{
    const m=pose.nodes.find(n=>n.id===id).worldMatrix;
    return sorted.map(([x,y])=>[x*m[0]+y*m[4]+m[12],x*m[1]+y*m[5]+m[13]]);
  };
}
function clearance(p,q){
  const side=([x,y],[u,v],[a,b])=>(u-x)*(b-y)-(v-y)*(a-x);
  for(let i=0;i<p.length;i++)for(let j=0;j<q.length;j++){
    const a=p[i],b=p[(i+1)%p.length],c=q[j],d=q[(j+1)%q.length];
    if(side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0)return false;
  }
  return true;
}

test("Workshop discovers, edits, bakes and reopens a running timepiece with meshed gears",async t=>{
  const root=await mkdtemp(join(tmpdir(),"foundry-dial-"));
  const scope="dial",brief="Show a mechanical clock.";
  const references=await resolveReferences({scope,brief});
  const options={scope,brief,references,database:join(root,"dial.db")};
  t.after(async()=>{releaseReferences(references);await rm(root,{recursive:true,force:true});});
  const host=openOrganicWorkshop({...options,allowModeling:true});
  let original,updated;
  try{
    assert.ok((await host.call("discover",{query:"mechanical"})).builders.some(b=>b.id==="timepiece"));
    await host.call("create",{id:"dial",request:"start",base:0,builder:"timepiece",params:{elapsed:0}});
    original=await host.bake("dial",1);
    await host.call("parameters",{id:"dial",request:"edit",base:1,
      params:{diameterMM:104,finish:"steel",speed:60,polish:.9,lightPitch:64,lightFill:.32,gearRoughness:.19,dialRoughness:.45}});
    updated=await host.bake("dial",2);
  }finally{host.close();}
  const reader=openOrganicWorkshop(options);
  try{
    assert.equal((await reader.bake("dial",1)).film,original.film);
    assert.equal((await reader.bake("dial",2)).film,updated.film);
  }finally{reader.close();}
  const {scene}=JSON.parse(updated.film),base=JSON.parse(original.film).scene;
  assert.equal(scene.materials.find(m=>m.id==="brass").roughness,.19);
  assert.equal(scene.materials.find(m=>m.id==="enamel").roughness,.45);
  assert.notDeepEqual(scene.materials,base.materials);
  assert.deepEqual(scene.nodes.map(n=>n.id),base.nodes.map(n=>n.id));
  assert.deepEqual(scene.meshes[0].positions,base.meshes[0].positions.map(n=>2*n));
  const pose=samplePose(scene,"movement",250);
  for(const [id,period] of [["second",60],["minute",3600],["hour",43200],["pinion",60],["driven",-120]]){
    const angle=(id==="driven"?Math.PI/24:0)-2*Math.PI*15/period;
    const m=pose.nodes.find(n=>n.id===id).worldMatrix;
    assert.ok(Math.abs(m[0]-Math.cos(angle))<1e-6&&Math.abs(m[1]-Math.sin(angle))<1e-6,id);
  }
  const pinion=outline(scene,"pinion"),driven=outline(scene,"driven");
  // At 60x speed a tooth advances one pitch in 83.3 ms.
  for(let ms=0;ms<=84;ms+=2){
    const frame=samplePose(scene,"movement",ms);
    assert.ok(clearance(pinion(frame),driven(frame)),"teeth intersect at "+ms);
  }
});
