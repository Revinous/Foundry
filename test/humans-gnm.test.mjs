import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {openGNM} from "../modeling/character/gnm-head.mjs";
import {exportGLB,validateScene} from "../dist/index.js";

const dir=process.env.FOUNDRY_GNM_STUDY;
const json=name=>JSON.parse(readFileSync(join(dir,name+".json")));
const provider=()=>openGNM(readFileSync(join(dir,"gnm_head.npz")));
test("GNM refuses unknown bytes before decoding",()=>{
  assert.throws(()=>openGNM(Buffer.from("not the published v4.0 data")),/pinned/);
});
test("real GNM head supports independent identity and expression edits and six-part replay",{skip:!dir},()=>{
  const p=provider(),base=p.build();
  const shape=p.build({identity:[.35]});
  const edited=p.build({identity:[.35],expression:[.25]});
  const mesh=c=>c.scene.meshes[0].positions;
  assert.notDeepEqual(mesh(base),mesh(shape));
  assert.notDeepEqual(mesh(edited),mesh(shape));
  assert.deepEqual(edited.scene.meshes.map(m=>m.positions.length/3),[12466,771,771,1440,1440,933]);
  assert.equal(edited.scene.meshes.reduce((s,m)=>s+m.indices.length/3,0),35324);
  validateScene(edited.scene);
  const replay=p.reopen(JSON.parse(JSON.stringify(edited.recipe)));
  assert.deepEqual(exportGLB(edited.scene).bytes,exportGLB(replay.scene).bytes);
  assert.throws(()=>p.build({identity:[NaN]}));
  assert.throws(()=>p.build({expression:Array(384).fill(0)}));
  assert.throws(()=>p.reopen({...edited.recipe,sha256:"wrong"}));
  assert.deepEqual(base,p.build());
});
test("matched shipwright solve, stale receipt rejection and deterministic reopen",{skip:!dir},()=>{
  const p=provider(),target=json("../reference"),source=json("../gnmIdentity");
  const dir=p.estimateIdentity({source:json("../gnmNeutral"),target});
  assert.equal(dir.identity.length,170);
  assert.ok(Math.max(...dir.identity.map(Math.abs))<=3.00000001);
  const fitted=p.fit(dir,{source,target});
  assert.equal(fitted.denseFit.training,374);
  assert.equal(fitted.denseFit.depth,null);
  assert.deepEqual(p.reopen(fitted.recipe,{source,target}),fitted);
  assert.throws(()=>p.reopen(fitted.recipe,{source,target:{...target,image:"bad"}}),/Stale/);
  assert.throws(()=>p.fit(dir,{source,target:source}),/matched/);
  assert.throws(()=>p.estimateIdentity({source,target:{...target,detector:"bad"}}));
});
