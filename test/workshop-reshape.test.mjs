import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Session } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";
import { planDirection } from "../tools/workshop/director.mjs";

const recipe = {
  version: 1, materials: { bronze: ["#ca8153", .7, .2] },
  parts: [
    ["mast","bronze",["tube",[[0,10,0,1],[0,32,0,1]]],"wave"],
    ["lamp","bronze",["ellipsoid",[0,32,0],[2,2,2]],"wave"],
    ["body","bronze",["box",[0,5,0],[20,10,12],1]],
  ],
  joints: [["wave",[0,10,0],[0,0,1],2,45]],
};
const parts = [
  { id:"mast", shape:["tube",[[0,10,0,1],[2,18,2,1],[2,32,5,1]]] },
  { id:"lamp", shape:["ellipsoid",[2,32,5],[2,2,2],[0,15,0]] },
];
const request = { base:2, request:"fix", edit:{op:"reshape",parts} };
const open = s => workshop(s, {}, ["film"]);

async function setup(t, staged = true) {
  const root = await mkdtemp(join(tmpdir(), "foundry-reshape-"));
  const db = join(root, "film.db");
  const session = new Session(db, {allowModeling:true});
  t.after(async () => {session.close(); await rm(root,{recursive:true,force:true});});
  const api = open(session);
  await api.call("create", {base:0, request:"model", recipe});
  const instances = [
    { id:"east", clock:{speed:.7}, transform:{translation:[.04,0,0]} },
    { id:"west", clock:{keys:[{timeMs:0,sourceMs:0},{timeMs:300,sourceMs:0},{timeMs:2000,sourceMs:2000}]},
      travel:[{timeMs:0,translation:[0,0,0]},{timeMs:2000,translation:[-.01,0,0]}],
      overrides:[{id:"bronze",roughness:.55}] },
  ];
  await api.call("direct", {base:1, request:"cut", edit:{
    op:"create", brief:"Two dancing lamps", ...(staged ? {instances} : {}),
  }});
  return {api, session, db};
}

test("reshape preserves shots and independent performances through proposal, reopen and restore", async t => {
  const {api,session,db} = await setup(t);
  assert.ok((await api.call("discover",{query:"film"})).reshape);
  const before = await session.read();
  const sample = {frames:[0,6,25,47]};
  const board = await api.call("storyboard",sample);
  const preview = await api.call("storyboard",{propose:request.edit});
  assert.equal(session.head(),2);
  const result = await api.call("direct",request);
  assert.deepEqual(result.report,preview.proposed);
  assert.deepEqual(result.report.reshape.ids,["mast","lamp"]);
  assert.notEqual(result.scene,before.digest);
  assert.notEqual(result.production,board.production);
  const after = await session.read();
  const next = await api.call("storyboard",sample);
  assert.equal(next.scene,result.report.reshape.scene);
  assert.equal(next.production,result.production);
  assert.notEqual(next.scene,board.scene);
  assert.deepEqual(next.samples,board.samples);
  const expected = structuredClone(before.source);
  parts.forEach(({shape},i) => expected.parts[i][2] = shape);
  assert.deepEqual(after.source,expected);
  assert.deepEqual(after.scene.meshes[2],before.scene.meshes[2]);
  assert.deepEqual(after.scene.clips,before.scene.clips);
  const prior = structuredClone(before.film);
  prior.cut.revision = next.scene;
  assert.deepEqual(after.film,prior);
  const other = new Session(db,{allowModeling:true});
  try {
    const reopened = open(other);
    assert.deepEqual(await reopened.call("storyboard",sample),next);
    assert.equal((await reopened.call("direct",request)).replayed,true);
    const undo = await reopened.call("restore",{base:3,request:"undo",revision:2});
    assert.equal(undo.production,board.production);
    assert.deepEqual((await other.read()).film,before.film);
    assert.deepEqual((await other.read()).source,before.source);
  } finally { other.close(); }
});

test("reshape rejects widened or invalid requests atomically on unstaged films", async t => {
  const {api,session} = await setup(t,false);
  for (const fields of [
    {parts:[]}, {parts:[parts[0],parts[0]]}, {parts:[...parts,{...parts[0],id:"missing"}]},
    {parts:[{...parts[0],material:"black"}]}, {parts,instances:[]},
    {parts:[{id:"mast",shape:parts[1].shape}]},
    {parts:[{...parts[0],shape:["tube",[[0,0,0,-1]]]}]},
    {parts:[{...parts[0],shape:recipe.parts[0][2]}]},
  ]) {
    const edit = {op:"reshape",...fields};
    await assert.rejects(api.call("storyboard",{propose:edit}));
    await assert.rejects(api.call("direct",{...request,edit}));
  }
  const candidate = await planDirection(await session.read(), request.edit);
  candidate.film.brief = "Unrequested change";
  await assert.rejects(session.apply("direct",request,()=>candidate),/preserve/);
  assert.equal(session.head(),2);
  await api.call("direct",request);
  const changed = await session.read();
  assert.equal(changed.film.cut.revision,changed.digest);
  await assert.rejects(api.call("direct",{...request,request:"again"}),/Stale/);
});

test("reshape cannot silently move a surface attached to the selected component", async t => {
  const s = new Session();
  t.after(() => s.close());
  const api = open(s);
  const model = (await api.call("discover",{query:"shrinkwrap"}))[0].example;
  const host = model.parts.find(([id])=>id==="host");
  const shape = structuredClone(host[2]);
  shape[1][2] += 1;
  const edit = {op:"reshape",parts:[{id:"host",shape}]};
  await api.call("create",{base:0,request:"initial",recipe:model});
  await assert.rejects(api.call("storyboard",{propose:edit}),/Create a film/);
  await api.call("direct",{base:1,request:"cut",edit:{op:"create",brief:"Curved badge"}});
  await assert.rejects(api.call("storyboard",{propose:edit}),/Unselected geometry/);
  await assert.rejects(api.call("direct",{...request,edit}),/Unselected geometry/);
  assert.equal(s.head(),2);
  assert.deepEqual((await s.read()).source,model);
});
