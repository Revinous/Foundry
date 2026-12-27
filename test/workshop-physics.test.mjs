import test from "node:test";
import assert from "node:assert/strict";
import { compileStudio } from "../dist/studio.js";
import { exportGLB, importGLB, compileSampler } from "../dist/index.js";
import { verify } from "../tools/verify.mjs";
import { physicsExamples, simulate, rigidTimeline } from "../tools/workshop/physics.mjs";
import { workshop } from "../tools/workshop/actions.mjs";
import { Session } from "../tools/workshop/session.mjs";

const [drop, flag] = physicsExamples;

test("rigid clip survives independent playback and editable reimport beside existing motion", async () => {
  const recipe = structuredClone(drop.recipe);
  recipe.parts.push(["pendulum", "ink", ["box", [0, 140, 0], [10, 25, 10]], "pivot"]);
  recipe.joints.push(["pivot", [0, 155, 0], [0, 0, 1], 2, 10]);
  const original = structuredClone(recipe);
  const before = compileStudio(recipe);
  const { scene, report } = rigidTimeline(recipe, drop.spec);
  assert.deepEqual(recipe, original);
  assert.deepEqual(scene.clips[0], before.clips[0]);
  assert.deepEqual(scene.meshes, before.meshes);
  assert.equal(report.checkedSamples, 501);
  assert.ok(report.maxErrorMm < 0.05);
  assert.ok(report.keys < 100, "settled hold compressed");
  const { bytes, stats } = await verify(scene);
  assert.equal(stats.clips, 2);
  assert.ok(stats.poses >= 2 * report.keys);
  const reopened = importGLB(bytes).scene;
  const clip = reopened.clips.find((c) => c.id === report.clipId);
  assert.equal(clip.loop, false);
  assert.equal(clip.tracks.length, 1);
  const [track] = clip.tracks;
  assert.equal(track.nodeId, "ball");
  assert.equal(track.channel, "translation");
  assert.ok(
    track.keys.some((k) => !Number.isInteger(k.timeMs)),
    "sub-step impacts retained",
  );
  const at = compileSampler(reopened, report.clipId);
  for (const timeMs of [0, 1, 55, 83, 117, 118, 119, 120, 121, 139, 181, 205, 263, 500]) {
    const expected = simulate(recipe, { ...drop.spec, timeMs }).source.parts[0][2][1];
    const p = at(timeMs).nodes.find((n) => n.id === "ball").local.translation;
    assert.ok(Math.hypot(...p.map((v, i) => v * 1000 + 80 * (i === 1) - expected[i])) <= 0.125);
  }
  track.keys.at(-1).value[0] = 0.005;
  const edited = importGLB(exportGLB(reopened).bytes).scene;
  const pose = compileSampler(edited, report.clipId)(500);
  assert.ok(Math.abs(pose.nodes.find((n) => n.id === "ball").local.translation[0] - 0.005) < 1e-7);
  assert.deepEqual(edited.clips[0], reopened.clips[0]);
});

test("a fast rigid box bounces off a thin wall between steps and ends at a partial step", async () => {
  const recipe = structuredClone(drop.recipe);
  recipe.parts[0][2] = ["box", [0, 80, 0], [10, 10, 10]];
  recipe.parts.push(["wall", "ink", ["box", [80, 80, 0], [1, 100, 100]]]);
  const spec = { ...drop.spec, timeMs: 11, velocity: [50000, 0, 0], colliders: ["wall"], bounce: 1 };
  const { scene, report } = rigidTimeline(recipe, spec);
  assert.equal(report.contacts, 1);
  const [clip] = scene.clips;
  assert.equal(clip.durationMs, 11);
  const [track] = clip.tracks;
  assert.ok(Math.abs(Math.max(...track.keys.map((k) => k.value[0])) - 0.0745) < 1e-6);
  assert.ok(track.keys.at(-1).value[0] < 0);
  assert.equal(report.checkedSamples, 12);
  await verify(scene);
});

test("timelines refuse cloth, empty duration, unsupported parts and stationary targets", () => {
  assert.throws(() => rigidTimeline(flag.recipe, flag.spec), /cloth/);
  assert.throws(() => rigidTimeline(drop.recipe, { ...drop.spec, timeMs: 0 }), /duration/);
  assert.throws(() => rigidTimeline(drop.recipe, { ...drop.spec, floor: 70 }), /no measurable motion/);
  assert.throws(() => rigidTimeline(flag.recipe, { ...drop.spec, part: "flag" }), /axis-aligned/);
});

