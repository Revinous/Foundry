import {test} from "node:test";
import assert from "node:assert/strict";
import {buildCharacter,saveCharacter,openCharacter} from "../modeling/character/index.mjs";
import {guide} from "../modeling/character/groom.mjs";
import {anatomy} from "../modeling/character/anatomy.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";
import {bendLocks} from "../modeling/character/wind.mjs";
import {humanoid} from "../examples/realism/humanoid.mjs";

const config={detail:"preview",portraitAnatomy:1,orbitalSkin:"continuous",facialDetail:.85,
  expression:.43,eyeResponse:1,skinResponse:.86,fiberResponse:1,facialPlanes:.57,softTissue:.6};
const options={...config,ocularDetail:.86,lockVariation:.82,dermalDetail:.94};
const get=(actor,id)=>actor.scene.meshes.find(m=>m.id===id);
const track=(actor,id)=>actor.scene.clips[0].meshSamples.find(t=>t.meshId===id);
const mat=(actor,id)=>actor.scene.materials.find(m=>m.id===id);
test("a side gust bends individual loose locks with inertia and pinned roots",()=>{
  const a=buildCharacter({...options,hairWind:.9});
  const b=openCharacter(saveCharacter(a.controls),{hairWind:-.9});
  for(const name of ["tendril","tendrilLight"]){
    const pos=track(a,name),neg=track(b,name);
    assert.deepEqual(pos.timesMs,neg.timesMs);
    assert.deepEqual(pos.positions[0],neg.positions[0]);
    const diff=ms=>{
      const j=pos.timesMs.indexOf(ms);
      return pos.positions[j].map((v,k)=>v-neg.positions[j][k]);
    };
    for(const at of [300,600,1050,2000]){
      const change=diff(at);
      for(let i=0;i<change.length;i+=24*12)
        assert(change.slice(i,i+12).every(v=>v===0));
    }
    assert(Math.max(...diff(600))>.002);
    assert(Math.max(...diff(1050).map(Math.abs))>.00001);
    assert(Math.max(...diff(2000).map(Math.abs))<.0001);
    const advance=bendLocks(get(a,name),.9);
    const rest=get(a,name).positions;
    advance([...rest],500);
    assert.deepEqual(advance([...rest],600),bendLocks(get(a,name),.9)([...rest],600));
  }
  for(const id of ["face","lid","lower","locks","wool"])assert.deepEqual(get(a,id),get(b,id));
  assert.deepEqual(a.world.curves,b.world.curves);
  assert.throws(()=>buildCharacter({...config,hairWind:1.1}));
});
test("clear optical tissue, pigment and lock variation reach a reopened production",async()=>{
  const a=buildCharacter(config),b=openCharacter(saveCharacter(options));
  validateWorld(b.scene,b.world);
  assert.equal(a.world.opticalSampling,undefined);
  assert.equal(b.world.opticalSampling,true);
  assert.throws(()=>validateWorld(b.scene,{...b.world,opticalSampling:1}));
  assert.throws(()=>validateWorld(b.scene,{...b.world,thinOptics:[]}));
  assert.equal(Object.keys(b.correspondence.anchors).length,21);
  for(const side of ["left","right"]){
    const id=side+"Cornea";
    assert.equal(mat(b,id).transmission,1);
    assert(!mat(b,id).emission&&!mat(b,id).baseColorPng);
    assert.notDeepEqual(get(b,id).positions,get(a,id).positions);
    assert.deepEqual(b.landmarks[side+"Globe"],a.landmarks[side+"Globe"]);
  }
  assert.notDeepEqual(mat(a,"face").baseColorPng,mat(b,"face").baseColorPng);
  assert.notDeepEqual(a.world.roughnessMap.face.response,b.world.roughnessMap.face.response);
  assert(b.world.curves.hairFine.length>a.world.curves.hairFine.length);
  assert.deepEqual(a.scene.clips[0].tracks,b.scene.clips[0].tracks);
  assert.deepEqual(track(a,"tendril").timesMs,track(b,"tendril").timesMs);
  for(const field of ["ocularDetail","dermalDetail","lockVariation"])
    assert.throws(()=>buildCharacter({...config,[field]:1.03}));
  const c=await humanoid({...options,windowFocus:.57});
  assert.equal(c.world.windowFocus,.57);
  validateWorld(c.scene,c.world);
  assert.throws(()=>validateWorld(c.scene,{...c.world,windowFocus:1.1}));
  await assert.rejects(humanoid({...options,windowFocus:-1}));
});
test("varied knot stays above the frontal scalp through the part",()=>{
  const c=buildCharacter({...options,lockVariation:1}).controls,model=anatomy(c);
  for(let i=-100;i<=100;i++)for(let j=4;j<=19;j++){
    const [x,y,z]=guide(model,c,i*.009,j*.02);
    assert(z>model.z(x,y),"embedded guide at "+i+" "+j);
  }
});
