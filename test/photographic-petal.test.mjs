import {test} from "node:test";
import assert from "node:assert/strict";
import {meadowScene} from "../modeling/nature/meadow.mjs";
import {meadow} from "../examples/realism/meadow.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";
const field={density:.1,flowers:.5,posts:5,hedge:0,seed:42,wind:1.1,
  botanicalDetail:"fine",bloom:.53,detail:"production",phenology:.42};
const mesh=(s,id)=>s.meshes.find(m=>m.id===id);
const nearWidth=m=>{
  // First blade's root ring, before any wind deformation.
  const p=m.positions;
  return Math.hypot(p[3]-p[0],p[4]-p[1],p[5]-p[2]);
};
function flowerStats(scene){
  const lengths=[],samples=[];
  for(const name of ["poppy","scarlet","vermilion"]){
    const flower=mesh(scene,name);
    if(!flower)continue;
    let root,edge;
    for(let i=0;i<flower.uv.length;i+=2){
      const u=flower.uv[i],v=flower.uv[i+1],k=i/2*3;
      const p=flower.positions.slice(k,k+3);
      if(!u&&!v){root=p;edge=0;}
      if(v===1){
        edge++;
        if(u===1&&root[2]>-3){
          lengths.push(Math.hypot(...p.map((x,j)=>x-root[j])));
          samples.push(edge);
        }
      }
    }
  }
  return {mean:lengths.reduce((a,b)=>a+b,0)/lengths.length,minSamples:Math.min(...samples)};
}
test("petal detail redistributes tessellation and scale without moving the ground, fence or grass roots",async()=>{
  const prior=meadowScene({...field,wind:0});
  const {scene,world,cut}=await meadow({...field,petalDetail:1});
  validateWorld(scene,world);
  assert.equal(cut.shots[0].frames,24);
  assert.equal(world.leaf.poppy,.38);
  for(const id of ["loam","oak","cracks","oxide"])assert.deepEqual(mesh(prior,id),mesh(scene,id));
  const old=flowerStats(prior),fresh=flowerStats(scene);
  assert.ok(fresh.mean<old.mean);
  assert.ok(fresh.minSamples>old.minSamples*2);
  assert.ok(mesh(scene,"grove").indices.length+mesh(scene,"shade").indices.length<
    mesh(prior,"grove").indices.length+mesh(prior,"shade").indices.length);
  for(const id of ["blade","grass","straw"]){
    const before=mesh(prior,id),after=mesh(scene,id);
    assert.ok(nearWidth(before)>nearWidth(after));
    for(let i=0;i<3;i++)assert.ok(Math.abs(after.positions[i]+after.positions[i+3]-
      before.positions[i]-before.positions[i+3])<.000003);
  }
  for(const id of ["blade","stems","poppy"]){
    const samples=scene.clips[0].meshSamples.find(m=>m.meshId===id).positions;
    assert.deepEqual(samples[0],samples.at(-1));
    assert.notDeepEqual(samples[0],samples[3]);
  }
  for(const petalDetail of [1.2,-1,NaN])assert.throws(()=>meadowScene({petalDetail}),/controls/);
  assert.throws(()=>meadowScene({detail:"preview",petalDetail:.3}),/preview/);
});
