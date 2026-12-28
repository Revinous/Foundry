import { test } from "node:test";
import assert from "node:assert/strict";
import { integrationStatus, mandatory, releaseScope, privateCanvasScope } from "../tools/qualification.mjs";
import { registeredControls } from "../tools/workshop/registered.mjs";
import { captureControls } from "../tools/workshop/capture.mjs";
import { key } from "../tools/organic/evidence.mjs";

const binding = {capability:"registeredPortrait.oil", implementation:key("build"), model:"fixture"};
function study(run,subject=run) {
  const hash = k=>key([run,k]);
  const before=hash("a"), after=hash("b"), selection=hash("choice"), render=hash("render");
  const facts = {
    implementation:{source:binding.implementation,rebuilt:binding.implementation},
    discovery:{unaided:true,catalog:hash("schema"),selection},
    understanding:{selection,rationale:"reduce reflected sheen",limitations:"estimated from one image"},
    execution:{selection,isolated:true,grant:hash("permit"),before,after},
    observation:{after,render,inspection:hash("inspect")},
    refinement:{before,after,render,review:hash("judge"),independent:true,verdict:"improved",retained:after},
    persistence:{after,reopened:after,handoff:after,restart:after,duplicateCalls:0},
  };
  return Object.entries(facts).map(([stage,f])=>({...binding,run,subject,stage,...f}));
}
function host(records) {
  // In-memory test double. Live receipts are verified in the private consumer.
  const db=new Map(records.map(r=>[key(r),r]));
  const resolve=k=>({...db.get(k),receipt:k}),receipts=records.map(r=>key(r));
  return {resolve,receipts,report:()=>integrationStatus(binding,receipts,resolve)};
}
const trials=()=>[...study("A"),...study("B")];

test("seven checks and independent repeatability are mandatory",()=>{
  assert.deepEqual(mandatory,["implementation","discovery","understanding","execution","observation","refinement","persistence"]);
  assert.deepEqual(host(trials().reverse()).report(),{
    fully_integrated:true,outstanding:[],generalized:true,qualifyingRuns:2});
  const single=host(study("A")).report();
  assert.equal(single.fully_integrated,false);
  assert.equal(single.generalized,false);
  assert.deepEqual(single.outstanding,[]);
  assert.equal(host([...study("A"),...study("B","A")]).report().fully_integrated,false);
  for(const stage of mandatory){
    const status=host(trials().filter(r=>r.stage!==stage)).report();
    assert.ok(status.outstanding.includes(stage),stage);
    assert.equal(status.fully_integrated,false);
  }
});

test("reject booleans, inherited state, bad receipt references and model-authored claims",()=>{
  const flags=Object.fromEntries(mandatory.map(k=>[k,true]));
  for(const record of [flags,Object.create(flags),{...flags,verification:true,generalization:true}])
    assert.deepEqual(integrationStatus(record).outstanding,mandatory);
  const {receipts,resolve}=host(trials());
  for(const reader of [undefined,()=>true,()=>flags,id=>({...resolve(id),receipt:key("other")}),()=>{throw Error("missing")},async()=>flags])
    assert.equal(integrationStatus(binding,receipts,reader).fully_integrated,false);
  for(const ids of [[...receipts,receipts[0]],[...receipts,"missing"],[...receipts,key("missing")]])
    assert.equal(integrationStatus(binding,ids,resolve).fully_integrated,false);
});

test("no forced discovery, weak attribution, vote ties or replay costs",()=>{
  for(const [stage,patch] of [
    ["implementation",{rebuilt:key("stale")}],["implementation",{source:key("stale"),rebuilt:key("stale")}],
    ["observation",{render:key(["A","b"])}],["refinement",{review:key(["B","judge"])}],
    ["observation",{inspection:key(["B","inspect"])}],["discovery",{unaided:false}],
    ["understanding",{limitations:" "}],["understanding",{selection:key("wrong")}],
    ["execution",{isolated:false}],["execution",{before:key(["A","b"])}],
    ["execution",{grant:1}],["observation",{after:key("different")}],
    ["refinement",{independent:false}],["refinement",{render:key("previous")}],
    ["refinement",{verdict:"tie"}],["refinement",{retained:key("old")}],
    ["persistence",{handoff:key("wrong")}],["persistence",{duplicateCalls:1}],
    ["persistence",{restart:null}],["persistence",{reopened:false}],
  ]){
    const rows=trials();
    Object.assign(rows.find(r=>r.stage===stage),patch);
    assert.equal(host(rows).report().fully_integrated,false,stage);
  }
});

