import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { createProduction, openProduction, exportGLB, validateScene } from "../dist/index.js";
import { Session, hash } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";
import { serveBatches } from "../tools/workshop/runtime.mjs";
import { exportDraft } from "../tools/workshop/export.mjs";
import { createRenderer } from "../tools/workshop/render.mjs";

const recipe = {
  version: 1,
  materials: { bronze: ["#CA8153", .7, .26], ink: ["#203854", .1, .7] },
  parts: [
    ["body","ink",["box",[0,28,0],[30,56,20],2]],
    ["wing","bronze",["box",[25,45,0],[30,10,16],2],"wave"],
  ],
  joints: [["wave",[0,45,0],[0,0,1],2,65]],
};
const brief = "Frame the moving vane. Keep its bronze finish.";
const start = { base:1, request:"first-cut", edit:{op:"create",brief} };
const enabled = ["film","preview"];
const grant = {videoPixels: 640 * 360 * 48};

async function setup(t, renderer = {}) {
  const root = await mkdtemp(join(tmpdir(),"foundry-film-"));
  const handles = [];
  t.after(async () => {
    for (const handle of handles) handle.close();
    await rm(root,{recursive:true, force:true});
  });
  const db = join(root,"project.db");
  const session = new Session(db,{allowModeling:true});
  handles.push(session);
  const api = workshop(session,renderer,enabled,grant);
  const original = await api.call("create",{base:0,request:"model",recipe});
  return {root,db,session,api,original,handles};
}

test("film and video are separate host grants; read-only discovery cannot authorize edits", async t => {
  const renderer = {movie(){},dailies(){}};
  const {db,session,api,handles} = await setup(t, renderer);
  for (const name of ["direct","storyboard","dailies","render_film"])
    await assert.rejects(workshop(session,renderer).call(name), /unavailable/);
  assert.equal(api.tools.find(x=>x.name==="render_film").annotations.readOnlyHint,false);
  const inspector = new Session(db);
  handles.push(inspector);
  const read = workshop(inspector,renderer,enabled,grant);
  assert.ok((await read.call("discover")).some(row=>row.name==="film"));
  assert.ok((await read.call("discover",{query:"film"})).commands.split);
  await assert.rejects(read.call("direct",start),/unavailable/);
  await assert.rejects(read.call("render_film"),/unavailable/);
  await assert.rejects(workshop(session,renderer,enabled).call("render_film"),/unavailable/);
  await api.call("direct",start);
  assert.equal((await read.call("storyboard")).brief,brief);
  await assert.rejects(api.call("render_film",{base:2,width:1280,request:"big"}), /pixels/);
  await assert.rejects(api.call("render_film",{base:2,width:640,request:"path",path:"x"}), /Unknown argument/);
  await assert.rejects(api.call("direct",{...start,request:"x",base:2,edit:{op:"remove",shot:"shot-1"}}),/empty sequence/);
  assert.equal(session.head(),2);
});

