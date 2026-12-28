// Only receipt plumbing is simulated. Film edits, opening, hashing, sample
// generation, filesystem journal and policy enforcement are real.
import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {mkdtemp,mkdir,rm,writeFile,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {execFileSync} from "node:child_process";
import {createProduction} from "../dist/index.js";
import {prepare} from "../tools/offline/film-plan.mjs";
import {sha} from "../tools/organic/evidence.mjs";
import {criteria, openReview, inspectTake, compareTakes, resolveReferences, releaseReferences, contextFor, reportTrials} from "../tools/organic/review.mjs";

import {brief,scope,resolve,usage,encode,reviewer} from "./review-fixture.mjs";
const roles=["scale","surface","motion"];
const expires="2090-01-01T00:00:00Z";
function reference(role){
  const bytes=Buffer.from("fixture "+role);
  return {role,id:role,source:"controlled fixture",terms:"local evaluation",camera:"known fixture",
    uncertainty:"not visual evidence",rights:{scope,receipt:role,context:true,review:true,retention:"session",expires},
    sha256:sha(bytes),bytes};
}
test("local visual context is preferred and permission is scoped to the missing role",async()=>{
  const permission={scope,receipt:"consent-1",lookup:true,request:true,queries:{motion:"motion test"},expires};
  const calls=[];
  const host={lookup:async q=>{calls.push(q);return [reference("motion")];},
    request:async q=>{calls.push(q);return reference("motion").bytes;}};
  const args={scope,brief,supplied:roles.slice(0,2).map(reference)};
  assert.equal((await resolveReferences(args,host)).ready,false);
  assert.equal((await resolveReferences({...args,permission:{...permission,scope:"other"}},host)).ready,false);
  assert.equal(calls.length,0);
  const refs=await resolveReferences({...args,permission},host);
  assert.equal(refs.ready,true);
  assert.deepEqual(calls.map(x=>x.role),["motion","motion"]);
  assert(!JSON.stringify(calls).includes(brief));
  assert(!JSON.stringify(refs).includes("bytes"));
  assert.throws(()=>contextFor(refs,"other",brief));
  assert.equal(contextFor(refs,scope,brief).length,3);
  releaseReferences(refs);
  assert.throws(()=>contextFor(refs,scope,brief));
  await assert.rejects(resolveReferences({...args,permission},{...host,request:()=>Buffer.from("different")}),/Changed/);
  const blocked=reference("motion");
  blocked.rights.retention="forever";
  const before=calls.length;
  assert(!(await resolveReferences({...args,supplied:[...args.supplied,blocked],permission},host)).ready);
  assert.equal(before,calls.length);
});

async function film(dir,tag) {
  const production=await createProduction({version:1,units:"m",up:"Y",clips:[],
    materials:[{id:"brass",baseColor:[.5,.4,.1],metallic:1,roughness:tag/10}],
    meshes:[{id:"tri",positions:[0,0,0,1,0,0,0,1,0],indices:[0,1,2]}],
    nodes:[{id:"plate",meshId:"tri",materialId:"brass",parentId:null,
      transform:{rotation:[0,0,0,1],translation:[0,0,0],scale:[1,1,1],pivot:[0,0,0]}}]});
  const cut=production.start(null,12);
  cut.shots[0].frames=2;cut.shots[0].keys.length=1;
  const content=production.save(cut);
  const film=join(dir,tag+".film.json"),world=join(dir,tag+".world.json");
  await writeFile(film,content);
  await writeFile(world,JSON.stringify({filmSha256:sha(content),world:{}}));
  return encode({film,world},tag);
}

async function setup(t,overrides={},refs=resolve()){
  const dir=await mkdtemp(join(tmpdir(),"organic-review-"));
  t.after(()=>rm(dir,{force:true,recursive:true}));
  const base=await film(dir,1),negative=await film(dir,2);
  const proof=await inspectTake(base),folder=join(dir,"ledger");
  const plan={trial:"A",base,negative:{take:negative,criterion:"surfaces",first:0,last:1},style:"realistic",
    action:"orbit",author:"artist",brief,scope,checks:["contacts"],unresolved:[],protected:[],frames:[0,1],
    rubric:Object.fromEntries(criteria.map(k=>[k,k])),budget:{tokens:12,elapsedMs:100},target:80,
    initialUsage:usage("baseline"),...overrides};
  const issue={take:proof.id,target:"brass",criterion:"surfaces",severity:"required",first:0,last:1,
    evidence:proof.images[0],observation:"Missing diffuse response",cause:"Polished too much",expected:"Wider highlight"};
  const edit={field:"roughness",value:.6}, estimate={elapsedMs:40,tokens:5};
  const session=await openReview(folder,plan,await refs);
  return {dir,folder,plan,issue,edit,estimate,session,proof,propose:()=>session.propose(issue,edit,estimate)};
}

test("locked brief, scoped copy and time-coded review survive restart, restore and tamper detection",async t=>{
  const {folder,dir,plan,session,propose,proof}=await setup(t);
  const draft=await propose();
  assert.deepEqual(await propose(),draft);
  const host=reviewer();
  const decision=await session.evaluate(draft.op,host);
  assert.equal(decision.band,"exceptional");
  assert.equal((await session.inspect()).costs.msPerAcceptedSecond,240);
  const reopened=await openReview(folder,plan,await resolve());
  assert.equal((await reopened.evaluate(draft.op,host)).replay,true);
  assert.equal(host.calls,1);
  const config=join(dir,"plan.json");
  await writeFile(config,JSON.stringify(plan));
  const report=await reportTrials(["A","B"],[{id:"A",folder,plan:config,references:await resolve()}]);
  assert.equal(report.acceptedWithoutIntervention,1);
  assert.equal(report.qualification.fully_integrated,false);
  assert.equal(report.qualification.outstanding.length,7);
  assert.equal(report.autonomous,1);assert.equal(report.rows[1].status,"missing");
  const previous=await reopened.restore("retake requested");
  assert.equal(previous.retained,proof.id);
  assert.equal((await reopened.evaluate(draft.op,host)).accepted,false);
  assert.equal(host.calls,1);
  await assert.rejects(openReview(folder,{...plan,target:85},await resolve()),/Changed brief/);
  await writeFile(join(plan.base.frames,"000001.png"),"tampered");
  await assert.rejects(reopened.inspect(),/Stale artifact/);
});
test("matched controls, CLI and corrupt evidence",async t=>{
  const {plan,proof}=await setup(t);
  const {base}=plan;
  assert((await compareTakes(base,plan.negative.take)).matched);
  const cli=JSON.parse(execFileSync(process.execPath,["tools/organic/review.mjs","inspect",base.film,base.world,base.frames,base.video]));
  assert.equal(cli.id,proof.id);
  await writeFile(join(base.frames,"000001-0.log"),"missing");
  await assert.rejects(inspectTake(base),/Stale artifact/);
});
test("reference CLI loads only authorized local roles and keeps images out of the manifest",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"organic-context-"));
  t.after(()=>rm(dir,{force:true,recursive:true}));
  const file=join(dir,"media"),spec=join(dir,"context.json");
  const {bytes,...scale}=reference("scale");
  await writeFile(file,bytes);
  const blocked={...scale,role:"motion",rights:{...scale.rights,review:false},file:join(dir,"absent")};
  await writeFile(spec,JSON.stringify({scope,brief,supplied:[{...scale,file},blocked]}));
  const result=JSON.parse(execFileSync(process.execPath,["tools/organic/review.mjs","references",spec]));
  assert.equal(result.ready,false);
  assert.deepEqual(result.records.map(i=>i.role),["scale"]);
  assert(!JSON.stringify(result).includes("fixture scale"));
});
test("unknown authority, stale findings, changed rights and protected surfaces abstain",async t=>{
  const {session,issue,edit,estimate,propose}=await setup(t,{},resolve([]));
  await assert.rejects(session.propose({...issue,take:"wrong"},edit,estimate),/Stale/);
  await assert.rejects(session.propose(issue,edit,{...estimate,tokens:100}),/Unapproved/);
  const draft=await propose(),host=reviewer();
  assert.equal((await session.evaluate(draft.op,host)).decision,"blocked");
  assert.equal(host.calls,0);
  const frozen=await setup(t,{protected:["plate"]});
  await assert.rejects(frozen.propose(),/protected/);
});
test("reviewer calibration, score, continuity and sample policy regressions cannot promote",async t=>{
  for(const flaw of [{seed:false},{regress:true},{score:79},{changes:{samples:11}}]){
    const {session,propose,proof}=await setup(t);
    const result=await session.evaluate((await propose()).op,reviewer(flaw));
    assert.equal(result.accepted,false);
    assert.equal((await session.inspect()).retained,proof.id);
  }
});
test("technical checks cannot be borrowed from a previous take, and concurrent replay is blocked",async t=>{
  const {session,propose,proof}=await setup(t);
  const {op}=await propose();
  const host=reviewer();
  host.verify=()=>({receipt:sha("old"),take:proof.id,checks:{contacts:true}});
  const primary=assert.rejects(session.evaluate(op,host),/technical/);
  await assert.rejects(session.evaluate(op,host),/in progress/);
  await primary;
  assert.equal(host.calls,1);
  assert.equal((await session.inspect()).retained,proof.id);
});
test("exhaustion stops the review before any further provider activity",async t=>{
  const {session,propose}=await setup(t);
  const {op}=await propose();
  const host=reviewer(), render=host.render;
  host.render=async d=>({...await render(d),usage:{...usage("render"),tokens:11}});
  host.screen=()=>assert.fail("must stop");
  await assert.rejects(session.evaluate(op,host),/Authority exhausted/);
  assert.equal(host.calls,1);
});
test("an interrupted operation is never resubmitted",async t=>{
  const {session,folder,plan,propose}=await setup(t);
  const {op}=await propose();
  const host=reviewer();
  host.screen=()=>{throw Error("lost response");};
  await assert.rejects(session.evaluate(op,host),/lost response/);
  const reopened=await openReview(folder,plan,await resolve());
  assert.equal((await reopened.evaluate(op,host)).decision,"blocked");
  assert.equal(host.calls,1);
  await reopened.reconcile(op,usage("provider reconciled"),"provider confirmed original debit");
  await assert.rejects(reopened.evaluate(op,host),/Already attempted/);
});
