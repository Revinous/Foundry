import assert from "node:assert/strict";
import {test} from "node:test";
import {createHash} from "node:crypto";
import {buildCharacter,saveCharacter,openCharacter} from "../modeling/character/index.mjs";
import {humanoid} from "../examples/realism/humanoid.mjs";
import {createProduction} from "../dist/index.js";
import {prepare,validateWorld} from "../tools/offline/film-plan.mjs";

const digest=p=>createHash("sha256").update(JSON.stringify(p)).digest("hex");
const fixture={portraitAnatomy:1,facialDetail:1,looseHair:.99,expression:.43,fiberResponse:1};
const mesh=(scene,id)=>scene.meshes.find(m=>m.id===id);

for(const variant of ["amber","cedar"]){
  test(variant+" fiber roots survive density change and cold recipe reopen",t=>{
    const base=buildCharacter({...fixture,variant,detail:"preview",fiberResponse:0});
    const saved=saveCharacter({...base.controls,fiberResponse:1});
    const soft=openCharacter(saved);
    const dense=openCharacter(saved,{detail:"portrait"});
    const restored=openCharacter(saveCharacter(dense.controls),{detail:"preview"});
    assert(!base.world.curves);
    assert.deepEqual(restored.world.curves,soft.world.curves);
    const roots=p=>new Set(Object.values(p.world.curves).flat().map(row=>row[0].slice(0,3).join()));
    const paired=roots(dense);
    for(const root of roots(soft))assert.ok(paired.has(root),"missing persistent root "+root);
    assert.equal(digest(base.correspondence),digest(soft.correspondence));
    for(const id of ["face","leftIris","lower","neck","lip","wool"])
      assert.equal(digest(mesh(base.scene,id)),digest(mesh(soft.scene,id)),id);
    assert.notEqual(digest(mesh(base.scene,"locks")),digest(mesh(soft.scene,"locks")));
    for(const p of [soft,dense]){
      validateWorld(p.scene,p.world);
      const curves=Object.values(p.world.curves).flat();
      const points=curves.reduce((sum,row)=>sum+row.length,0);
      assert.ok(points<250000);
      assert.ok(curves.length>roots(p).size);
      assert.ok(curves.every(s=>s.at(-1)[3]<s[0][3]));
      t.diagnostic(JSON.stringify({detail:p.controls.detail,roots:roots(p).size,fibers:curves.length,
        points,bytes:JSON.stringify(p.world.curves).length,
        triangles:p.scene.meshes.reduce((s,m)=>s+m.indices.length/3,0)}));
    }
    const root=soft.world.curves.hairFine[0][0];
    root[0]+=1;
    assert.throws(()=>validateWorld(soft.scene,soft.world),/proxy bounds/);
  });
}

test("render plan carries the portrait fibers through the moving head, while temple locks lag",async()=>{
  const {scene,cut,world}=await humanoid({...fixture,detail:"portrait",angle:-18,travel:-9,blinkMs:1480});
  const text=(await createProduction(scene)).save(cut);
  const {plan,sample}=await prepare(text,world,{width:1024,height:576,start:0,count:24,steps:1});
  const begin=sample(0).samples[0].geometry,turn=sample(18).samples[0].geometry;
  for(const id of ["hairFine","hairDark"]){
    const index=scene.nodes.findIndex(n=>n.meshId===id);
    const part=plan.parts.find(p=>p.index===index);
    assert.equal(part.role,"hair");
    assert.deepEqual(part.curves,world.curves[id]);
    assert(!part.indices);
    const slot=plan.parts.indexOf(part);
    assert.notDeepEqual(begin[slot].matrix,turn[slot].matrix);
  }
  for(const id of ["tendril","tendrilLight"]){
    const index=scene.nodes.findIndex(n=>n.meshId===id);
    const slot=plan.parts.findIndex(p=>p.index===index);
    const a=begin[slot].positions,b=turn[slot].positions;
    assert.notDeepEqual(a,b);
    const lengths=[];
    for(let i=0;i<a.length;i+=24*4*3){
      assert.deepEqual(a.slice(i,i+12),b.slice(i,i+12));
      // Four vertices per cross section. The root diameter should remain
      // below 0.20 mm, and the last ring must taper to a fine tip.
      const diameter=k=>1000*Math.hypot(...a.slice(k,k+3).map((v,j)=>v-a[k+6+j]));
      assert(diameter(i)<.2);
      assert(diameter(i+276)<.025);
      lengths.push(1000*(a[i+1]-a[i+277]));
    }
    assert(Math.max(...lengths)<50 && Math.max(...lengths)-Math.min(...lengths)>5);
  }
});
