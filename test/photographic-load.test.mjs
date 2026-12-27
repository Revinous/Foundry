import test from "node:test";
import assert from "node:assert/strict";
import {Matrix4,Vector3} from "three";
import {compileSampler} from "../dist/index.js";
import {buildCharacter,openCharacter,saveCharacter} from "../modeling/character/index.mjs";
import {compareLoad,measurePerformance} from "../modeling/performance/index.mjs";
import {performance} from "../examples/realism/performance.mjs";
import {gripWitness} from "../modeling/performance/measure.mjs";

test("pressure, clothing tension and posture survive the transfer without shifting foot or prop contacts",async t=>{
  const controls={gripStyle:"wrapped",weightShift:1,drape:.78,tailoring:.96,step:.278,lift:.132,shutter:0};
  const unloaded=await performance(controls);
  const loaded=await performance({...controls,load:1});
  const report=compareLoad(unloaded,loaded);
  assert.equal(report.events.find(e=>e.name==="land").timeMs,1950);
  assert.deepEqual(report.missing,[]);
  const proof=measurePerformance(loaded);
  assert(proof.opposition.minInward>.9 && proof.opposition.minOpposition>0);
  const pose=compileSampler(loaded.scene,"carry")(1300);
  const pad=loaded.scene.meshes.find(m=>m.id==="pad4");
  const positions=pose.meshSamples.find(s=>s.meshId==="pad4").positions;
  const mat=id=>pose.nodes.find(n=>n.id===id).worldMatrix;
  const reversed=gripWitness({...pad,indices:pad.indices.slice().reverse()},positions,mat("pad4"),mat("vessel"));
  assert(reversed.inward<0);
  assert.deepEqual(proof.violations,[]);
  for(const [metric,d] of Object.entries(proof.mm))assert(d<(metric==="rigResidual"?1:.001),metric);
  t.diagnostic(JSON.stringify(report));
  // The same valid contacts in a rigid duplicate must not prove load response.
  const duplicate={...loaded,scene:unloaded.scene};
  const rigid=compareLoad(unloaded,duplicate);
  assert.ok(["pelvis","thumb","sleeve"].every(k=>rigid.missing.includes(k)));
  assert.throws(()=>compareLoad(unloaded,{...loaded,controls:{...loaded.controls,durationMs:2500}}),/matched/);
  await assert.rejects(performance({load:1.2}),/Invalid/);
});

test("the larger actor maintains opposed pressure on the larger vessel at a different yaw",async t=>{
  const take=await performance({height:1.866,variant:"cedar",gripStyle:"wrapped",view:"hands",yaw:57,
    step:.25,load:.82,shutter:35,tailoring:1,drape:.8});
  const proof=measurePerformance(take);
  assert.deepEqual(proof.violations,[]);
  assert.ok(proof.mm.gripGap<.001 && proof.mm.rigResidual<1);
  t.diagnostic(JSON.stringify(proof.mm));
});

for(const variant of ["cedar","amber"]){
  test(variant+" tracks the shared gaze, closes both eyes and preserves neutral identity",t=>{
    const person=buildCharacter({variant,detail:"preview",expression:1,eyeClarity:.88,
      facialDetail:.94,looseHair:.86,blinkMs:1480,gaze:{point:[-268,1,1268]}});
    const neutral=openCharacter(saveCharacter(person.controls),{expression:0});
    assert.deepEqual(person.landmarks,neutral.landmarks);
    const mesh=(scene,id)=>scene.meshes.find(m=>m.id===id);
    for(const id of ["face","leftCornea","rightIris","hairFine"])
      assert.deepEqual(mesh(person.scene,id),mesh(neutral.scene,id));
    const sample=compileSampler(person.scene,"glance");
    const neutralAt=compileSampler(neutral.scene,"glance")(0);
    const points=(pose,id)=>pose.meshSamples.find(m=>m.meshId===id).positions;
    const initial=sample(0);
    for(const id of ["face","lip","lower","brow"])
      assert.ok(points(initial,id).some((v,i)=>Math.abs(v-points(neutralAt,id)[i])>.0001),id);
    const {blinkMs}=person.controls;
    const track=[];
    for(const time of [0,blinkMs*.42+100,blinkMs,blinkMs+145,2000]){
      const pose=sample(time);
      for(const [i,side] of ["left","right"].entries()){
        const local=new Vector3(...person.landmarks[side+"Globe"]);
        const matrix=new Matrix4().fromArray(pose.nodes.find(n=>n.id===side+"Eye").worldMatrix);
        const center=local.clone().applyMatrix4(matrix);
        const axis=new Vector3(0,0,1).transformDirection(matrix);
        const target=time===blinkMs*.42+100?person.controls.glance:person.controls.gaze;
        if(time!==blinkMs)assert(axis.dot(new Vector3(...target.point).multiplyScalar(.001).sub(center).normalize())>.999999);
        const lid=points(pose,"lid"),lower=points(pose,"lower");
        const upperIndex=(i*45*18+22)*3;
        const lowerIndex=upperIndex+17*45*3;
        const apertureMm=1000*(lid[upperIndex+1]-lower[lowerIndex+1]);
        if(time===blinkMs)assert(Math.abs(apertureMm)<.001);
        else assert(apertureMm>3);
        track.push({side,time,apertureMm});
      }
    }
    for(const row of person.scene.clips[0].meshSamples){
      if(!["lid","lower","waterline","tear","lash"].includes(row.meshId))continue;
      for(let j=1;j<row.positions.length;j++){
        const a=row.positions[j-1],b=row.positions[j];
        for(let i=0;i<a.length;i+=3){
          const center=a[i]<0?person.landmarks.leftGlobe:person.landmarks.rightGlobe;
          const start=new Vector3().fromArray(a,i),dir=new Vector3().fromArray(b,i).sub(start);
          const from=start.sub(new Vector3(...center));
          const k=Math.min(1,Math.max(0,-from.dot(dir)/(dir.lengthSq()||1)));
          assert(from.addScaledVector(dir,k).length()>.015005,row.meshId+" intersects corneal envelope");
        }
      }
    }
    t.diagnostic(JSON.stringify(track));
  });
}