test("scrub both solvers forward and backward from a saved original without creating intermediate edits", async () => {
  for (const { recipe, spec } of physicsExamples) {
    const session = new Session();
    try {
      const host = workshop(session);
      const original = await host.call("create", { recipe, base: 0, request: "draft" });
      const saved = await session.read(original.revision);
      const bytes = (source) => exportGLB(compileStudio(source)).bytes;
      const sample = (timeMs) => simulate(saved.source, { ...spec, timeMs });
      const end = sample(spec.timeMs);
      assert.deepEqual(bytes(sample(0).source), bytes(recipe));
      const middle = sample(77);
      assert.equal(middle.report.samples.at(-1).timeMs, 77);
      assert.notDeepEqual(bytes(middle.source), bytes(end.source));
      assert.deepEqual(sample(spec.timeMs), end);
      assert.deepEqual(sample(77), middle);
      for (const frame of end.report.samples)
        assert.deepEqual(sample(frame.timeMs).report.samples.at(-1), frame);
      assert.deepEqual(saved.source, recipe);
      assert.equal(session.head(), 1);
      const committed = await host.call("bake", { ...spec, base: 1, request: "commit" });
      const committedSource = (await session.read(committed.revision)).source;
      assert.deepEqual(bytes(committedSource), bytes(end.source));
    } finally {
      session.close();
    }
  }
});

test("agent discovers and bakes both examples, replays once and branches from the original", async () => {
  for (const kind of ["cloth", "rigid"]) {
    const session = new Session();
    try {
      const host = workshop(session);
      const [{ recipe, spec }] = await host.call("discover", { query: kind });
      const original = await host.call("create", { recipe, base: 0, request: "draft" });
      const args = { base: 1, request: "pose", ...spec };
      const pose = await host.call("bake", args);
      assert.equal(pose.report.kind, kind);
      assert.notEqual(pose.scene, original.scene);
      assert.deepEqual(await host.call("bake", args), { ...pose, replayed: true });
      await assert.rejects(host.call("bake", { ...args, base: 2, request: "bad", part: "missing" }));
      assert.equal(session.head(), 2);
      const branch = await host.call("restore", { base: 2, request: "reset", revision: 1 });
      assert.equal(branch.scene, original.scene);
      const again = await host.call("bake", { ...args, base: 3, request: "same-time" });
      assert.equal(again.scene, pose.scene);
    } finally {
      session.close();
    }
  }
});

test("rigid pose bakes preserve IDs, instances, neighboring animation and byte-exact replay", async () => {
  const recipe = structuredClone(drop.recipe);
  recipe.parts.push(["pendulum", "ink", recipe.parts[0][2], "pivot"]);
  recipe.joints.push(["pivot", [10, 80, 0], [0, 0, 1], 2, 10]);
  const before = structuredClone(recipe);
  const { source, report } = simulate(recipe, drop.spec);
  assert.deepEqual(recipe, before);
  assert.deepEqual(source.parts[1], before.parts[1]);
  assert.deepEqual(source.joints, before.joints);
  assert.deepEqual(source.materials, before.materials);
  assert.ok(report.contacts > 0);
  assert.deepEqual(report.velocity, [0, 0, 0]);
  assert.ok(Math.abs(source.parts[0][2][1][1] - 10) < 1e-6);
  assert.ok(report.samples.every((s) => s.center[1] >= 10));
  const after = simulate(recipe, { ...drop.spec, timeMs: 128 });
  assert.ok(after.report.velocity[1] > 0, "rebound");
  assert.deepEqual(
    after.report.samples.at(-1),
    report.samples.find((s) => s.timeMs === 128),
  );
  const replay = simulate(JSON.parse(JSON.stringify(recipe)), drop.spec);
  assert.deepEqual(replay, { source, report });
  const a = await verify(compileStudio(source));
  const b = await verify(compileStudio(replay.source));
  assert.equal(a.stats.clips, 1);
  assert.ok(a.stats.poses > 2);
  assert.deepEqual(a.bytes, b.bytes);
});

