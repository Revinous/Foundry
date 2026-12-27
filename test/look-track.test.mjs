import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { balance } from "../examples/balance.mjs";
import { createProduction, filmLookChannels, openProduction } from "../dist/index.js";
import { Session } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";

const track = [
  {frame:0, keyYaw:-30, aperture:.04, shutter:90},
  {frame:6, focus:-.2, bloom:.12},
  {frame:12, keyYaw:30, exposure:2},
];

test("sparse channels seek independently, preserve unlit legacy, and sample camera, motion and illumination together", async () => {
  const stage = await createProduction(balance());
  const cut = stage.start();
  const legacy = stage.compile(cut);
  const clean = legacy.sample(0);
  assert.ok(!("look" in clean) && !("subframe" in clean));
  const shot = cut.shots[0];
  shot.look = structuredClone(track);
  cut.shots.push({...structuredClone(shot), id:"second", look:[{frame:0, exposure:4}]});
  const saved = stage.save(cut);
  const film = stage.compile(cut);
  shot.look[0].keyYaw = 65;
  const mid = film.sample(6);
  assert.equal(mid.look.keyYaw, 0);
  assert.equal(mid.look.exposure, 1.5);
  assert.equal(mid.look.fill, filmLookChannels.fill[2]);
  assert.equal(mid.look.aperture, .04);
  assert.equal(mid.look.bloom, .12);
  const offset = mid.subframe(.5);
  assert.equal(offset.local, 6.5);
  assert.equal(offset.look.keyYaw, 2.5);
  assert.equal(offset.look.focus, -.2);
  assert.notEqual(offset.camera.yaw, mid.camera.yaw);
  assert.ok(offset.pose.timeMs > mid.pose.timeMs);
  assert.deepEqual(offset, film.sample(7).subframe(-.5));
  assert.deepEqual(film.sample(shot.frames).subframe(-.5), film.sample(shot.frames));
  assert.deepEqual(film.sample(shot.frames-1).subframe(.5), film.sample(shot.frames-1));
  assert.throws(() => mid.subframe(1.1));
  assert.throws(() => mid.subframe(NaN));
  assert.ok(!Object.keys(mid).includes("subframe"));
  assert.deepEqual(structuredClone(mid),mid);
  const {production, cut:reopened} = await openProduction(saved);
  assert.equal(production.save(reopened),saved);
  assert.deepEqual(production.compile(reopened).sample(6).subframe(.5),offset);
});

test("invalid channels, malformed tracks and focus crossing the lens between keys are refused before render", async () => {
  const studio = await createProduction(balance());
  const cut = studio.start();
  const shot = cut.shots[0];
  for (const look of [
    [], false, [{frame:0}], [{frame:0, extra:true}], [{frame:1, aperture:0}],
    [{frame:0, aperture:.151}], [{frame:0, shutter:361}], [{frame:0, keyYaw:NaN}],
    [{frame:0, fill:0},{frame:0, key:2}], [{frame:0, focus:2},{frame:shot.frames, focus:0}],
  ]) {
    shot.look = look;
    assert.throws(() => studio.compile(cut));
    assert.throws(() => studio.save(cut));
  }
  // Both endpoints are legal (distance + focus = .02). Between the keys
  // the offset moves faster than the smooth camera can pull back.
  shot.keys[0].distance=1;
  shot.keys[1].distance=2;
  shot.keys[1].frame=1;
  shot.look=[{frame:0,focus:-.98},{frame:1,focus:-1.98}];
  assert.throws(() => studio.compile(cut), /focus/);
  shot.keys[0].ease="linear";
  assert.doesNotThrow(() => studio.compile(cut));
});

test("Workshop discovers, splits and reopens a look with the same visible performance", async t => {
  const root = await mkdtemp(join(tmpdir(),"foundry-look-"));
  const db = join(root,"project.db");
  const session = new Session(db,{allowModeling:true});
  t.after(async () => {session.close(); await rm(root,{recursive:true,force:true});});
  const api = workshop(session, {}, ["film"]);
  const guide = await api.call("discover",{query:"film"});
  assert.deepEqual(guide.commands.look,["shot","look"]);
  assert.match(guide.look,/aperture/);
  const recipe = {
    version:1, materials:{brass:["#ca8153",.7,.2]},
    parts:[["rod","brass",["tube",[[0,10,0,1],[0,32,0,1]]],"wave"]],
    joints:[["wave",[0,10,0],[0,0,1],2,45]],
  };
  await api.call("create",{base:0,request:"source",recipe});
  const edit = (base,op) => api.call("direct",{base, request:"cut-"+base,edit:op});
  await edit(1,{op:"create",brief:"A polished animated rod",look:track});
  const frames = [0,3,4,6,9,17];
  const before = await api.call("storyboard",{frames});
  await edit(2,{op:"split",shot:"shot-1",newId:"detail",frame:4});
  const split = await api.call("storyboard",{frames});
  for (const [i, sample] of split.samples.entries()) {
    for (const [name, value] of Object.entries(sample.look))
      assert.ok(Math.abs(value-before.samples[i].look[name]) < 1e-10);
  }
  const patch = { op:"look", shot:"detail", look:[{frame:0, warmth:.4, key:2}] };
  await assert.rejects(edit(3,{...patch, look:[{frame:1,key:3}]}));
  assert.equal(session.head(),3);
  const result = await edit(3,patch);
  assert.notEqual(result.production,split.production);
  assert.equal(result.scene,split.scene);
  await edit(4,{op:"stage",instances:[{id:"hero",clock:{speed:.7}}]});
  await edit(5,{op:"reshape",parts:[{id:"rod",shape:["tube",[[0,10,0,1],[2,32,0,1]]]}]});
  const revised = await api.call("storyboard",{frames});
  assert.equal(revised.samples[2].look.warmth,.4);
  assert.deepEqual(revised.cut.shots[1].look,patch.look);
  const readonly = new Session(db);
  try {
    const reloaded = workshop(readonly,{},["film"]);
    assert.deepEqual(await reloaded.call("storyboard",{frames}), revised);
    await assert.rejects(reloaded.call("direct",{base:6, request:"denied", edit:patch}),/unavailable/);
  } finally { readonly.close(); }
  await edit(6,{...patch, look:[]});
  assert.ok(!("look" in (await api.call("storyboard",{frames})).samples[2]));
});
