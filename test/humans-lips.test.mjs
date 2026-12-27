import {test} from "node:test";
import assert from "node:assert/strict";
import {buildCharacter,openCharacter,saveCharacter} from "../modeling/character/index.mjs";
import {faceBindings} from "../modeling/character/lips.mjs";
import {checkDetail,measurePortrait} from "../tools/workshop/portrait.mjs";

function measure({scene,world,landmarks,controls}){
  return measurePortrait(scene,{shots:[]},world,landmarks,controls);
}

for(const variant of ["amber","cedar"]){
  test(variant+" has stable moving facial landmarks across tessellation and signed contact",()=>{
    const coarse=buildCharacter({variant,detail:"preview",expression:1,smile:6,jawOpen:1.85});
    const saved=saveCharacter(coarse.controls);
    const fine=openCharacter(saved,{detail:"portrait"});
    const a=measure(coarse),b=measure(fine);
    checkDetail(a,b);
    assert.equal(Object.keys(a.correspondence.anchors).length,21);
    const left=a.correspondence.anchors.leftBow;
    assert.notEqual(left.vertex,b.correspondence.anchors.leftBow.vertex);
    assert.notEqual(a.topology,b.topology);
    assert.deepEqual(coarse.correspondence,a.correspondence);
    assert.deepEqual(openCharacter(saveCharacter(fine.controls),{detail:"preview"}).correspondence,coarse.correspondence);
    for(const {scene,correspondence:{anchors:p}} of [coarse,fine]){
      assert(p.philtrumBase.rest[1]<p.leftBow.rest[1]&&p.philtrumBase.rest[1]<p.rightBow.rest[1]);
      for(const side of ["left","right"]){
        assert.deepEqual(p[side+"CornerUpper"].poses,p[side+"CornerLower"].poses);
      }
      const tracks=scene.clips[0].meshSamples;
      const top=tracks.find(m=>m.meshId==="lip");
      const bottom=tracks.find(m=>m.meshId==="blush");
      const n=p.rightCornerUpper.vertex;
      for(let k=0;k<top.timesMs.length;k++)for(let i=0;i<=n;i++){
        const gap=top.positions[k][3*i+1]-bottom.positions[k].at(-3*(n+1-i)+1);
        assert(gap>=0&&gap<=.001851);
      }
    }
    b.correspondence.anchors.leftBow.poses[0][0]+=.0001;
    assert.throws(()=>checkDetail(a,b),/drifted/);
    const damaged=coarse.scene.meshes.find(m=>m.id==="lip");
    damaged.uv[3]=.5;
    assert.throws(()=>faceBindings(coarse.scene,"preview"),/correspondence/);
  });
}

test("independent shape controls preserve the opposing lip and all eye samples",()=>{
  const c=buildCharacter({detail:"preview",jawOpen:0});
  const saved=saveCharacter(c.controls);
  for(const [edit,changed] of [[{bowHeight:2.8},"lip"],[{lowerCushion:2.1},"blush"]]){
    const d=openCharacter(saved,edit);
    const samples=actor=>actor.scene.clips[0].meshSamples;
    for(const [i,m] of samples(d).entries()){
      if(m.meshId===changed)assert.notDeepEqual(m.positions,samples(c)[i].positions);
      else assert.deepEqual(m,samples(c)[i]);
    }
    const p=d.correspondence.anchors;
    assert.deepEqual(p.centerUpper.poses,p.centerLower.poses);
  }
  assert.throws(()=>openCharacter(saved,{bowHeight:3.1}));
  assert.throws(()=>openCharacter(saved,{lowerCushion:-1}));
  const old=buildCharacter({version:1,detail:"preview"});
  assert(!old.correspondence);
  assert.deepEqual(openCharacter(saveCharacter(old.controls)).scene,old.scene);
  assert.throws(()=>openCharacter(saveCharacter(old.controls),{bowHeight:1}));
});
