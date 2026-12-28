// Public source projects only what a trusted host verified from original receipts.
// No scene, agent reply or release manifest can supply a verifier or attest itself.
import { workshop } from "./workshop/actions.mjs";
import { registeredControls } from "./workshop/registered.mjs";
import { captureControls } from "./workshop/capture.mjs";
import { physicsSchema } from "./workshop/physics.mjs";
import { key, text } from "./organic/evidence.mjs";

import { integrationStatus, mandatory } from "./integration-status.mjs";
export { integrationStatus, mandatory };

export async function workshopInventory() {
  const unavailable = () => { throw Error("Inventory only"); };
  const renderer = { cuda:true, preview: unavailable, trace: unavailable, movie: unavailable, dailies: unavailable };
  const { tools, call } = workshop({ canEdit: true }, renderer, ["film","preview","trace"], {videoPixels:1});
  const operations = await call("discover", {query:"*"});
  return [
    ...tools.map(({name}) => "workshop." + name),
    ...operations.map(({name}) => "model." + name),
    ...tools.flatMap(({name,inputSchema}) => (inputSchema.properties.device?.enum ?? [])
      .map(device=>"workshop."+name+"."+device)),
    ...physicsSchema.properties.kind.enum.map(kind => "workshop.simulate." + kind),
  ].sort();
}

async function inventory() {
  const { openOrganicWorkshop } = await import("./workshop/organic.mjs");
  const { resolveReferences,releaseReferences } = await import("./organic/review.mjs");
  const context = {scope:"release-inventory",brief:"Inspect supported operations."};
  const references = await resolveReferences(context);
  let host;
  try {
    host = openOrganicWorkshop({...context,database:":memory:",references,allowModeling:true,creativeAuthoring:true});
    const {builders,operations,regions}=await host.call("discover",{});
    const available=builders.flatMap(b=>Object.keys(b.params).map(k=>b.id+"."+k));
    const {editGuide,buildGuide,physicsGuide}=builders[0].params.workshop;
    const commands=[editGuide,buildGuide,physicsGuide].flatMap(guide =>
      Object.values(guide).filter(v=>text(v?.op)).map(v=>"creative."+v.op));
    // Scoped builders must never require loading a private asset to list controls.
    const registered=Object.keys(registeredControls).map(k=>"registeredPortrait."+k);
    const params = captureControls({eyes:true,color:{references:true}});
    const capture = [...Object.keys(params),...Object.values(params).map(p=>p.capability)].map(k=>"capture."+k);
    return [...new Set([...await workshopInventory(),...available,...registered,...capture,...commands,
      ...operations.concat("search","authorize","author","bake").map(op=>"organic."+op),...Object.keys(regions).map(k=>"organic.region."+k)])].sort();
  } finally {
    host?.close();
    releaseReferences(references);
  }
}

// A source-only check has no live host or private evidence. Explicit claims must
// pass the same gate and must belong to the current catalog and implementation.
export async function releaseScope(options) {
  return project(await inventory(),options);
}

// Optional source-only audit. Never call this from the public release builder.
// Authority coverage means every source file has been reviewed, not that a
// model has exercised the controls. A changed source digest reopens the proof.
export async function privateCanvasScope({claims,model,resolve}={}) {
  const {readFileSync} = await import("node:fs");
  const {verifyAuthority} = await import("../canvas-engine/authority.mjs");
  verifyAuthority();
  const registry = JSON.parse(readFileSync(new URL("../canvas-engine/authority.json",import.meta.url),"utf8"));
  const controls = Object.values(registry).flatMap(row=>row.controls ?? []);
  if (!controls.length || !controls.every(text)) throw Error("Invalid private control inventory");
  const implementation = key(registry);
  return {implementation,...project(controls.map(k=>"canvas."+k).sort(),{claims,implementation,model,resolve})};
}

function project(names,{claims=[],implementation,model,resolve}={}) {
  const all = new Set(names), verified = [];
  if (!Array.isArray(claims)) throw Error("Expected capability claims");
  for (const claim of claims) {
    const capability = claim?.capability;
    if (!all.has(capability)) throw Error("Unknown or duplicate capability claim");
    const status = integrationStatus({capability,implementation,model},claim.receipts,resolve);
    if (!status.fully_integrated) throw Error("Unqualified capability " + capability);
    all.delete(capability);
    verified.push(capability);
  }
  return {required:mandatory,minimumSubjects:2,verified:verified.sort(),
    unqualifiedByDefault:[...all],fully_integrated:all.size===0 && verified.length>0};
}
