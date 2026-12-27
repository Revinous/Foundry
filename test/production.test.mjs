import test from "node:test";
import assert from "node:assert/strict";
import { balance } from "../examples/balance.mjs";
import {
  compileSampler, createProduction, openProduction, exportGLB, exportMP4,
} from "@revinous/foundry";

test("camera and animation seek on one clock, independent of source edits or sample order", async () => {
  const scene = balance(), before = exportGLB(scene).bytes;
  const studio = await createProduction(scene), cut = studio.start();
  const shot = cut.shots[0];
  shot.frames = 5;
  shot.keys[1].frame = 4;
  shot.keys[0].yaw = 0;
  Object.assign(shot.keys[1], { yaw: 360, lens: 65, distance: 2, aim: [1, 2, 3] });
  const film = studio.compile(cut);
  assert.equal(film.frames, 5);
  assert.deepEqual(film.sample(2).camera,
    { yaw: 180, pitch: 18, distance: 3, lens: 55, aim: [.5, 1, 1.5] });
  assert.equal(film.sample(1).camera.yaw, 56.25);
  assert.equal(film.sample(4).camera.yaw, 360);
  assert.deepEqual(film.sample(1).pose, compileSampler(scene, "rock")(1200));
  assert.deepEqual(exportGLB(scene).bytes, before);
  const again = film.sample(2);
  film.sample(2).camera.aim[0] = 95;
  cut.shots[0].keys[0].yaw = 20;
  scene.nodes.length = 0;
  assert.deepEqual(film.sample(2), again);
  assert.throws(() => film.sample(5));
  assert.throws(() => film.sample(.5));
});

test("half-open cuts, reverse, hold and rest survive project reopening without mutating GLB", async () => {
  const scene = balance(), studio = await createProduction(scene), cut = studio.start("rock", 30);
  const first = cut.shots[0];
  first.keys[0].ease = "hold";
  first.keys[1].frame = 9;
  Object.assign(first, { frames: 10, inMs: 500, outMs: 1500 });
  const second = structuredClone(first);
  Object.assign(second, { id: "reverse", inMs: 1500, outMs: 500 });
  second.keys[0].ease = "linear";
  const rest = studio.start(null).shots[0];
  rest.id = "hold";
  cut.shots.push(second, rest);
  const film = studio.compile(cut);
  assert.equal(film.sample(8).camera.yaw, -24);
  assert.equal(film.sample(9).camera.yaw, 32);
  assert.equal(film.sample(9).pose.timeMs, 1400);
  assert.equal(film.sample(10).shot, "reverse");
  assert.equal(film.sample(10).pose.timeMs, 1500);
  assert.equal(film.sample(12).pose.timeMs, 1300);
  assert.equal(film.sample(19).pose.timeMs, 600);
  assert.deepEqual(film.sample(20).pose, studio.rest());
  const saved = studio.save(cut);
  const reopened = await openProduction(saved);
  assert.equal(reopened.production.save(reopened.cut), saved);
  assert.deepEqual(exportGLB(reopened.production.scene()).bytes, exportGLB(scene).bytes);
  const replay = reopened.production.compile(reopened.cut);
  for (const frame of [19, 10, 1, 16, 20, 8, 0]) assert.deepEqual(replay.sample(frame), film.sample(frame));
});

test("invalid director input, stale bindings and duplicate keys fail before rendering", async () => {
  const studio = await createProduction(balance());
  const cut = studio.start();
  for (const update of [
    c => c.fps = 0, c => c.shots.push(c.shots[0]), c => c.shots[0].clip = "missing",
    c => c.shots[0].outMs = 6001, c => c.revision = "old", c => c.shots[0].frames = 1.5,
    c => c.shots[0].keys[0].frame = 1, c => c.shots[0].keys[1].frame = 0,
    c => c.shots[0].keys[0].aim = [1,2,NaN], c => c.shots[0].keys[0].lens = -8,
    c => c.shots[0].keys[1].pitch = 90, c => c.shots[0].code = "reject",
  ]) {
    const bad = structuredClone(cut);
    update(bad);
    assert.throws(() => studio.compile(bad));
    assert.throws(() => studio.save(bad));
  }
  const other = JSON.parse(studio.save(cut));
  other.scene.materials[0].baseColor = [.07,.08,.11];
  await assert.rejects(openProduction(JSON.stringify(other)), /revision/);
});

test("static scene still supports camera moves, preflight and cancellation without a codec", async () => {
  const scene = balance();
  scene.clips = [];
  const studio = await createProduction(scene);
  const film = studio.compile(studio.start());
  assert.deepEqual(film.sample(0).pose, film.sample(33).pose);
  assert.notDeepEqual(film.sample(0).camera, film.sample(33).camera);
  const mock = {width: 1280, height: 720, draw() { assert.fail("unexpected render"); }};
  await assert.rejects(exportMP4(film,{...mock, width: 600}), /16:9/);
  await assert.rejects(exportMP4(film,{...mock, signal: AbortSignal.abort()}), /abort/i);
  if (!globalThis.VideoEncoder) await assert.rejects(exportMP4(film,mock), /unavailable/);
});
