import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {contactPose} from "../viewer/registered-portrait.mjs";
import {inspectContact,lidAttachments,oralLining} from "../modeling/character/clay-contact.mjs";
const study=process.env.FOUNDRY_GNM_STUDY;
test("invalid contact control cannot damage the rest master",()=>{
  for(const x of [NaN,Infinity,-.1,1.01,null,"1"])
    for(const key of ["closure","blink"])assert.throws(()=>contactPose({},[],null,{[key]:x}),/Invalid/);
  assert.throws(()=>contactPose({},[],null,{closure:1}),/Missing/);
});
test("lid margins close over the sphere and recover without accumulating displacement",()=>{
  const ring=[[0,.003,.004],[.005,0,0],[0,-.003,.004],[-.005,0,0]],lids=[{ring,center:[0,0,0],radius:.005}];
  const face={positions:ring.flat()},base=structuredClone(face);
  const sample=contactPose(face,lids,null,{blink:1});
  assert.ok(sample.positions[1]<base.positions[1]);
  assert.ok(sample.positions[7]>base.positions[7]);
  for(const p of sample.lids[0].ring)assert.ok(Math.abs(Math.hypot(...p)-.005)<1e-9);
  assert.deepEqual(face,base);
  assert.deepEqual(contactPose(face,lids,null).positions,base.positions);
});
test("registered actor compresses lips with positive gap and keeps globe contact between keys",{skip:!study},()=>{
  const actor=JSON.parse(readFileSync(join(study,"fitClosed.json")));
  const face=actor.scene.meshes[0],lids=lidAttachments(actor),lining=oralLining(actor);
  let previous=Infinity;
  for(const amount of [0,.25,.5,.75,1]){
    const posed=contactPose(face,lids,lining,{blink:amount,closure:amount});
    const report=inspectContact({...actor,scene:{...actor.scene,meshes:[{...face,positions:posed.positions}]}});
    assert.ok(report.lips.minMm>=0);
    assert.ok(report.lips.maxMm<previous);previous=report.lips.maxMm;
    assert.ok(report.lids.every(l=>l.rmsMm<.02));
  }
  assert.ok(previous<.06);
  assert.deepEqual(contactPose(face,lids,lining).positions,face.positions);
});
