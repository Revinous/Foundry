import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {clayBust} from "../modeling/character/clay-bust.mjs";

test("clay study rejects an unregistered base or invalid controls",()=>{
  assert.throws(()=>clayBust(()=>Buffer.from("wrong revision")),/Unexpected asset/);
  for(const input of [{eyeSpacing:0},{levels:4},{maturity:NaN}]){
    assert.throws(()=>clayBust(()=>assert.fail(),input),/Invalid bust/);
  }
});
const dir=process.env.FOUNDRY_CLAY_ASSETS;
test("external pinned clay data reproduces the quad cage and preserves eye registration", {skip:!dir},()=>{
  const read=name=>readFileSync(join(dir,name));
  const a=clayBust(read);
  const {recipe}=JSON.parse(JSON.stringify(a));
  const b=clayBust(read,recipe);
  assert.deepEqual(a,b);
  const face=a.scene.meshes[0];
  assert.equal(face.positions.length,17837*3);
  assert.ok(face.positions.every(Number.isFinite));
  assert.ok(face.indices.every(i=>Number.isInteger(i)&&i>=0&&i<face.positions.length/3));
  const cage=clayBust(read,{levels:0});
  assert.deepEqual(cage.landmarks,a.landmarks);
  assert.equal(face.indices.length,4*cage.scene.meshes[0].indices.length);
  assert.throws(()=>clayBust(name=>name.endsWith(".gz")?Buffer.from("wrong"):read(name)),/Unexpected asset/);
});

import {clayDirectionSchema,resolveClayDirection} from "../modeling/character/clay-direction.mjs";
import {sculptClay} from "../modeling/character/clay-sculpt.mjs";

test("only registered numeric direction controls can select external morphs",()=>{
  for(const d of [{file:"foo"},{mouthCorners:2},{ageDetail:"1"},null,[],{temples:NaN}])
    assert.throws(()=>resolveClayDirection(d),/clay/);
  const targets=new Set();
  for(const key of Object.keys(clayDirectionSchema.properties)){
    for(const v of [-1,1]){
      for(const t of resolveClayDirection({[key]:v})){
        assert.match(t.sha256,/^[0-9a-f]{64}$/);
        targets.add(t.name);
      }
    }
  }
  assert.equal(targets.size,52);
  assert.deepEqual(resolveClayDirection({temples:0}),[]);
});

test("sculpt replays offline on a copy and rejects repeated edits, stale topology and bad target bytes",{skip:!dir},()=>{
  const read=f=>readFileSync(join(dir,f));
  const m=clayBust(read);
  const snapshot=JSON.stringify(m);
  const direction={occipitalDepth:-.12,temples:-.14,chinProjection:.1,cheekbones:.15,cupidBow:.19,
    mouthCorners:.15,upperLipVolume:.24,lowerLipVolume:.08,upperLipHeight:.18,mouthAsymmetry:.13};
  const c=sculptClay(read,m,direction);
  assert.equal(JSON.stringify(m),snapshot);
  assert.deepEqual(c.scene.meshes[0].indices,m.scene.meshes[0].indices);
  assert.notDeepEqual(c.scene.meshes[0].positions,m.scene.meshes[0].positions);
  assert.deepEqual(c.landmarks,m.landmarks);
  assert.equal(c.sculpt.verification,"pending");
  assert.deepEqual(sculptClay(read,JSON.parse(snapshot),c.sculpt.direction),c);
  assert.throws(()=>sculptClay(read,c,direction),/neutral/);
  assert.throws(()=>sculptClay(f=>f.startsWith("morph/")?Buffer.alloc(0):read(f),m,direction),/Unexpected asset/);
  m.scene.meshes[0].indices.reverse();
  assert.throws(()=>sculptClay(read,m,direction),/topology/);
});

import {closeContact,inspectContact} from "../modeling/character/clay-contact.mjs";

test("contact samples both globe loops and signed inner lip gaps without changing the source",{skip:!dir},()=>{
  const read=f=>readFileSync(join(dir,f));
  const neutral=clayBust(read);
  const original=JSON.stringify(neutral);
  const c=closeContact(neutral);
  assert.equal(JSON.stringify(neutral),original);
  assert.deepEqual(c.contact.after,inspectContact(JSON.parse(JSON.stringify(c))));
  assert.equal(c.contact.after.lips.samples,119);
  assert.ok(c.contact.after.lips.minMm>=0);
  assert.ok(c.contact.after.lips.rmsMm<c.contact.before.lips.rmsMm);
  assert.ok(c.contact.after.lids.every(l=>l.samples===224&&l.rmsMm<.03));
  const a=neutral.scene.meshes[0].positions,b=c.scene.meshes[0].positions;
  for(let i=0;i<a.length;i+=3){
    assert.equal(a[i],b[i]);
    if(a[i+1]>-.03)assert.equal(a[i+1],b[i+1]);
  }
  assert.throws(()=>closeContact(c),/already/);
  neutral.scene.meshes[0].indices.reverse();
  assert.throws(()=>inspectContact(neutral),/topology/);
});
test("signed clearance sees lip intersections that single triangle checks miss",{skip:!dir},()=>{
  const read=f=>readFileSync(join(dir,f));
  const neutral=clayBust(read);
  const c=sculptClay(read,neutral,{"occipitalDepth":-0.12,"temples":-0.14,"chinWidth":0.08,"chinProjection":0.09,"cheekbones":0.21,"cheekVolume":-0.12,"ageDetail":0.32,"underEye":0.26,"lidCrease":0.2,"lidFoldHeight":0.12,"mouthCorners":0.23,"cupidBow":0.32,"upperLipHeight":0.24,"lowerLipHeight":0.09,"upperLipVolume":0.28,"lowerLipVolume":0.14,"mouthAsymmetry":0.18,"cheekAsymmetry":0.11});
  assert.ok(inspectContact(c).lips.minMm<0);
  const corrected=closeContact(c);
  assert.ok(corrected.contact.after.lips.minMm>=0);
});
