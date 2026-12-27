import test from "node:test";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile,copyFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {exportGLB} from "../dist/index.js";
import {patch} from "../examples/realism/patch.mjs";
import {openReview,inspectTake} from "../tools/organic/review.mjs";
import {sha,sourceOf} from "../tools/organic/evidence.mjs";
import {direct} from "../tools/organic/direct.mjs";
import {brief,scope,resolve,usage,encode,reviewer} from "./review-fixture.mjs";

test("two measured instances, one bounded correction, blind receipt, reopen and restore",async t=>{
  const root=await mkdtemp(join(tmpdir(),"placement-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const {scene}=await patch({});
  scene.meshes[0].positions=scene.meshes[0].positions.map(x=>x*.2);
  const data=exportGLB({...scene,clips:[]}).bytes,file=join(root,"test.glb");
  await writeFile(file,data);
  const rights={scope,inspect:true,derive:true,receipt:"test",expires:"2090-01-01"};
  const config={scope,brief,builder:"patch",authoring:true,byteLimit:data.length,entries:[{
    id:"model",kind:"model",file,sha256:sha(data),publisher:"Artist",title:"Measured test card",
    attribution:"test",source:"catalog-1",terms:"internal",rights,measurement:{axis:1,metres:.06,tolerance:.00001}}],
    placements:[-.14,.14].map((x,i)=>({id:"card"+i,assetId:"model",translation:[x,0,.06]}))};
  const {identity}=await direct(root,config,{action:"discover"});
  const request={identity,id:"prod",revision:0};
  await direct(root,config,{...request,action:"author",edit:"first",params:{}});
  const {output}=await direct(root,config,{...request,action:"bake",revision:1});
  const film=join(output,"source.film.json"),world=join(output,"source.world.json");
  const base=await encode({film,world},1);
  const other=join(root,"negative.json");
  await copyFile(film,other);
  const negative=await encode({film:other,world},2);
  const proof=await inspectTake(base);
  const plan={trial:"P0",base,negative:{take:negative,criterion:"surfaces",first:0,last:1},style:"photographic",
    action:"bend",author:"artist",brief,scope,checks:["contacts"],unresolved:[],protected:["card1"],frames:[0,1],
    rubric:Object.fromEntries((await import("../tools/organic/blind.mjs")).criteria.map(k=>[k,k])),
    budget:{tokens:20,elapsedMs:500},target:80,initialUsage:usage("initial")};
  const policy={config,params:{},limits:{card0:[[-2,2],[0,0],[.06,.06]],card1:[[-2,2],[0,0],[0,0]]}};
  const open=async()=>openReview(join(root,"journal"),plan,await resolve(),policy);
  const session=await open();
  const issue={take:proof.id,target:"card0",criterion:"surfaces",severity:"required",first:0,last:1,
    evidence:proof.images[0],observation:"bad contact",cause:"offset",expected:"aligned"};
  const edit={version:1,kind:"placement.translation",targetId:"card0",space:"parent",units:"m",expected:[-.14,0,.06],value:[-.06,0,.06]};
  const propose=(over={},defect={})=>session.propose({...issue,...defect},{...edit,...over},{tokens:4,elapsedMs:40});
  // Moving outside the supporting board changes auto-framing. Preserve the control.
  const reframed=await propose({value:[-.8,0,.06]});
  const rejected=reviewer(), render=rejected.render;
  rejected.render=async d=>({...await render(d),usage:usage("reframed")});
  const refusal=await session.evaluate(reframed.op,rejected);
  assert.equal(refusal.accepted,false);
  assert.match(refusal.blockers.join(),/Unmatched/);
  const draft=await propose();
  assert.deepEqual(await propose(),draft);
  for(const invalid of [{value:[1,2,3]},{value:edit.expected},{space:"world"},{extra:true},{expected:[1,0,0]}])
    await assert.rejects(propose(invalid));
  await assert.rejects(propose({targetId:"card1",expected:[.14,0,.06]},{target:"card1"}));
  await assert.rejects(propose({},{take:"other"}));
  const src=await sourceOf(base),candidate=await sourceOf(draft);
  const a=src.scene.nodes.find(n=>n.id==="instance.card0");
  assert.deepEqual(a.transform.translation,edit.expected);
  a.transform.translation=edit.value;
  assert.deepEqual(src.scene,candidate.scene);
  assert.deepEqual(src.world,candidate.world);
  assert.equal(src.scene.meshes.length,2);
  assert.deepEqual(config.placements[0].translation,edit.expected);
  assert.equal((await session.inspect()).retained,proof.id);
  const otherSurface=await session.propose({...issue,target:"wet"},{field:"roughness",value:.55},
    {tokens:3,elapsedMs:50});
  const merge=(a,b)=>session.propose(issue,{kind:"combine",version:1,operations:[a,b]},
    {tokens:3,elapsedMs:50});
  await assert.rejects(merge(draft.op,reframed.op),/Conflicting placement/);
  await assert.rejects(merge(draft.op,"unknown"),/common parent/);
  const combined=await merge(draft.op,otherSurface.op);
  const merged=await sourceOf(combined);
  candidate.scene.materials.find(m=>m.id==="wet").roughness=.55;
  assert.deepEqual(candidate.scene,merged.scene);
  assert.equal((await session.inspect()).retained,proof.id);
  const judge=reviewer();
  const result=await session.evaluate(draft.op,judge);
  assert.equal(result.accepted,true,JSON.stringify(result.blockers));
  await assert.rejects(session.evaluate(combined.op,judge),/Stale parent/);
  const cold=JSON.parse(execFileSync(process.execPath,["--input-type=module","-e",`
    import {resolve,reviewer} from "./test/review-fixture.mjs";
    import {openReview} from "./tools/organic/review.mjs";
    const [path,plan,policy,op]=JSON.parse(process.argv[1]);
    const session=await openReview(path,plan,await resolve(),policy);
    const judge=reviewer();
    const r=await session.evaluate(op,judge);
    console.log(JSON.stringify([r.accepted,r.replay,judge.calls]));
  `,JSON.stringify([join(root,"journal"),plan,policy,draft.op])],{encoding:"utf8"}));
  assert.deepEqual(cold,[true,true,0]);
  const reopened=await open();
  assert.equal((await reopened.evaluate(draft.op,judge)).replay,true);
  assert.equal(judge.calls,1);
  await reopened.restore("control");
  assert.equal((await (await open()).inspect()).retained,proof.id);
  rights.derive=false;
  await assert.rejects(open());
});


test("only the authorized key may differ under a fixed clock and exact cut",async t=>{
  const {motionComparison}=await import("../tools/organic/correction.mjs");
  const {createProduction}=await import("../dist/index.js");
  const {matched}=await import("../tools/organic/evidence.mjs");
  const {criteria}=await import("../tools/organic/blind.mjs");
  const root=await mkdtemp(join(tmpdir(),"motion-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const {scene}=await patch({});
  scene.clips[0].tracks.push({channel:"translation",nodeId:"sample",interpolation:"linear",
    keys:[{timeMs:0,value:[0,0,0]},{timeMs:500,value:[.05,0,0]}]});
  const prod=await createProduction(scene);
  const film=prod.save(prod.start("bend",6));
  async function take(tag){
    const path=join(root,tag+".json"),world=path+".world";
    await writeFile(path,film);
    await writeFile(world,JSON.stringify({filmSha256:sha(film),world:{}}));
    return encode({film:path,world},tag);
  }
  const base=await take(1),negative=await take(2),proof=await inspectTake(base);
  const plan={trial:"P5",base,negative:{take:negative,criterion:"surfaces",first:0,last:1},style:"photographic",
    action:"bend",author:"artist",brief,scope,checks:["contacts"],unresolved:[],protected:[],frames:[0,1],
    motion:[{node:"sample",clip:"bend",timeMs:500,min:[0,0,0],max:[.08,0,0]}],
    rubric:Object.fromEntries(criteria.map(k=>[k,k])),budget:{tokens:12,elapsedMs:100},target:80,initialUsage:usage("initial")};
  const session=await openReview(join(root,"review"),plan,await resolve());
  const defect={take:proof.id,target:"sample",criterion:"surfaces",severity:"required",first:0,last:4,
    evidence:proof.images[0],observation:"slip",cause:"travel",expected:"stable"};
  const edit={version:1,kind:"motion.translation",targetId:"sample",space:"parent",units:"m",
    clip:"bend",timeMs:500,expected:[.05,0,0],value:[.02,0,0]};
  const propose=e=>session.propose(defect,{...edit,...e},{tokens:4,elapsedMs:40});
  await assert.rejects(propose({timeMs:400}));
  await assert.rejects(propose({value:[.1,0,0]}));
  const draft=await propose({});
  const candidate=await sourceOf(draft);
  scene.clips[0].tracks[0].keys[1].value=edit.value;
  assert.deepEqual(candidate.scene,scene);
  const judge=reviewer();
  const result=await session.evaluate(draft.op,judge);
  assert.equal(result.accepted,true,JSON.stringify(result.blockers));
  const changed={...proof,controls:{...proof.controls,timeline:draft.change.after}};
  assert.equal(matched(proof,changed).matched,false);
  changed.controls.policy="different";
  assert.equal(motionComparison(matched(proof,changed),proof,changed,draft.change).matched,false);
});
