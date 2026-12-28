import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {inspectContact} from "../modeling/character/clay-contact.mjs";
import {characterAtAge,registeredAtAge} from "../modeling/character/identity.mjs";
import {applyRegisteredIdentity,resolveRegisteredIdentity} from "../modeling/character/registered-identity.mjs";

const profile={
  version:2,identity:{variant:"amber",seed:73219},
  skin:{birthmark:.4,freckles:.15,oil:.24},
  structure:{variation:.72,skullWidth:.15,noseProjection:.05},
  keys:[{years:24,age:.6,aging:0,weathering:.19},{years:64,age:1.23,aging:.8,
    earLength:.64,noseProjection:.44,weathering:.67,freckles:.34}]
};

// A tiny synthetic sample of registered regions. Keep the private head
// out of the repository. The separate integration case uses an opt-in path.
function witness(){
  const positions=[],indices=[];
  for(const [x,y,z] of [[-82,-46,-18],[82,-46,-18],[-72,35,-11],[72,35,-11],
    [0,-33,111],[31,0,74],[8,-68,96],[-62,-185,0],[49,-32,55]]){
    const i=positions.length/3;
    positions.push(x,y,z,x+1,y,z,x,y+1,z);
    indices.push(i,i+1,i+2);
  }
  return {id:"face",positions:positions.map(k=>k*.001),indices,
    normals:positions.map((_,i)=>+(i%3===2))};
}

test("neutral control is an isolated copy, edits retain indices and unit normals",()=>{
  const m=witness(),original=structuredClone(m);
  const neutral=applyRegisteredIdentity(m);
  assert.deepEqual(neutral.mesh,m);
  assert.equal(neutral.evidence.changedVertices,0);
  assert.notEqual(neutral.mesh.indices,m.indices);
  const {mesh,evidence}=registeredAtAge(m,profile,44);
  assert.deepEqual(mesh.indices,m.indices);
  assert.ok(evidence.changedVertices>0&&evidence.minAreaRatio>.45);
  assert.ok(evidence.maxDisplacementMm>0&&evidence.maxDisplacementMm<5);
  for(let i=0;i<mesh.normals.length;i+=3)
    assert.ok(Math.abs(Math.hypot(...mesh.normals.slice(i,i+3))-1)<1e-8);
  assert.deepEqual(mesh.positions.slice(45,72),m.positions.slice(45,72));
  assert.deepEqual(m,original);
});

test("registered facial edits are selective and do not change skin seeds",()=>{
  const m=witness();
  for(const [field,indices] of [["earLength",[0,1]],["skullWidth",[0,1,2,3,8]],["noseProjection",[4]]]){
    const {mesh}=applyRegisteredIdentity(m,{[field]:1});
    for(let i=0;i<9;i++){
      const changed=mesh.positions.slice(i*9,i*9+9).some((q,k)=>q!==m.positions[i*9+k]);
      assert.equal(changed,indices.includes(i),field+" region "+i);
    }
    const altered={...profile,structure:{...profile.structure,[field]:-.81}};
    assert.deepEqual(characterAtAge(altered,25).intrinsic,characterAtAge(profile,25).intrinsic);
  }
});

test("keyframe interpolation, deterministic reopening, correlated morphology and stable identifying marks",()=>{
  const m=witness(),a=registeredAtAge(m,profile,24),b=registeredAtAge(m,profile,64);
  const mid=registeredAtAge(m,JSON.parse(JSON.stringify(profile)),44);
  assert.deepEqual(mid,registeredAtAge(m,profile,44));
  assert.equal(mid.registered.aging,.4);
  assert.equal(mid.registered.earLength,.32);
  assert.equal(mid.character.jawWidth,a.character.jawWidth);
  assert.equal(mid.evidence.resolved.vaultMm,a.evidence.resolved.vaultMm);
  assert.deepEqual(mid.intrinsic.offset,b.intrinsic.offset);
  assert.deepEqual(a.intrinsic.spot,b.intrinsic.spot);
  assert.ok(b.mesh.positions[1]<mid.mesh.positions[1]&&mid.mesh.positions[1]<a.mesh.positions[1]);
  assert.ok(b.mesh.positions[38]>mid.mesh.positions[38]&&mid.mesh.positions[38]>a.mesh.positions[38]);
  const other=registeredAtAge(m,{...profile,identity:{seed:32}},44);
  assert.notEqual(other.character.jawWidth,mid.character.jawWidth);
  assert.notEqual(other.character.neckRadius,mid.character.neckRadius);
  assert.notDeepEqual(other.mesh.positions,mid.mesh.positions);
  assert.notDeepEqual(other.intrinsic.offset,mid.intrinsic.offset);
  const fixed=characterAtAge({...profile,identity:{seed:32,jawWidth:51}},44);
  assert.equal(fixed.character.jawWidth,51);
  assert.deepEqual(a,registeredAtAge(m,profile,24));
});

test("invalid edits, hidden conflicting seeds, unknown registration and degenerate triangles fail closed",()=>{
  for(const controls of [{seed:1.2},{aging:Infinity},{variation:-1},{skullWidth:1.01},{jaw:2}]){
    assert.throws(()=>resolveRegisteredIdentity(controls));
  }
  for(const p of [{skin:{seed:2}},{structure:{seed:3}},{keys:[{years:27,aging:1.2}]},
    {keys:[{years:24},{years:42,skullWidth:.2}]}])
    assert.throws(()=>characterAtAge({...profile,...p},27));
  const m=witness();
  assert.throws(()=>applyRegisteredIdentity({...m,positions:m.positions.map(k=>1000*k)}));
  assert.throws(()=>applyRegisteredIdentity({...m,indices:[0,1,1,...m.indices]}),/triangle/);
  assert.throws(()=>applyRegisteredIdentity({...m,indices:[0,1,599]}),/mesh/);
});

const path=process.env.FOUNDRY_IDENTITY_STUDY;
test("registered head preserves measured eyelid and lip contact through extreme edits and replay",{skip:!path},()=>{
  const s=readFileSync(path,"utf8").replaceAll("\r","");
  const payload=s.split("const {head,lids,target,base,control,texture}=")[1].split(";\nconst canvas=")[0];
  const {head}=JSON.parse(payload),source=head.scene.meshes[0],before=inspectContact(head);
  const text=JSON.stringify(source);
  for(const controls of [{jawBreadth:1,cheekVolume:-1},{jawBreadth:-1,cheekVolume:1},{variation:1,seed:73219,aging:1},{earLength:1,noseProjection:-1,skullWidth:1,aging:1},
    {earLength:-1,noseProjection:1,skullWidth:-1}]){
    const {mesh,evidence}=applyRegisteredIdentity(source,controls);
    const candidate={...head,scene:{...head.scene,meshes:[mesh]}};
    assert.deepEqual(inspectContact(candidate),before);
    assert.ok(evidence.changedVertices>0&&evidence.minAreaRatio>.45&&evidence.maxDisplacementMm<5);
    assert.deepEqual(mesh.indices,source.indices);
  }
  const reopened=registeredAtAge(JSON.parse(text),JSON.parse(JSON.stringify(profile)),44);
  assert.deepEqual(reopened,registeredAtAge(source,profile,44));
  assert.equal(JSON.stringify(source),text);
});
