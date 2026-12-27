import assert from "node:assert/strict";
import test from "node:test";
import {buildCharacter,saveCharacter,openCharacter} from "../modeling/character/index.mjs";
import {anatomy} from "../modeling/character/anatomy.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";
import {comparePortrait} from "../tools/organic/portrait-reference.mjs";
import {key,sha} from "../tools/organic/evidence.mjs";
import {measurePortrait,bindPortrait} from "../tools/workshop/portrait.mjs";

const controls={facialPlanes:.9,skinResponse:.8,eyeResponse:1,fiberResponse:.83,
  portraitAnatomy:1,facialDetail:1,eyeClarity:.93,expression:.58,looseHair:.98,detail:"preview"};

test("neutral metric comparison checks source, film, anchor and units without rating a face",()=>{
  const {scene,world,landmarks,controls:c}=buildCharacter(controls);
  const measured=measurePortrait(scene,{shots:[]},world,landmarks,c);
  const film=JSON.stringify({scene});
  const proof={filmSha256:sha(film),worldSha256:key(world)};
  const portrait=bindPortrait(measured,{context:"study",id:"actor",revision:1,proof});
  const receipt={proof,portrait};
  const ref={version:1,unit:"mm",pose:"neutral",source:"fixture",population:"synthetic",
    measures:[{id:"ch-ch",mean:46,sd:4},{id:"en-en",mean:32,sd:3},{id:"jaw",mean:48,sd:4}]};
  const pin=key(ref);
  const report=comparePortrait(film,receipt,ref,pin);
  assert.deepEqual(report.missing,["jaw"]);
  assert.equal(report.status,"context only");
  assert(Math.abs(report.observations[0].mm-c.mouthWidth)<.1);
  assert.equal(report.observations.length,2);
  assert.throws(()=>comparePortrait(film+" ",receipt,ref,pin),/Wrong portrait/);
  assert.throws(()=>comparePortrait(film,receipt,{...ref,source:"different"},pin),/Unverified/);
  for(const bad of [{...ref,unit:"m"},{...ref,pose:"smile"},{...ref,measures:[ref.measures[0],ref.measures[0]]}]){
    assert.throws(()=>comparePortrait(film,receipt,bad,key(bad)));
  }
  portrait.correspondence.anchors.leftInnerCanthus.rest[0]+=.001;
  assert.throws(()=>comparePortrait(film,receipt,ref,pin),/Stale/);
});

test("planes reshape cheek, bridge and lower face with stable eye centres, motion and optical shells",()=>{
  const a=buildCharacter({...controls,facialPlanes:0,variant:"cedar"});
  const b=openCharacter(saveCharacter(a.controls),{facialPlanes:.9});
  assert.deepEqual(a.landmarks.leftGlobe,b.landmarks.leftGlobe);
  assert.deepEqual(a.landmarks.rightGlobe,b.landmarks.rightGlobe);
  assert.deepEqual(a.landmarks.nasalTip,b.landmarks.nasalTip);
  const old=anatomy(a.controls),next=anatomy(b.controls);
  assert(next.z(24,-19)<old.z(24,-19));
  assert(next.z(10,-79)>old.z(10,-79));
  assert.deepEqual(a.scene.clips[0].tracks,b.scene.clips[0].tracks);
  validateWorld(b.scene,b.world);
  const chart=b.world.roughnessMap.face.response;
  assert.equal(chart.values.length,chart.width*chart.height);
  const at=(x,y)=>chart.values[Math.floor((.5-y/240)*chart.height)*chart.width+
    Math.floor((.5+x/168)*chart.width)];
  assert(at(1,-28)<at(32,-42));
  const bad=structuredClone(b.world);
  bad.roughnessMap.face.response.values[45]=256;
  assert.throws(()=>validateWorld(b.scene,bad),/roughness response/);
  assert.deepEqual(b.world.thinOptics,["leftCornea","rightCornea","tear"]);
  assert.throws(()=>validateWorld(b.scene,{...b.world,thinOptics:["face"]}));
  assert.throws(()=>validateWorld(b.scene,{...b.world,thinOptics:["tear","tear"]}));
  for(const name of ["facialPlanes","skinResponse","eyeResponse","fiberResponse"]){
    assert.throws(()=>buildCharacter({[name]:1.01}));
    assert.throws(()=>buildCharacter({version:1,[name]:.1}));
  }
});

test("knit response deforms the garment and trim together without editing the face",()=>{
  const a=buildCharacter({...controls,knitDepth:.9});
  const b=openCharacter(saveCharacter({...controls,knitDepth:.9,knitResponse:.85}));
  assert.equal(b.controls.knitResponse,.85);
  const positions=(actor,id)=>actor.scene.meshes.find(m=>m.id===id).positions;
  for(const id of ["wool","knit","welt"]){
    const p=positions(a,id),q=positions(b,id);
    assert.equal(p.length,q.length);
    assert(q.every(Number.isFinite)&&p.some((v,i)=>Math.abs(v-q[i])>.001));
  }
  for(const id of ["face","lid","lip","lower"])assert.deepEqual(positions(a,id),positions(b,id));
  assert.throws(()=>buildCharacter({...controls,knitResponse:1.1}));
});