test("no pooling evidence across run boundaries or reusing a render as a new subject",()=>{
  for(const patch of [{model:"other"},{capability:"registeredPortrait.seed"},{implementation:key("new")},
    {subject:"different"},{run:"other"}]){
    const rows=trials();
    Object.assign(rows[0],patch);
    assert.equal(host(rows).report().fully_integrated,false);
  }
  assert.equal(host([...study("A"),...study("B","A ")]).report().fully_integrated,false);
  const duplicate=study("A").map(r=>({...r,run:"fake",subject:"new"}));
  assert.equal(host([...study("A"),...duplicate]).report().fully_integrated,false);
  const complementary=trials().filter(r=>r.run==="A"?r.stage!=="discovery":r.stage!=="persistence");
  assert.equal(host(complementary).report().qualifyingRuns,0);
});

test("source inventory defaults open and tracks scoped, creative and conventional tools",async()=>{
  const {unqualifiedByDefault:ids,verified,required,fully_integrated}=await releaseScope();
  assert.deepEqual(required,mandatory);
  assert.deepEqual(verified,[]);
  assert.equal(fully_integrated,false);
  assert.deepEqual(ids,[...new Set(ids)].sort());
  for(const name of ["capture.lidContact","humanoid.eyeResponse","workshop.render_film",
    "model.program","model.graph","model.film","organic.author","organic.bake",
    "organic.search","organic.authorize","workshop.trace.cuda","organic.region.skin","creative.material","creative.build","creative.ripples","workshop.simulate.cloth",
    ...Object.keys(registeredControls).map(k=>"registeredPortrait."+k),
    ...Object.keys(captureControls({eyes:true,color:{references:true}})).map(k=>"capture."+k)])
    assert.ok(ids.includes(name),name);
  assert.ok(ids.some(k=>k.startsWith("model.")));
  assert.ok(!ids.includes("capture.undefined"));
});

test("release claims cannot misstate eligibility, qualify unrelated tools or leak receipts",async()=>{
  const {resolve,receipts}=host(trials());
  const claim={capability:binding.capability,receipts};
  const config={...binding,claims:[claim],resolve};
  await assert.rejects(releaseScope({claims:[claim]}),/Unqualified/);
  await assert.rejects(releaseScope({...config,model:"other"}),/Unqualified/);
  await assert.rejects(releaseScope({...config,claims:[claim,claim]}),/duplicate/);
  await assert.rejects(releaseScope({...config,claims:[{...claim,capability:"unknown"}]}),/Unknown/);
  const report=await releaseScope(config);
  assert.deepEqual(report.verified,[binding.capability]);
  assert.ok(!report.unqualifiedByDefault.includes(binding.capability));
  assert.ok(report.unqualifiedByDefault.includes("registeredPortrait.seed"));
  assert.equal(report.fully_integrated,false);
  assert.ok(!JSON.stringify(report).includes(receipts[0]));
});

test("public release never includes private Canvas status",async()=>{
  const {existsSync}=await import("node:fs");
  const catalog=await releaseScope();
  assert.ok(catalog.unqualifiedByDefault.every(k=>!k.startsWith("canvas.")));
  if(!existsSync(new URL("../canvas-engine/src",import.meta.url)))return;
  const local=await privateCanvasScope();
  assert.match(local.implementation,/^[a-f0-9]{64}$/);
  assert.equal(local.fully_integrated,false);
  assert.equal(local.verified.length,0);
  assert.ok(local.unqualifiedByDefault.length>0);
  const capability=local.unqualifiedByDefault[0];
  await assert.rejects(releaseScope({claims:[{capability}]}),/Unknown/);
  await assert.rejects(privateCanvasScope({claims:[{capability}]}),/Unqualified/);
});
