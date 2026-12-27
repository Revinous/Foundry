import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {direct} from "../tools/organic/direct.mjs";
import {sha} from "../tools/organic/evidence.mjs";

const studio={authoring:true,builder:"humanoid",scope:"two-adults",brief:"Two clothed adult portraits"};
const child=fileURLToPath(new URL("../tools/organic/host.mjs",import.meta.url));
function reopen(root,config,request){
  return JSON.parse(execFileSync(process.execPath,[child],{
    input:JSON.stringify({root,config,request}),encoding:"utf8",windowsHide:true,timeout:90000,
  }));
}

test("two portraits have independent targets across a mouth edit, replay and cold bake",async t=>{
  const root=await mkdtemp(join(tmpdir(),"foundry-two-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const run=(request,config=studio)=>direct(root,config,request);
  const catalog=await run({action:"discover"});
  const {identity}=catalog;
  const create=(id,variant)=>run({action:"author",identity,id,edit:"new"+id,revision:0,
    params:{variant,detail:"preview",smile:1.7,angle:12}});
  const a=await create("A","amber"),b=await create("B","cedar");
  const wrong={action:"author",identity,id:"B",edit:"wrong",revision:1,
    target:"A",params:{vermilion:.7}};
  await assert.rejects(run(wrong),/Unknown/);
  assert.notEqual(a.portrait.master,b.portrait.master);
  assert.deepEqual(catalog.regions.mouth.controls,["fullness","vermilion","bowHeight","lowerCushion"]);
  const read={action:"inspect",identity,id:"A",revision:1};
  const edit={...read,action:"region",edit:"one",target:a.portrait.target,
    region:"mouth",control:"vermilion",expected:0,value:.7,unit:"strength"};
  for(const extra of [{id:"B"},{expected:.4},{unit:"m"},{params:{angle:0}},
    {region:"skin"},{target:"0".repeat(64)},{control:"gazeYaw"},{value:1.3}])
    await assert.rejects(run({...edit,...extra}));
  await assert.rejects(run({...read,id:"B",revision:2}),/Unknown/);
  const scoped={...studio,portraitGrant:{id:"A",master:a.portrait.master,controls:["vermilion"]}};
  const scope=await run({action:"discover"},scoped);
  assert.deepEqual(scope.regions.mouth.controls,["vermilion"]);
  assert.deepEqual((await run({action:"discover",query:"mouth"},scoped)).identity,scope.identity);
  assert.deepEqual((await run({action:"discover",query:"lip"},scoped)).identity,scope.identity);
  await assert.rejects(run({action:"discover",query:"complexion"},scoped),/Unavailable/);
  assert(!scope.regions.skin);
  const change={...edit,identity:scope.identity};
  await assert.rejects(run({...read,id:"B",identity:scope.identity},scoped),/not granted/);
  await assert.rejects(run({...change,action:"author",params:{vermilion:1}},scoped));
  const broad={...read,identity:scope.identity,action:"author",params:{vermilion:1},edit:"bypass"};
  await assert.rejects(run(broad,scoped),/not granted/);
  await assert.rejects(run({...wrong,identity:scope.identity,target:undefined},scoped));
  await assert.rejects(run({...change,control:"fullness",expected:.92,unit:"ratio",value:1.1},scoped));
  await assert.rejects(run({...change,id:"B",target:b.portrait.target},scoped));
  const updated=await run(change,scoped);
  const persisted=sha(await readFile(join(root,"workshop.db")));
  assert.equal(updated.revision,2);
  await assert.rejects(run({...read,current:true}),/Stale organic revision/);
  assert.equal((await run({...read,current:true,revision:2})).portrait.target,updated.portrait.target);
  assert.equal(updated.status,"unreviewed");
  assert.deepEqual(reopen(root,scoped,change),updated);
  assert.equal(sha(await readFile(join(root,"workshop.db"))),persisted);
  assert.equal(updated.portrait.master,a.portrait.master);
  assert.notEqual(updated.portrait.target,a.portrait.target);
  assert.notEqual(updated.portrait.mouth,a.portrait.mouth);
  for(const field of ["landmarks","eyes","topology","clock","protected","skin"])
    assert.deepEqual(updated.portrait[field],a.portrait[field],field);
  await assert.rejects(run({...edit,revision:2,edit:"late",expected:.7,value:.2}),/Stale/);
  await assert.rejects(run({...edit,edit:"lost"}),/Stale/);
  await assert.rejects(run({...change,value:.2},scoped),/different intent/);
  const readonly={...studio,authoring:false};
  assert(!reopen(root,readonly,{action:"discover"}).regions);
  await assert.rejects(run(edit,readonly),/permission|granted/i);
  const bake={...read,action:"bake"};
  for(const [id,receipt] of [["A",updated],["A",a],["B",b]]){
    const saved=reopen(root,readonly,{...bake,id,revision:receipt.revision});
    assert.deepEqual(saved.receipt.portrait,receipt.portrait);
    assert.deepEqual(saved.receipt.proof,receipt.proof);
    assert.equal(sha(await readFile(join(saved.output,"source.film.json"))),receipt.proof.filmSha256);
    assert.equal(sha(await readFile(join(saved.output,"source.world.json"))),receipt.proof.worldSha256);
  }
  const skin=await run({...edit,revision:2,target:updated.portrait.target,region:"skin",
    control:"complexion",edit:"tone",value:.5});
  assert.notEqual(skin.portrait.skin,a.portrait.skin);
  assert.equal(skin.portrait.mouth,updated.portrait.mouth);
  assert.equal(skin.portrait.protected,a.portrait.protected);
  assert.equal(reopen(root,readonly,{...read,revision:3}).params.vermilion,.7);
  const detail=await run({...read,revision:3,action:"author",edit:"detail",params:{detail:"portrait"}});
  assert.equal(detail.portrait.master,a.portrait.master);
  const points=p=>Object.entries(p.portrait.correspondence.anchors).map(([id,{vertex,...rest}])=>[id,rest]);
  assert.deepEqual(points(detail),points(skin));
  assert.notEqual(detail.portrait.correspondence.anchors.leftBow.vertex,skin.portrait.correspondence.anchors.leftBow.vertex);
  assert.notEqual(detail.portrait.topology,skin.portrait.topology);
  await assert.rejects(run({...edit,revision:4,edit:"old-map",expected:.7,value:.1,
    target:skin.portrait.target}),/Stale/);
  assert.equal(reopen(root,readonly,{...read,revision:4}).portrait.target,detail.portrait.target);
});
