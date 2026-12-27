// Trusted, single-writer host. Append before every external operation. No
// implicit model calls, network requests, automatic retries or cache grants.
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createProduction } from "../../dist/index.js";
import { validateWorld } from "../offline/film-plan.mjs";
import { bytes, check, digest, inspectTake, key, matched, sha, sourceOf, text } from "./evidence.mjs";
import { blindSlate, criteria, details, judge, playback, showMovies } from "./blind.mjs";
import { placementLock, translate, motionEdit, motionComparison } from "./correction.mjs";
import { contextFor } from "./references.mjs";

const pathFor = (dir,n) => join(dir,String(n).padStart(8,"0")+".json");
const store = (path,body) => writeFile(path,body,{flag:"wx",flush:true});
const natural = n=>Number.isSafeInteger(n)&&n>=0;
const version=1;
const local = paths=>Object.fromEntries(["film","world","frames","video"].filter(k=>paths[k]).map(k=>[k,resolve(paths[k])]));

async function history(dir) {
  const files = (await readdir(dir)).filter(f=>/^\d{8}\.json$/.test(f)).sort();
  const rows=[];
  for(let i=0;i<files.length;i++){
    const {event,prior,id}=JSON.parse(await bytes(pathFor(dir,i)));
    check(prior===(rows.at(-1)?.id??null) && key({event,prior})===id,"Damaged review ledger");
    rows.push({event,id});
  }
  return rows;
}

function usage(record) {
  check(record && text(record.receipt) && natural(record.elapsedMs) &&
        natural(record.tokens) && natural(record.interventions),"Missing cost receipt");
  for (const field of ["peakRam","peakGpu","temporaryBytes"])
    if(record[field]!==undefined) check(natural(record[field]),"Invalid resource counter");
  return record;
}

function costs(events,current) {
  const records=events.flatMap(e=>e.costs??[]);
  check(new Set(records.map(r=>r.receipt)).size===records.length,"Duplicate cost receipt");
  const sum=k=>records.reduce((n,r)=>n+r[k],0);
  const peak=k=>records.every(r=>natural(r[k])) ? Math.max(...records.map(r=>r[k])) : null;
  return {attempts:events.filter(e=>e.type==="started").length,
    elapsedMs:sum("elapsedMs"),tokens:sum("tokens"),interventions:sum("interventions"),
    peakRam:peak("peakRam"),peakGpu:peak("peakGpu"),temporaryBytes:peak("temporaryBytes"),
    msPerAcceptedSecond:current.accepted ? sum("elapsedMs")/current.proof.seconds : null};
}

async function exact(entry) {
  const proof=await inspectTake(entry.paths);
  check(proof.id===entry.proof.id,"Stale production evidence");
}

function validatePlan(plan) {
  check([plan.brief,plan.scope,plan.author,plan.style,plan.action].every(text) &&
        Array.isArray(plan.unresolved) && Array.isArray(plan.protected) &&
        Array.isArray(plan.checks) && plan.checks.length && plan.checks.every(text) &&
        Array.isArray(plan.frames) && plan.frames.length && plan.frames.every(natural) &&
        criteria.every(c=>text(plan.rubric?.[c])) && criteria.includes(plan.negative.criterion) &&
        natural(plan.negative.first) && plan.negative.first<=plan.negative.last && natural(plan.negative.last) &&
        natural(plan.budget?.elapsedMs) && natural(plan.budget?.tokens) &&
        Number.isFinite(plan.target) && plan.target>=80 && plan.target<=100,"Incomplete or invalid review plan");
}

