import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {clayBust} from "../modeling/character/clay-bust.mjs";
import {closeContact,inspectContact} from "../modeling/character/clay-contact.mjs";
import {shapeTissue,shapeSupport,shapeAperture,shapeLowerFace,sculptEars,shapeExpressionPlanes} from "../modeling/character/clay-aperture.mjs";
import {tissueResponse} from "../modeling/character/cheek-response.mjs";
const dir=process.env.FOUNDRY_GNM_STUDY,assets=process.env.FOUNDRY_CLAY_ASSETS;
const prepare=m=>shapeExpressionPlanes(sculptEars(shapeLowerFace(shapeAperture(m))));
const head=()=>prepare(JSON.parse(readFileSync(join(dir,"fitClosed.json"))));
test("unsupported stages and invalid controls stop before geometry edits",()=>{
  const input={earEdit:{},planes:{}};
  for(const option of [{ear:-.1},{nose:NaN},{cheek:null},{other:0},null,[]])
    assert.throws(()=>shapeTissue(input,option),/Invalid tissue/);
  assert.throws(()=>shapeTissue({...input,localVisibility:[]}),/stage/);
});
function lowerRim(c,side){
  const p=c.scene.meshes[0].positions;
  let min=Infinity,outer=Infinity;
  for(let i=0;i<p.length;i+=3){
    const x=side*p[i]*1000,y=p[i+1]*1000,z=p[i+2]*1000;
    if(x<70||y< -65||y> -35||z< -23||z>1)continue;
    min=Math.min(min,y);
    if(x>77)outer=Math.min(outer,y);
  }
  return {min,outer};
}
test("bilateral lobe underside rounds while nostril and cheek edits remain independent",{skip:!dir},()=>{
  const base=shapeSupport(head(),{templeMm:.3});
  const before=JSON.stringify(base),contact=inspectContact(base);
  const edit=shapeTissue(base);
  assert.deepEqual(shapeTissue(JSON.parse(before)),edit);
  assert.equal(JSON.stringify(base),before);
  assert.deepEqual(edit.scene.meshes[0].indices,base.scene.meshes[0].indices);
  for(const side of [-1,1]){
    const b=lowerRim(base,side),a=lowerRim(edit,side);
    assert.ok(a.min<b.min-1&&a.outer-a.min>b.outer-b.min);
  }
  const zero={ear:0,nose:0,cheek:0};
  assert.deepEqual(shapeTissue(base,zero),base);
  const active=new Set();
  for(const key of Object.keys(zero)){
    const alt=shapeTissue(base,{...zero,[key]:1});
    assert.deepEqual(inspectContact(alt),contact);
    assert.ok(alt.tissue.changed>0);
    const p=alt.scene.meshes[0].positions,old=base.scene.meshes[0].positions;
    for(let i=0;i<p.length;i+=3)if(p[i]!==old[i]||p[i+1]!==old[i+1]||p[i+2]!==old[i+2]){
      if(key==="ear")assert.ok(Math.abs(old[i])>.065&&old[i+2]<.006);
      active.add(i);
    }
  }
  assert.equal(active.size,edit.tissue.changed);
  assert.throws(()=>shapeTissue(edit),/stage/);
});
function exercise(master){
  const response=tissueResponse(master),before=inspectContact(master);
  const rest=master.scene.meshes[0].positions;
  const opts={liftLeft:1,liftRight:.46,jaw:.78};
  for(const bad of [{jaw:2},{wrong:1},{liftLeft:Infinity},null])assert.throws(()=>response.step(.1,bad));
  const check=frame=>{
    const posed=structuredClone(master);
    posed.scene.meshes[0].positions=frame.positions;
    assert.deepEqual(inspectContact(posed),before);
    assert.ok(frame.volumes.every(v=>v.minJ>0&&Math.abs(v.volumeRatio-1)<.025));
  };
  const frame=response.step(.1,opts);
  check(frame);
  assert.notDeepEqual(frame.positions,rest);
  response.reset();
  assert.deepEqual(response.step(0).positions,rest);
  response.step(.05,opts);
  assert.deepEqual(response.step(.05,opts),frame);
  response.reset();
  const left=response.step(.1,{liftLeft:1});
  for(let i=0;i<rest.length;i+=3)if(rest[i]>0)
    for(let k=0;k<3;k++)assert.ok(Math.abs(left.positions[i+k]-rest[i+k])<1e-12);
  check(response.step(.05,{jaw:1}));
  check(response.step(.04,{liftRight:.8}));
}
test("cheek lift and jaw response retain contacts, volumes, rest and time stepping",{skip:!dir},
  ()=>exercise(shapeTissue(head())));
test("second neutral shape uses the same tissue solver and attachment topology",{skip:!assets},()=>{
  const c=clayBust(f=>readFileSync(join(assets,f)),{direction:{cheekbones:-.45,temples:.36,mouthCorners:-.1}});
  exercise(shapeTissue(prepare(closeContact(c))));
});
