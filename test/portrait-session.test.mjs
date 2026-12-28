import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {portraitSession,comparePortrait,capabilityReport} from "../tools/portrait-studio/session.mjs";
import {sha} from "../tools/organic/evidence.mjs";

test("bounded portrait edits survive cold reopen and duplicate submission without a new revision",async t=>{
  const root=await mkdtemp(join(tmpdir(),"portrait-scope-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const master=Buffer.from("{}"),probe=Buffer.alloc(512);
  const config={authoring:true,builder:"registeredPortrait",scope:"test",brief:"Original adult head",
    registered:{controls:["aging","oil"],master:sha(master),probe:sha(probe)}};
  const start=()=>portraitSession(root,config,{master,probe,id:"model"});
  const host=start(),{identity}=await host.discover();
  const decision={action:"edit",reason:"Profile contour",limitations:"Estimated age",changes:[{name:"aging",value:.2}]};
  const first=await host.apply(identity,0,decision);
  assert.equal(first.revision,1);
  assert.deepEqual(await start().apply(identity,0,decision),first);
  const saved=await start().inspect(identity,1);
  assert.equal(saved.params.aging,.2);
  assert.equal(saved.status,"unreviewed");
  await assert.rejects(host.apply(identity,1,decision),/No changed/);
  await assert.rejects(host.apply(identity,1,{...decision,changes:[{name:"seed",value:32}]}),/Unapproved/);
  await assert.rejects(host.apply(identity,1,{...decision,changes:decision.changes.concat(decision.changes)}),/duplicate/);
  master[0]=5;
  await assert.rejects(host.inspect(identity,1),/Changed/);
});
test("the original stays on a tie or regression and a repeated receipt cannot win",()=>{
 const views=["front","side"],frames={a:{front:"a1",side:"a2"},b:{front:"b1",side:"b2"}};
 const verified=views.flatMap(view=>["a","b"].map(left=>{
   const right=left==="a"?"b":"a";
   return {view,left,right,leftFrame:frames[left][view],rightFrame:frames[right][view],
     receipt:view+left,winner:"b",photographic:false};
 }));
 const run=()=>comparePortrait({before:"a",after:"b",frames,views,verified});
 assert.equal(run().retained,"b");assert.equal(run().photographic,false);
 verified[2].winner=verified[3].winner="a";
 assert.equal(run().retained,"a");
 verified.forEach(x=>x.winner="tie");
 assert.equal(run().retained,"a");
 verified[0].receipt=verified[1].receipt;
 assert.throws(run,/duplicate/);
 assert.equal(capabilityReport({},[],()=>null).outstanding.length,7);
});

test("registered handoff binds the proposed edit to the exact image, subject, catalog and saved state",async()=>{
 const {portraitPacket,inspectDecision}=await import("../tools/portrait-studio/exchange.mjs");
 const png=Buffer.alloc(90);
 png.write("89504e470d0a1a0a",0,"hex");
 png.writeUInt32BE(600,16);png.writeUInt32BE(600,20);png.write("IEND",82);
 const master=sha("one");
 const catalog={identity:"scope",builder:{id:"registeredPortrait",params:{oil:{type:"number",minimum:0,maximum:1}}}};
 const current={proof:{master},params:{oil:.3}};
 const session={discover:async()=>catalog,inspect:async()=>current};
 const packet=portraitPacket(master,"inspect",png,{catalog,applied:current.params,revision:2});
 const decision={action:"edit",reason:"Sheen",limitations:"One view",observation:"Glare",changes:[{name:"oil",value:.1}]};
 const saved={provider:"codex_sdk",model:"agent",receipt:"original",usage:{total_tokens:34},scope:sha("scope"),
  subject:master,context:sha(packet.context),frame:sha(png),phase:"inspect",decision};
 const read=(delta={},n=2)=>inspectDecision(session,n,packet,"original",()=>({...saved,...delta}));
 assert.deepEqual(await read(),decision);
 for(const delta of [{frame:sha("other")},{subject:sha("other")},{context:sha("")},{usage:{}},
  {decision:{...decision,changes:[{name:"width",value:.1}]}},{decision:{...decision,changes:[{name:"oil",value:1.1}]}}])
  await assert.rejects(read(delta));
 await assert.rejects(read({},1),/Stale/);
 current.params.oil=.4;
 await assert.rejects(read(),/Stale/);
 assert.throws(()=>portraitPacket(master,"compare",png,{catalog}),/blind/);
});

test("Studio applies only the original resolved edit for the expected sheet",async()=>{
 const {portraitPacket,applyStudioDecision}=await import("../tools/portrait-studio/exchange.mjs");
 const png=Buffer.alloc(90);
 png.write("89504e470d0a1a0a",0,"hex");
 png.writeUInt32BE(600,16);png.writeUInt32BE(600,20);png.write("IEND",82);
 const subject=sha("model");
 const catalog={identity:"current",builder:{id:"registeredPortrait",params:{oil:{type:"number",minimum:0,maximum:1}}}};
 const packet=portraitPacket(subject,"author",png,{revision:0,catalog});
 const expected={identity:"current",revision:0,subject,sheet:sha(png),context:sha(packet.context)};
 const decision={action:"edit",changes:[{name:"oil",value:.35}],reason:"Gloss",observation:"Sheen",limitations:"Test"};
 const saved={provider:"codex_sdk",model:"agent",receipt:"id",usage:{total_tokens:10},scope:sha("scope"),
  subject,context:expected.context,frame:expected.sheet,phase:"author",decision};
 let writes=0;
 const session={discover:async()=>catalog,inspect:async()=>({proof:{master:subject}}),
  apply:(id,n,d)=>{assert.equal(id,"current");assert.equal(n,0);assert.deepEqual(d,decision);writes++;return "applied"}};
 const run=(change={},res=saved)=>applyStudioDecision(session,{...expected,...change},packet,"id",()=>res);
 for(const field of ["subject","context","sheet"])await assert.rejects(run({[field]:sha("other")}));
 await assert.rejects(run({revision:1}));
 await assert.rejects(run({},{...saved,decision:{...decision,action:"retain",changes:[]}}));
 assert.equal(writes,0);
 assert.equal(await run(),"applied");assert.equal(writes,1);
});
