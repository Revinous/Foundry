import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {composeAnatomy,reopenAnatomy} from "../modeling/character/clay-composition.mjs";
import {inspectContact} from "../modeling/character/clay-contact.mjs";
import {areasSafe} from "../modeling/character/dense-fit.mjs";
const path=process.env.FOUNDRY_GNM_STUDY;
const load=n=>JSON.parse(readFileSync(join(path,n+".json")));
const layers=[{region:"orbit",donor:"google",strength:.75},{region:"cheek",donor:"gnm",strength:.8}];
test("refuses empty and repeated compositions",()=>{
  assert.throws(()=>composeAnatomy({}, {},[]),/uncomposed/);
  assert.throws(()=>composeAnatomy({composition:{}},{},layers),/uncomposed/);
});
test("registered relief preserves contact, topology, protected zones and replay",{skip:!path},()=>{
  const base=load("fitClosed"),d={google:load("largeFit"),gnm:load("gnmFinal")};
  const inputs=JSON.stringify([base,d]);
  const out=composeAnatomy(base,d,layers);
  assert.ok(inputs===JSON.stringify([base,d]));
  const a=base.scene.meshes[0],b=out.scene.meshes[0];
  assert.deepEqual(a.indices,b.indices);
  assert.deepEqual(inspectContact(base),inspectContact(out));
  assert.ok(areasSafe(a.positions,b.positions,b.indices));
  assert.ok(!out.denseFit);
  let moved=0;
  a.positions.forEach((v,i)=>{
    if(v===b.positions[i])return;
    assert.equal(i%3,2);
    const x=Math.abs(a.positions[i-2]),y=a.positions[i-1];
    assert.ok(x<.06&&y>-.048&&y<.029&&v>.055);
    moved++;
  });
  assert.ok(moved>0);
  for(const layer of layers){
    const single=composeAnatomy(base,d,[layer]);
    assert.notEqual(single.composition.positions,out.composition.positions);
  }
  const receipt=JSON.parse(JSON.stringify(out.composition));
  assert.ok(JSON.stringify(out)===JSON.stringify(reopenAnatomy(base,d,receipt)));
  assert.throws(()=>reopenAnatomy(base,{...d,google:d.gnm},receipt),/Stale/);
  assert.throws(()=>composeAnatomy(base,d,[...layers,layers[0]]),/Invalid/);
  assert.throws(()=>composeAnatomy(base,d,[{...layers[0],strength:Infinity}]),/Invalid/);
  d.google.scene.units="mm";
  assert.throws(()=>composeAnatomy(base,d,layers),/registered/);
});
