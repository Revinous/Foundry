import assert from "node:assert/strict";
import test from "node:test";
import {
  applyEdits,
  authorMotion,
  createArchive,
  openArchive,
  createMotionPlayer,
  inspectMotion,
  samplePose,
  sceneDigest,
  validateScene,
  importGLB,
} from "../dist/index.js";
import { balance } from "../examples/balance.mjs";
import { verify } from "../tools/verify.mjs";

const keys = (...values) => values.map((value, i) => ({ timeMs: 1000 * i, value }));
const arm = {
  id: "rocker",
  nodeId: "hinge",
  kind: "hinge",
  axis: [0, 0, 1],
  min: -0.3,
  max: 0.3,
  easing: "smoothstep",
  keys: keys(0, 0.2, -0.25, 0),
};
function build(scene = balance(), joints = [arm], driver = "timeline", fixed = ["base"]) {
  const clip = authorMotion(scene, {
    id: "authored",
    durationMs: joints[0].keys.at(-1).timeMs,
    loop: false,
    motion: { version: 1, driver, fixed, joints },
  });
  return { ...scene, clips: [...scene.clips, clip] };
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + " vs " + b);
const replace = async (scene, table, value) =>
  (await applyEdits(scene, { base: await sceneDigest(scene), edits: [{ op: "replace", table, value }] }))
    .scene;

test("rocker pivot, easing and limits are independent edits through archive + Three.js GLB playback", async () => {
  const start = build(),
    node = start.nodes.find((n) => n.id === "hinge");
  const moved = await replace(start, "nodes", {
    ...node,
    transform: { ...node.transform, pivot: [0.01, 0, 0] },
  });
  assert.deepEqual(moved.clips, start.clips);
  const old = moved.clips.at(-1);
  const clip = authorMotion(moved, {
    ...old,
    motion: { ...old.motion, joints: [{ ...arm, easing: "smootherstep", min: -0.26, max: 0.21 }] },
  });
  const edited = await replace(moved, "clips", clip);
  assert.deepEqual(edited.nodes, moved.nodes);
  assert.notDeepEqual(samplePose(edited, "authored", 250), samplePose(moved, "authored", 250));
  assert.deepEqual(await replace(edited, "clips", old), moved);
  const archive = await createArchive(edited, {
    engine: "fixture",
    version: "1",
    bytes: new Uint8Array([1]),
  });
  const { scene } = await openArchive(archive);
  assert.deepEqual(scene, edited);
  const restored = importGLB((await verify(scene)).bytes).scene;
  const report = inspectMotion(restored, "authored", {
    reference: start,
    ground: { nodes: ["base"], y: 0, tolerance: 1e-6 },
    pairs: [
      ["weight", "base"],
      ["tip", "base"],
    ],
  });
  const [r] = report.ranges;
  near(r.low.value, -0.25);
  near(r.high.value, 0.2);
  assert.deepEqual([r.unit, r.low.timeMs, r.high.timeMs], ["rad", 2000, 1000]);
  assert.equal(report.sampleTimesMs.length, 193);
  assert.deepEqual(
    report.clearance.map((p) => p.worldAabb),
    ["separated", "unknown"],
  );
});

test("stale bakes, moving or shifted supports, out-of-range travel and missing returns fail", () => {
  const scene = build();
  const stale = structuredClone(scene);
  stale.clips.at(-1).motion.joints[0].easing = "linear";
  assert.throws(() => validateScene(stale), /stale baked/);
  assert.throws(() => build(balance(), [arm], "timeline", ["weight"]), /moving support/);
  assert.throws(() => build(balance(), [{ ...arm, max: 0.15 }]), /limits/);
  assert.throws(() => build(balance(), [{ ...arm, keys: keys(0, 0.2) }]), /return/);
  assert.throws(() => build(balance(), [arm, arm]), /duplicate/);
  assert.throws(() => build(balance(), [{ ...arm, axis: [0, 0, 0] }]), /unit axis/);
  const shifted = structuredClone(scene);
  shifted.nodes.find((n) => n.id === "base").transform.translation[0] += 0.01;
  assert.throws(() => inspectMotion(shifted, "authored", { reference: scene }), /support shifted/);
  shifted.nodes.find((n) => n.id === "base").transform.translation[1] += 0.01;
  assert.throws(
    () => inspectMotion(shifted, "authored", { ground: { nodes: ["base"], y: 0, tolerance: 0.00001 } }),
    /lost contact/,
  );
});