export async function openReview(folder,input,references,policy) {
  const dir=resolve(folder);
  const plan=JSON.parse(JSON.stringify(input));
  validatePlan(plan);
  const context = ()=>contextFor(references,plan.scope,plan.brief);
  context();
  const grant=policy?await placementLock(dir,policy,plan):null;
  const lock=key({version,plan,refs:references.lock,...(grant?{grant}:{})});
  async function currentGrant(){
    if(grant)check(await placementLock(dir,policy,plan)===grant,"Changed placement grant");
  }
  await mkdir(dir,{recursive:true});
  const journal=await history(dir);
  const events=journal.map(r=>r.event);
  async function append(entry) {
    const event=JSON.parse(JSON.stringify(entry));
    const prior=journal.at(-1)?.id??null;
    const row={event,prior,id:key({event,prior})};
    await store(pathFor(dir,journal.length),JSON.stringify(row));
    events.push(event);
    journal.push(row);
  }
  async function start(paths) {
    paths=local(paths);
    const proof=await inspectTake(paths);
    check(proof.complete && [...plan.frames,plan.negative.last].every(f=>f<proof.stop),
      "Freeze a complete film with valid review frames");
    return {proof,paths,accepted:false};
  }
  if(!events.length){
    const original=await start(plan.base);
    const control=await start(plan.negative.take);
    check(matched(original.proof,control.proof).matched && original.proof.movie!==control.proof.movie,
      "Need a distinct negative control with matched presentation");
    await append({type:"freeze",plan,version,lock,references,original,control,costs:[usage(plan.initialUsage)]});
  }
  const {original,control}=events[0];
  check(events[0].lock===lock,"Changed brief, rubric or references require a new review");
  function current(){
    let retained=original;
    for(const e of events){
      if(e.type==="review" && e.result.accepted) retained={...e.entry,accepted:true};
      if(e.type==="restore") retained=original;
    }
    return retained;
  }
  const waiting=()=>events.at(-1).type==="started";
  async function inspect() {
    context();
    await currentGrant();
    const best=current();
    await exact(best);
    if(best!==original) await exact(original);
    await exact(control);
    const reasons=references.missing.map(m=>m.role+": "+m.reason).concat(plan.unresolved);
    if(waiting()) reasons.push("Uncertain usage. Reconcile before retrying.");
    return {lock,retained:best.proof.id,paths:{...best.paths},accepted:best.accepted,
      costs:costs(events,best),reasons,last:journal.at(-1).id};
  }
  function authorize(estimate) {
    const cost=costs(events,current());
    for(const k of ["elapsedMs","tokens"]) check(natural(estimate?.[k]) &&
      estimate[k]+cost[k]<=plan.budget[k],"Unapproved "+k+" estimate");
  }
  async function propose(defect,edit,estimate) {
    defect=structuredClone(defect);
    edit=structuredClone(edit);
    estimate=structuredClone(estimate);
    const {retained}=await inspect();
    check(!waiting(),"Uncertain usage");
    const base=current();
    check(defect.take===retained && criteria.includes(defect.criterion) &&
      [defect.observation,defect.cause,defect.expected,defect.target].every(text) &&
      defect.severity==="required" && natural(defect.first) && natural(defect.last) &&
      defect.first<=defect.last && defect.last<base.proof.stop &&
      defect.evidence===base.proof.images[defect.first],"Stale or ambiguous defect");
    const moves=edit.kind==="placement.translation";
    const motion=edit.kind==="motion.translation";
    const combined=edit.kind==="combine";
    const material=!moves&&!motion&&!combined;
    if(material)check(["roughness","metallic","clearcoat","clearcoatRoughness","anisotropy","baseColor"]
      .includes(edit.field) && Object.keys(edit).every(k=>["field","value"].includes(k)),
      "Unsupported correction");
    const source=await sourceOf(base.paths);
    const mat=source.scene.materials.find(m=>m.id===defect.target);
    const owners=source.scene.nodes.filter(n=>n.materialId===defect.target);
    if(material)check(mat && owners.length===1 && ![mat.id,owners[0].id].some(id=>plan.protected.includes(id)),
      "Missing, shared or protected surface");
    if(material)check(key(mat[edit.field]??null)!==key(edit.value),"No-op edit");
    const op=key({base:base.proof.filmSha256,target:defect.target,edit,...(material?{}:{lock,take:retained})});
    const old=events.find(e=>e.type==="proposal" && e.op===op);
    if(old) {
      check(key(old.defect)===key(defect),"Duplicate edit with different diagnosis");
      await bytes(old.film,old.filmSha256);
      await bytes(old.world,old.worldSha256);
      return structuredClone(old);
    }
    authorize(estimate);
    const placement=moves?await translate(dir,policy,edit,source,plan.protected,defect.target,op):null;
    let change=motion?motionEdit(source.scene,edit,defect.target,plan):null;
    if(combined){
      check(edit.version===1 && Object.keys(edit).length===3&&Array.isArray(edit.operations)&&
        edit.operations.length===2&&new Set(edit.operations).size===2,"Expected two separate proposals");
      const parents=edit.operations.map(id=>events.find(e=>e.type==="proposal"&&e.op===id));
      check(parents.every(p=>p&&p.defect.take===retained&&p.edit.kind!=="combine")&&
        parents.some(p=>p.defect.target===defect.target),"Missing common parent");
      const occupied=new Set();
      for(const parent of parents){
        await bytes(parent.film,parent.filmSha256);
        await bytes(parent.world,parent.worldSha256);
        const target=parent.defect.target;
        const branch=await sourceOf(parent);
        check(key(branch.world)===key(source.world),"Unrelated world changes");
        if(parent.change){
          check(!change&&!occupied.has(target),"Overlapping motion");
          change=motionEdit(source.scene,parent.edit,target,plan);
          occupied.add(target);
        }else if(parent.placement){
          const id=parent.placement.root;
          const n=source.scene.nodes.find(x=>x.id===id);
          check(n&&!occupied.has(id)&&key(n.transform.translation)===key(parent.edit.expected),
            "Conflicting placement");
          n.transform.translation=structuredClone(parent.edit.value);
          occupied.add(id);
        }else{
          const m=source.scene.materials.find(x=>x.id===target);
          const owner=source.scene.nodes.find(n=>n.materialId===target);
          check(m&&owner&&!occupied.has(owner.id),"Overlapping material");
          m[parent.edit.field]=structuredClone(parent.edit.value);
          occupied.add(owner.id);
        }
      }
      // Motion on an ancestor of a second edited object also changes its world transform.
      const byId=new Map(source.scene.nodes.map(n=>[n.id,n]));
      for(const id of occupied){
        for(let n=byId.get(id);n;n=byId.get(n.parentId))
          check(!occupied.has(n.parentId),"Edits share a transform");
      }
    }
    if(material)mat[edit.field]=edit.value;
    validateWorld(source.scene,source.world);
    const studio=await createProduction(source.scene);
    const content=studio.save({...source.cut,revision:studio.revision});
    const filmSha256=sha(content),binding=JSON.stringify({filmSha256,world:source.world});
    const draft={type:"proposal",...(placement?{placement}:{}),...(change?{change}:{}),op,edit,estimate,defect,filmSha256,worldSha256:sha(binding),
      film:join(dir,op+".film.json"),world:join(dir,op+".world.json")};
    for(const [file,body] of [[draft.film,content],[draft.world,binding]]){
      try { await store(file,body); }
      catch(e) { if(e.code!=="EEXIST") throw e; await bytes(file,sha(body)); }
    }
    await append(draft);
    return draft;
  }
  // render receives paths and a frozen operation ID; it cannot replace the
  // baseline. A crashed external call always leaves an unresolved reservation.
  async function evaluate(op,host) {
    const status=await inspect();
    const draft=events.find(e=>e.type==="proposal" && e.op===op);
    check(draft,"Unknown proposal");
    const prior=events.find(e=>e.type==="review" && e.op===op);
    if(prior) {
      await exact(prior.entry);
      const active=prior.entry.proof.id===status.retained;
      return structuredClone({...prior.result,replay:true,current:status.retained,
        accepted:active && prior.result.accepted,originalDecision:prior.result.decision,
        decision:active?prior.result.decision:"retain previous"});
    }
    if(status.reasons.length) return {decision:"blocked",accepted:false,blockers:status.reasons};
    const base=current(), reviewer=host.identity;
    check(base.proof.id===draft.defect.take,"Stale parent");
    check(text(reviewer) && reviewer.trim().toLowerCase()!==plan.author.trim().toLowerCase(),
      "Independent reviewer required");
    check(!events.some(e=>e.type==="started" && e.op===op),"Already attempted. Choose a different strategy.");
    await bytes(draft.film,draft.filmSha256);
    await bytes(draft.world,draft.worldSha256);
    authorize(draft.estimate);
    await append({type:"started",op,reviewer});
    const counter=[];
    const record=r=>{
      counter.push(usage(structuredClone(r)));
      const spent=costs([...events,{costs:counter}],base);
      for(const field of ["elapsedMs","tokens"])
        check(spent[field]<=plan.budget[field],"Exhausted "+field+" authority, reconcile usage");
    };
    const output=await host.render(structuredClone(draft));
    record(output.usage);
    const candidate=await start({film:draft.film,world:draft.world,frames:output.frames,video:output.video});
    await bytes(draft.world,draft.worldSha256);
    check(candidate.proof.filmSha256===draft.filmSha256,"Unexpected rendered revision");
    const comparison=motionComparison(matched(base.proof,candidate.proof),base.proof,candidate.proof,draft.change);
    let result;
    if(!comparison.matched || !comparison.changedFrames.some(f=>f>=draft.defect.first && f<=draft.defect.last)){
      result={decision:"retain previous",accepted:false,blockers:["Unmatched presentation or unchanged defect frames"]};
    } else {
      const entries=[base,candidate,control];
      const takes=entries.map(e=>e.proof);
      const technical=structuredClone(await host.verify(structuredClone(candidate),[...plan.checks]));
      check(technical.take===candidate.proof.id && digest(technical.receipt) &&
        plan.checks.every(k=>technical.checks?.[k]===true),"Missing exact technical verification");
      const slate=blindSlate(takes);
      const common={brief:plan.brief,style:plan.style,action:plan.action,rubric:plan.rubric,
        decisions:plan.decisions??[],constraints:plan.constraints??[]};
      function remaining(){
        const spent=costs([...events,{costs:counter}],base);
        const elapsedMs=plan.budget.elapsedMs-spent.elapsedMs, tokens=plan.budget.tokens-spent.tokens;
        check(elapsedMs>0 && tokens>0,"Authority exhausted before review, reconcile usage");
        return {elapsedMs,tokens};
      }
      context();
      const screening=await host.screen({...structuredClone(common),movies:await showMovies(slate,entries)},remaining());
      record(screening.usage);
      const observations=playback(screening.items,slate,takes);
      const screens=await details(observations,slate,entries,plan.frames);
      const response=await host.assess({...structuredClone(common),screens,observations:structuredClone(observations),
        references:context()},remaining());
      record(response.usage);
      result=judge({response:response.items,slate,takes,reviewer,plan,defect:draft.defect,observations,technical});
      result.slate=slate;
    }
    context();
    await exact(base);
    await exact(control);
    await exact(candidate);
    await currentGrant();
    await append({type:"review",op,comparison,result,entry:candidate,costs:counter});
    return result;
  }
  async function restore(reason){
    check(!waiting() && text(reason),"Need a reason and reconciled usage");
    await exact(original);
    await append({type:"restore",reason,from:current().proof.id});
    return inspect();
  }
  async function reconcile(op,receipt,reason) {
    check(waiting() && events.at(-1).op===op && text(reason),"No matching unresolved operation");
    const costs=[usage(receipt)];
    check(!events.some(e=>e.costs?.some(c=>c.receipt===receipt.receipt)),"Repeated usage receipt");
    await append({type:"abandoned",op,costs,reason});
  }
  let busy=false;
  function exclusive(work) {
    return async (...args)=>{
      check(!busy,"Another local operation is in progress");
      busy=true;
      try {return await work(...args);}
      finally {busy=false;}
    };
  }
  return {inspect,propose:exclusive(propose),evaluate:exclusive(evaluate),
    reconcile:exclusive(reconcile),restore:exclusive(restore)};
}
