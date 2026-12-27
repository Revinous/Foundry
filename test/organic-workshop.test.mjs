import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {resolveReferences,releaseReferences} from "../tools/organic/review.mjs";
import {sourceOf} from "../tools/organic/evidence.mjs";
import {openOrganicWorkshop} from "../tools/workshop/organic.mjs";

const scope="patch-review",brief="Show a bending strip of wet material.";
const start={base:0,id:"strip",request:"first",builder:"patch",params:{distance:3}};
const change={base:1,id:"strip",request:"turn",params:{oblique:17}};
async function fixture(t){
  const root=await mkdtemp(join(tmpdir(),"organic-draft-"));
  const database=join(root,"author.db");
  const references=await resolveReferences({scope,brief});
  const handles=[];
  t.after(async()=>{
    for(const h of handles)h.close();
    releaseReferences(references);
    await rm(root,{recursive:true,force:true});
  });
  function connect(options={}){
    const host=openOrganicWorkshop({scope,brief,references,database,...options});
    handles.push(host);
    return host;
  }
  return {root,database,connect,references,host:connect({allowModeling:true})};
}

test("organic discovery, edit and saved replay are keyed to the host scope and exact source",async t=>{
  const {host,connect,root}=await fixture(t);
  const inquiry=await host.call("discover",{query:"water"});
  assert.deepEqual(inquiry.builders.map(b=>b.id),["environment","coast"]);
  assert.equal(inquiry.references.ready,false);
  assert.match(inquiry.backend,/No rendering/);
  assert.ok((await host.call("discover",{query:"skin"})).builders.some(x=>x.id==="humanoid"));
  const first=await host.call("create",start);
  const updated=await host.call("parameters",change);
  assert.equal(updated.revision,2);
  assert.equal(updated.status,"unreviewed");
  assert.notEqual(first.proof.filmSha256,updated.proof.filmSha256);
  assert.equal(first.proof.scene,updated.proof.scene);
  assert.deepEqual(updated.params,{distance:3,oblique:17});
  const again=connect({allowModeling:true});
  assert.deepEqual(await again.call("parameters",change),updated);
  assert.deepEqual(await again.call("create",start),first);
  await assert.rejects(again.call("parameters",{...change,request:"late"}),/Stale/);
  await assert.rejects(again.call("parameters",{...change,params:{oblique:9}}),/different intent/);
  await assert.rejects(again.call("parameters",{...change,base:2,request:"noop"}),/No parameter change/);
  const reader=connect();
  assert.deepEqual((await reader.call("discover")).operations,["discover","inspect"]);
  await assert.rejects(reader.call("create",start),/not granted/);
  assert.deepEqual(await reader.call("inspect",{id:"strip",revision:1}),first);
  const saved=await reader.bake("strip",2);
  const paths={film:join(root,"strip.film.json"),world:join(root,"strip.world.json")};
  for(const [id,path] of Object.entries(paths))await writeFile(path,saved[id],{flag:"wx"});
  const proof=await sourceOf(paths);
  assert.equal(proof.filmSha256,updated.proof.filmSha256);
  assert.equal(proof.cut.shots[0].keys[0].yaw,17);
  assert.equal(proof.scene.clips[0].meshSamples[0].positions.length,3);
});

test("organic operations refuse callbacks, unknown fields, stale references and corrupted records",async t=>{
  const {host,connect,references,database}=await fixture(t);
  assert.throws(()=>connect({brief:"Different brief"}),/mismatched/);
  let touched=false;
  const params={get oblique(){touched=true;return 4;}};
  for(const arg of [{...start,params},{...start,builder:"../private"},{...start,params:{source:"file"}},
    {...start,allowModeling:true},{...start,params:{distance:Infinity}},{...start,params:{material:"fur"}}])
    await assert.rejects(host.call("create",arg));
  assert.equal(touched,false);
  assert.equal((await host.call("create",start)).revision,1);
  const repair=new DatabaseSync(database);
  try{repair.exec("UPDATE candidates SET checksum='damaged'");}
  finally{repair.close();}
  await assert.rejects(host.bake("strip",1),/receipt mismatch/);
  releaseReferences(references);
  await assert.rejects(host.call("discover"),/mismatched/);
});

test("concurrent parameter edits allow only one writer to advance the saved revision",async t=>{
  const {host,connect}=await fixture(t);
  const peer=connect({allowModeling:true});
  await host.call("create",start);
  const results=await Promise.allSettled([
    host.call("parameters",change),
    peer.call("parameters",{...change,request:"another",params:{distance:2}}),
  ]);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
  assert.match(results.find(r=>r.status==="rejected").reason.message,/Stale/);
  await assert.rejects(peer.bake("strip",3),/Unknown saved/);
});

for(const builder of ["humanoid","performance"]){
  test(builder+" window lighting survives reopen without changing anatomy, pose or camera",async t=>{
    const {host,connect}=await fixture(t);
    const original=await host.call("create",{...start,builder,params:{detail:"preview"}});
    const edit={...change,params:{roomLight:.87}};
    const revision=await host.call("parameters",edit);
    assert.equal(original.proof.filmSha256,revision.proof.filmSha256);
    assert.notEqual(original.proof.worldSha256,revision.proof.worldSha256);
    assert.equal(revision.params.roomLight,.87);
    assert.deepEqual(await connect({allowModeling:true}).call("parameters",edit),revision);
  });
}

test("shore lighting and water finish survive Workshop replay without camera edits", async t=>{
  const {host,connect}=await fixture(t);
  const params={sunPower:1.4,skyTurbidity:2.3,waterRoughness:.074};
  const op={...start,builder:"environment",params};
  await assert.rejects(host.call("create",{...op,params:{...params,waterRoughness:2}}),/Invalid/);
  await host.call("create",op);
  const baked=await connect().bake("strip",1);
  const {world}=JSON.parse(baked.world);
  const {scene}=JSON.parse(baked.film);
  assert.equal(world.power,1.4);
  assert.equal(world.turbidity,2.3);
  assert.equal(scene.materials.find(m=>world.water.includes(m.id)).roughness,.074);
});