test("plan, split, revise and restore preserve the exact model, brief and other shot", async t => {
  const {api,session,original,root,db,handles} = await setup(t);
  await api.call("direct",start);
  const a = await session.read();
  const studio = await createProduction(a.scene);
  const initial = studio.compile(a.film.cut);
  const split = {op:"split",shot:"shot-1",newId:"insert",frame:13};
  const before = await api.call("storyboard",{propose:split});
  assert.equal(session.head(),2);
  const receipt = await api.call("direct",{base:2,request:"cut",edit:split});
  assert.deepEqual(receipt.report,before.proposed);
  const b = await session.read();
  const after = studio.compile(b.film.cut);
  for (let n = 0; n < initial.frames; n++) {
    assert.deepEqual(after.sample(n).camera,initial.sample(n).camera);
    assert.ok(Math.abs(after.sample(n).pose.timeMs-initial.sample(n).pose.timeMs)<1e-9);
  }
  const cmd = {base:3,request:"tighter",edit:{op:"key",shot:"insert",frame:3,camera:{lens:64}}};
  const change = await api.call("direct",cmd);
  assert.deepEqual(change.report.changed.map(d=>d.id),["insert"]);
  const c = await session.read();
  assert.deepEqual(c.film.cut.shots[0],b.film.cut.shots[0]);
  assert.equal(c.film.brief,brief);
  assert.equal(change.scene,original.scene);
  assert.deepEqual(exportGLB(a.scene).bytes,exportGLB(c.scene).bytes);
  assert.notEqual(receipt.production,change.production);
  const path = join(root,"saved.film.json");
  await exportDraft(session,4,path);
  assert.deepEqual((await openProduction(await readFile(path,"utf8"))).cut,c.film.cut);
  await assert.rejects(exportDraft(session,4,path), /EEXIST/);
  const other = new Session(db,{allowModeling:true});
  handles.push(other);
  const reopened = workshop(other,{},enabled);
  assert.equal((await reopened.call("direct",cmd)).replayed,true);
  await assert.rejects(reopened.call("direct",{...cmd,request:"stale"}),/Stale/);
  await assert.rejects(reopened.call("direct",{...cmd,edit:split}),/already used/);
  assert.equal(other.head(),4);
  const res = await reopened.call("edit",{base:4,request:"change",id:"wing",finish:["#112233",.1,.5]});
  assert.equal(res.detachedFilmRevision,4);
  assert.equal((await reopened.call("storyboard")).cut,undefined);
  assert.equal((await reopened.call("restore",{base:5,request:"undo",revision:4})).production,change.production);
  assert.deepEqual((await other.read()).film,c.film);
});

test("directional edits reject malformed input without disturbing neighboring shots", async t => {
  const {api,session} = await setup(t);
  const edit = e=>api.call("direct",{base:session.head(),request:"d"+session.head(),edit:e});
  await edit(start.edit);
  const original = (await session.read()).film.cut.shots[0];
  const second = {...original,id:"detail"};
  await edit({op:"append",value:second});
  await edit({op:"move",shot:"detail",index:0});
  await edit({op:"revise",shot:"detail",value:{inMs:1000,outMs:0}});
  for (const bad of [
    {op:"revise",shot:"detail",value:{id:"different"}},
    {op:"key",shot:"detail",frame:0,camera:{lens:0}},
    {op:"removeKey",shot:"detail",frame:0},
    {op:"revise",shot:"detail",value:{script:"bad"}},
    {op:"move",shot:"missing",index:0},
    {op:"split",shot:"detail",frame:3,newId:"shot-1"},
  ]) await assert.rejects(edit(bad));
  assert.equal(session.head(),5);
  const board = await api.call("storyboard",{frames:[0,12,48],part:"wing"});
  assert.notEqual(board.samples[0].subject,board.samples[1].subject);
  assert.notDeepEqual(board.samples[0].matrix,board.samples[1].matrix);
  assert.equal(board.samples[1].timeMs,750);
  assert.deepEqual(board.cut.shots[1],original);
  await edit({op:"remove",shot:"detail"});
  assert.deepEqual((await session.read()).film.cut.shots,[original]);
});

test("private batch opt-in rehydrates the film and rolls back failed follow-up edits", async () => {
  const run = async (snapshots,calls,film=true) => {
    const answers = [];
    await serveBatches([Buffer.from(JSON.stringify({snapshots,calls,render:{}}))],
      async r=>answers.push(r),{persistent:true,film});
    return answers[0];
  };
  const begin = {tool:"direct",arguments:{edit:start.edit}};
  assert.ok((await run([recipe],[begin],false)).rejected);
  const first = await run([recipe],[begin]);
  const snapshots = [recipe,...first.added];
  const read = {tool:"storyboard",arguments:{}};
  assert.equal((await run(snapshots,[read])).results[0].result.brief,brief);
  const bad = await run(snapshots,[{tool:"direct",arguments:{edit:{op:"remove",shot:"shot-1"}}}]);
  assert.equal(bad.issue.kind,"motion");
  assert.equal(bad.added,undefined);
  snapshots[1].film.brief = "tampered";
  assert.ok((await run(snapshots,[read])).rejected);
});

test("rotation bakes tolerate engine rounding only within the same float32 component", async t => {
  const {session} = await setup(t);
  const { scene } = await session.read();
  const key = scene.clips[0].tracks[0].keys.find(k=>Math.abs(k.value[2])>.1);
  key.value[2] += Number.EPSILON;
  const roundTrip = key.value[2];
  validateScene(scene);
  assert.equal(key.value[2],roundTrip);
  key.value[2] += 1e-11;
  assert.throws(()=>validateScene(scene),/stale baked/);
});