test("a 200 mm step cannot tunnel through a 1 mm obstacle or sphere", () => {
  for (const body of [
    ["box", [0, 80, 0], [20, 20, 20]],
    ["ellipsoid", [0, 80, 0], [10, 10, 10]],
  ]) {
    for (const wall of [
      ["box", [0, 35, 0], [15, 1, 120]],
      ["ellipsoid", [0, 30, 0], [15, 15, 15]],
    ]) {
      const recipe = structuredClone(drop.recipe);
      recipe.parts[0][2] = body;
      recipe.parts.push(["catch", "ink", wall]);
      const { report } = simulate(recipe, {
        ...drop.spec,
        velocity: [0, -50000, 0],
        bounce: 0,
        colliders: ["catch"],
        timeMs: 4,
      });
      assert.equal(report.contacts, 1);
      assert.deepEqual(report.velocity, [0, 0, 0]);
      assert.ok(Math.abs(report.samples.at(-1).center[1] - (wall[0] === "box" ? 45.5 : 55)) < 1e-6);
    }
  }
});

test("spherical collider deflects a glancing rigid impact", () => {
  const recipe = structuredClone(drop.recipe);
  recipe.parts.push(["peg", "ink", ["ellipsoid", [-15, 40, 0], [10, 10, 10]]]);
  const { report } = simulate(recipe, { ...drop.spec, colliders: ["peg"], bounce: 0.8, timeMs: 80 });
  assert.equal(report.contacts, 1);
  assert.ok(report.velocity[0] > 100);
});

test("cloth pins stay exact as wind deflects the free edge and the GLB stays editable", async () => {
  const { source, report } = simulate(flag.recipe, flag.spec);
  const points = source.parts[0][2][1];
  assert.deepEqual(points.slice(0, 2), flag.recipe.parts[0][2][1].slice(0, 2));
  assert.ok(points[2][2] > 30);
  assert.ok(report.maxStrain < 0.001);
  assert.deepEqual(simulate(flag.recipe, flag.spec), { source, report });
  const { stats } = await verify(compileStudio(source));
  assert.equal(stats.triangles, 2);
});

function sheet(n) {
  const p = [],
    f = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      p.push([15 * (i - 3), 120, 15 * (j - 3)]);
      const k = i + j * n;
      if (i && j) f.push([k - n - 1, k - 1, k - n], [k - n, k - 1, k]);
    }
  return {
    version: 1,
    materials: drop.recipe.materials,
    parts: [
      ["sheet", "ink", ["mesh", p, f]],
      ["pole", "ink", ["ellipsoid", [0, 40, 0], [35, 35, 35]]],
    ],
    joints: [],
  };
}

test("49-vertex sheet drapes around a sphere, preserves triangles and respects vertex contacts", async () => {
  const recipe = sheet(7);
  const { source, report } = simulate(recipe, {
    kind: "cloth",
    part: "sheet",
    timeMs: 250,
    colliders: ["pole"],
  });
  assert.ok(report.contacts > 0 && report.maxStrain < 0.06);
  const points = source.parts[0][2][1];
  assert.ok(points.every(([x, y, z]) => y >= 0 && Math.hypot(x, y - 40, z) >= 35 - 1e-6));
  assert.ok(points[24][1] > 73 && points[0][1] < 50);
  assert.deepEqual(source.parts[0][2][2], recipe.parts[0][2][2]);
  assert.deepEqual(source.parts[1], recipe.parts[1]);
  await verify(compileStudio(source));
});

test("invalid or expensive requests abort before publication", () => {
  const { recipe, spec } = flag;
  const original = structuredClone(recipe);
  for (const bad of [
    { part: "none" },
    { pins: [0, 0] },
    { pins: [4] },
    { pins: [0, 1, 2, 3] },
    { timeMs: -1 },
    { timeMs: 10001 },
    { timeMs: Infinity },
    { timeMs: 0.01 },
    { wind: [NaN, 0, 0] },
    { floor: 50 },
    { velocity: [0, 1, 0] },
    { colliders: ["flag"] },
    { colliders: ["missing"] },
  ]) {
    assert.throws(() => simulate(recipe, { ...spec, ...bad }), /physics/);
  }
  assert.deepEqual(recipe, original);
  assert.throws(() => simulate(sheet(20), { kind: "cloth", part: "sheet", timeMs: 10000 }), /budget/);
  const rig = structuredClone(drop.recipe);
  rig.parts[0].push("pivot");
  rig.joints.push(["pivot", [0, 80, 0], [0, 0, 1], 2, 10]);
  assert.throws(() => simulate(rig, drop.spec), /unrigged/);
  assert.throws(() => simulate(recipe, { ...drop.spec, part: "flag" }), /axis-aligned/);
  assert.throws(() => simulate(drop.recipe, { ...drop.spec, kind: "cloth" }), /triangle mesh/);
});