test("simultaneous drawer sliders detect a crossing between all sampled poses", async () => {
  const s = balance(),
    stud = s.nodes.find((n) => n.id === "tip");
  for (const [id, x] of [
    ["left", 0],
    ["right", 0.5],
    ["far", 4],
  ])
    s.nodes.push({ ...stud, id, parentId: null, transform: { ...stud.transform, translation: [x, 0, 0] } });
  const slide = (id, dx) => ({
    id,
    nodeId: id,
    kind: "slider",
    axis: [1, 0, 0],
    easing: "linear",
    min: -1,
    max: 1,
    keys: keys(0, dx, 0),
  });
  const scene = build(s, [slide("left", 1), slide("right", -1)]);
  const { sampleTimesMs, ranges, clearance } = inspectMotion(scene, "authored", {
    pairs: [
      ["left", "right"],
      ["left", "far"],
    ],
  });
  assert.deepEqual(sampleTimesMs, [0, 500, 1000, 1500, 2000]); // crossing at 250 ms
  assert.deepEqual(
    ranges.map((r) => [r.unit, r.low.value, r.high.value]),
    [
      ["m", 0, 1],
      ["m", -1, 0],
    ],
  );
  assert.deepEqual(
    clearance.map((p) => [p.continuous, p.worldAabb]),
    [
      [true, "overlap"],
      [true, "separated"],
    ],
  );
  await verify(scene);
});

const eventScene = () => build(balance(), [{ ...arm, keys: keys(0, 0.2) }], "event");
const event = (sequence, atMs, kind, operation = "transfer") => ({
  sequence,
  atMs,
  kind,
  id: "e" + sequence,
  ...(["pause", "resume"].includes(kind) ? {} : { operation }),
});
test("ordered handoff pauses, reconnects, reverses and ignores completed duplicates", async () => {
  const scene = eventScene(),
    play = await createMotionPlayer(scene, "authored");
  await assert.rejects(createMotionPlayer(scene, "rock"), /event clip/);
  const request = event(1, 100, "start"),
    reply = event(4, 2200, "finish");
  assert.equal(play.sample(90).timeMs, 0);
  play.accept(request);
  assert.throws(() => play.assertReturned(2000), /missing return/);
  assert.throws(() => play.accept(reply), /out of order/);
  play.accept(event(2, 500, "pause"));
  assert.equal(play.sample(1200).timeMs, 400);
  const restore = (p) => createMotionPlayer(scene, "authored", JSON.parse(JSON.stringify(p.checkpoint())));
  const again = await restore(play);
  assert.equal(again.accept(request), false);
  again.accept(event(3, 1500, "resume"));
  assert.equal(again.sample(2100).timeMs, 1000);
  assert.throws(() => again.accept(event(4, 1499, "finish")), /time precedes/);
  again.accept(reply);
  assert.equal(again.sample(2700).timeMs, 500);
  assert.throws(() => again.assertReturned(3199), /missing return/);
  const end = await restore(again);
  end.assertReturned(3200);
  assert.equal(end.accept(reply), false);
  assert.equal(end.accept(request), false);
  assert.equal(end.sample(4000).timeMs, 0);
  assert.throws(() => end.accept({ ...request, atMs: 99 }), /conflicting duplicate/);
  assert.throws(() => end.accept(event(5, 4000, "start")), /already started/);
  const changed = eventScene();
  changed.nodes[0].transform.pivot[0] = 1;
  await assert.rejects(createMotionPlayer(changed, "authored", end.checkpoint()), /wrong scene/);
  await verify(scene);
});

test("early replies finish the outbound leg and overlapping operations hold until the last finish", async () => {
  const play = await createMotionPlayer(eventScene(), "authored");
  play.accept(event(1, 0, "start"));
  play.accept(event(2, 10, "finish"));
  assert.equal(play.sample(1000).timeMs, 1000);
  assert.equal(play.sample(1500).timeMs, 500);
  play.assertReturned(2000);
  play.accept(event(3, 2500, "start", "a"));
  play.accept(event(4, 3000, "start", "b"));
  play.accept(event(5, 3600, "finish", "a"));
  assert.equal(play.sample(5000).timeMs, 1000);
  play.accept(event(6, 5100, "finish", "b"));
  play.assertReturned(6100);
});