test("movie grants, unresolved reservations and retry cannot turn an old cut into a new delivery", async t => {
  const { session, db, handles } = await setup(t);
  const args = {base:2,request:"movie",width:640};
  let count = 0;
  let resume;
  const wait = new Promise(resolve=>{resume=resolve;});
  let admitted;
  const ready = new Promise(resolve=>{admitted=resolve;});
  const renderer = {async movie(draft,width) {
    count++;
    const bytes = Buffer.from("0000ftypfixture");
    admitted();
    await wait;
    return {bytes,receipt:{ scene:draft.digest,production:hash(JSON.stringify(draft.film)),
      frames:48,fps:24,width,height:360,sha256:hash(bytes) }};
  }};
  const api = workshop(session,renderer,enabled,grant);
  await api.call("direct",start);
  await assert.rejects(workshop(session,{movie:async()=>({bytes:Buffer.alloc(2)})},enabled,grant)
    .call("render_film",args),/receipt mismatch/);
  const running = api.call("render_film",args);
  await ready;
  const second = new Session(db,{allowModeling:true});
  handles.push(second);
  const other = workshop(second,renderer,enabled,grant);
  await assert.rejects(other.call("render_film",args), /Unconfirmed/);
  resume();
  const saved = await running;
  assert.equal(saved.revision,2);
  await other.call("direct",{base:2,request:"later",edit:{op:"key",shot:"shot-1",frame:0,camera:{pitch:9}}});
  assert.equal((await other.call("render_film",args)).replayed,true);
  await assert.rejects(other.call("render_film",{...args,base:3}),/Conflicting/);
  await assert.rejects(other.call("render_film",{...args,request:"again"}),/Conflicting/);
  const writer = new DatabaseSync(db);
  writer.exec("UPDATE movies SET data=x'00'");
  writer.close();
  await assert.rejects(other.call("render_film",args), /Corrupt/);
  assert.equal(count,1);
});

test("browser samples the exact journaled poses and exports one recoverable movie",
  {skip: !process.env.FOUNDRY_PREVIEW_PYTHON}, async t => {
    const renderer = await createRenderer({python:process.env.FOUNDRY_PREVIEW_PYTHON});
    t.after(()=>renderer.close());
    const {api,root,session} = await setup(t,renderer);
    const saved = await api.call("direct",start);
    const before = await api.call("dailies",{frames:[0,6]});
    assert.equal(before.receipt.production,saved.production);
    assert.notEqual(before.receipt.samples[0].subject,before.receipt.samples[1].subject);
    assert.equal(before.receipt.image,hash(before.png));
    await api.call("direct",{base:2,request:"lens",edit:{op:"key",shot:"shot-1",frame:0,camera:{lens:64}}});
    const after = await api.call("dailies",{frames:[0,6]});
    assert.notEqual(before.receipt.image,after.receipt.image);
    assert.equal(before.receipt.samples[0].subject,after.receipt.samples[0].subject);
    const job = {base:3,width:640,request:"export"};
    const result = await api.call("render_film",job);
    assert.equal(result.production,after.receipt.production);
    assert.equal((await api.call("render_film",job)).replayed,true);
    const out = join(root,"film.mp4");
    await exportDraft(session,3,out,640);
    assert.equal(hash(await readFile(out)),result.sha256);
  });

