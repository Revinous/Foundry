import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {exportGLB,openProduction} from "../dist/index.js";
import {patch} from "../examples/realism/patch.mjs";
import {direct} from "../tools/organic/direct.mjs";
import {library} from "../tools/organic/library.mjs";
import {sha,bytes} from "../tools/organic/evidence.mjs";

async function fixture(t) {
  const root=await mkdtemp(join(tmpdir(),"foundry-scan-"));
  t.after(()=>rm(root,{force:true,recursive:true}));
  const {scene}=await patch({});
  const file=join(root,"sample.glb");
  const data=exportGLB({...scene,clips:[]}).bytes;
  await writeFile(file,data);
  const rights={scope:"local",receipt:"studio",inspect:true,derive:true,expires:new Date(Date.now()+120000).toISOString()};
  const entry={id:"rock",kind:"model",file,sha256:sha(data),publisher:"Artist",title:"Measured test card",
    attribution:"test",source:"catalog-1",terms:"internal",rights,measurement:{axis:1,metres:.30,tolerance:.00001}};
  return {root,config:{scope:"local",authoring:true,brief:"Material study",builder:"patch",
    byteLimit:data.length,entries:[entry],placements:[-1,1].map((x,i)=>({id:"card"+i,assetId:"rock",translation:[x,0,0]}))}};
}

test("search returns metadata, two placements share a measured import in reopened film",async t=>{
  const {root,config}=await fixture(t);
  const [row]=await direct(root,config,{action:"search",kind:"model",query:"card measured"});
  assert.equal(row.id,"rock");
  assert.ok(!("file" in row));
  const {identity}=await direct(root,config,{action:"discover"});
  const {proof}=await direct(root,config,{identity,id:"prod",action:"author",edit:"first",params:{},revision:0});
  assert.equal(proof.catalog[0].attribution,"test");
  const bake=()=>direct(root,config,{identity,id:"prod",action:"bake",revision:1});
  const {output}=await bake();
  const film=await bytes(join(output,"source.film.json"),proof.filmSha256);
  await openProduction(film.toString());
  const {scene}=JSON.parse(film);
  assert.equal(scene.meshes.length,2);
  assert.equal(scene.nodes.filter(n=>n.meshId).length,3);
  config.entries[0].rights.expires=new Date(1).toISOString();
  await assert.rejects(bake,/permission/);
});

test("recheck allowed use, source, scope, size and units on each request",async t=>{
  const {config:c}=await fixture(t);
  const e=c.entries[0];
  const stage=()=>library(c).stage(c.placements);
  await assert.rejects(library({...c,scope:"another"}).stage(c.placements),/permission/);
  await assert.rejects(library({...c,byteLimit:4}).stage(c.placements),/size/);
  e.measurement.metres=30;
  await assert.rejects(stage,/scale/);
  e.measurement.metres=.30;
  e.rights.derive=false;
  await assert.rejects(stage,/permission/);
  e.rights.derive=true;
  e.kind="reference";
  e.rights.context=true;
  assert.equal((await library(c).readReference(e.id)).length,c.byteLimit);
  await assert.rejects(library(c).readReference(e.id,"disclose"),/permission/);
  e.kind="model";
  e.sha256="0".repeat(64);
  await assert.rejects(stage,/Changed/);
});



test("director placement axes are host-issued, bound to disclosure and rechecked after reopen",async t=>{
  const {root,config}=await fixture(t);
  const discover=()=>direct(root,config,{action:"discover"});
  const baseline=await discover();
  config.placementLimits={card0:[[-1,0],[0,0],[0,0]]};
  const {builder,identity,references}=await discover();
  const axes=Object.keys(builder.params).filter(f=>f.startsWith("place_"));
  assert.equal(axes.length,1);
  const x=axes[0];
  assert.equal(builder.params[x].unit,"m");
  assert.notEqual(identity,baseline.identity);
  const write=params=>direct(root,config,{action:"author",identity,id:"placement",revision:0,edit:"move",params});
  await assert.rejects(write({[x]:1}));
  await assert.rejects(write({[x.replace(/X$/,"Y")]:.5}));
  const proposal=await write({[x]:-.75});
  const {output}=await direct(root,config,{action:"bake",identity,id:"placement",revision:proposal.revision});
  const src=JSON.parse(await bytes(join(output,"source.film.json")));
  assert.deepEqual(src.scene.nodes.find(n=>n.id==="instance.card0").transform.translation,[-.75,0,0]);
  assert.deepEqual(src.scene.nodes.find(n=>n.id==="instance.card1").transform.translation,[1,0,0]);
  const auth=()=>direct(root,config,{action:"authorize",placement:references.placement,use:"disclose"});
  await assert.rejects(auth());
  config.entries[0].rights.disclose=true;
  assert.equal((await auth()).lock,references.placement);
  config.placementLimits.card0[0][1]=-.8;
  await assert.rejects(auth(),/Stale/);
  await assert.rejects(write({[x]:-.75}),/Rediscover/);
  config.protected=["card0"];
  await assert.rejects(discover());
});