test("direct stages two moving copies, retains the recipe across reopen and exports source plus baked cut", async t => {
  const {api, original, db, handles, root} = await setup(t);
  const board = await api.call("storyboard");
  assert.equal(board.sourceScene,original.scene);
  assert.ok(board.sourceBoundsM.min[0] < 0 && board.sourceBoundsM.max[0] > 0);
  assert.ok(board.sourceMaterials.includes("bronze"));
  const instances = [
    {id:"left",transform:{translation:[-.1,0,0]}},
    {id:"right",transform:{translation:[.1,0,0]},overrides:[{id:"bronze",baseColor:[.5,.1,.15]}]},
  ];
  const edit = {op:"create",brief,instances};
  const plan = await api.call("storyboard",{propose:edit});
  const receipt = await api.call("direct",{base:1,request:"actors",edit});
  assert.deepEqual(receipt.report,plan.proposed);
  assert.equal(receipt.scene,original.scene);
  const other = new Session(db,{allowModeling:true});
  handles.push(other);
  const reopened = workshop(other,{},enabled);
  const saved = await reopened.call("storyboard",{frames:[0,6]});
  assert.equal(saved.scene,receipt.report.stage.scene);
  assert.notEqual(saved.scene,original.scene);
  assert.deepEqual(saved.instances,instances);
  assert.equal(saved.cut.shots[0].clip,"assembly");
  assert.notEqual(saved.samples[0].subject,saved.samples[1].subject);
  const changed = structuredClone(instances);
  changed[1].transform.translation[0] = .16;
  const update = {base:2,request:"spread",edit:{op:"stage",instances:changed}};
  const revision = await reopened.call("direct",update);
  assert.notEqual(revision.report.stage.scene,saved.scene);
  assert.equal((await reopened.call("direct",update)).replayed,true);
  assert.deepEqual((await reopened.call("storyboard")).cut.shots,saved.cut.shots);
  await assert.rejects(reopened.call("direct",{base:3,request:"dup",edit:{op:"stage",instances:[instances[0],instances[0]]}}));
  assert.equal(other.head(),3);
  const stage = join(root,"editor.stage.json"), film = join(root,"cut.film.json");
  await exportDraft(other,3,stage);
  await exportDraft(other,3,film);
  const {createAssembly,sceneDigest} = await import("../dist/index.js");
  const reopenedStage = await createAssembly(await readFile(stage,"utf8"));
  const baked = await openProduction(await readFile(film,"utf8"));
  assert.equal(await sceneDigest(reopenedStage.scene()),baked.cut.revision);
  assert.equal(baked.cut.revision,revision.report.stage.scene);
  assert.deepEqual((await other.read()).source,recipe);
  const scene = baked.production.scene();
  assert.equal(scene.nodes.filter(n=>n.meshId).length,4);
  const tints = scene.nodes.filter(n=>n.meshId).map(n=>scene.materials.find(m=>m.id===n.materialId).baseColor);
  assert.equal(tints.filter(v=>v.join(",")==="0.5,0.1,0.15").length,1);
});

test("live renderer binds staged dailies and movie to the assembly",
  {skip: !process.env.FOUNDRY_PREVIEW_PYTHON}, async t => {
    const renderer = await createRenderer({python:process.env.FOUNDRY_PREVIEW_PYTHON});
    t.after(()=>renderer.close());
    const {api,root,session} = await setup(t,renderer);
    const instances = [
      {id:"first"}, {id:"second",transform:{translation:[.1,0,0]}},
    ];
    const saved = await api.call("direct",{...start,edit:{...start.edit,instances}});
    const after = await api.call("dailies",{frames:[0,6]});
    assert.equal(after.receipt.scene,saved.report.stage.scene);
    assert.notEqual(after.receipt.samples[0].subject,after.receipt.samples[1].subject);
    const result = await api.call("render_film",{base:2,width:640,request:"publish"});
    assert.equal(result.scene,after.receipt.scene);
    const out = join(root,"duet.mp4");
    await exportDraft(session,2,out,640);
    assert.equal(hash(await readFile(out)),result.sha256);
  });

test("rest actors use the four-second production clock for timed entrances", async t => {
  const {api} = await setup(t);
  const instances = [
    {id:"first",clip:""},
    {id:"second",clip:"",visibility:[{timeMs:0,visible:false},{timeMs:500,visible:true}]},
  ];
  await api.call("direct",{...start,edit:{...start.edit,instances}});
  const board = await api.call("storyboard");
  assert.equal(board.cut.shots[0].outMs,4000);
  assert.equal(board.cut.shots[0].clip,"assembly");
  instances[1].visibility[1].timeMs = 5000;
  await assert.rejects(api.call("direct",{base:2,request:"late",edit:{op:"stage",instances}}),/visibility/);
  assert.equal((await api.call("storyboard")).revision,2);
});
