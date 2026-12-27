import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { exportGLB, importGLB, sceneDigest } from "../dist/index.js";
import { compileStudio, fingerprint } from "../dist/studio.js";
import { verify } from "../tools/verify.mjs";
import { workshop } from "../tools/workshop/actions.mjs";
import { exportDraft } from "../tools/workshop/export.mjs";
import { physicsExamples, rigidTimeline, simulate } from "../tools/workshop/physics.mjs";
import { hash, Session } from "../tools/workshop/session.mjs";

const { recipe, spec } = physicsExamples.find(({ spec }) => spec.spinZ === 0);
const rad = Math.PI / 180;
const near = (a, b, eps = 1e-8) => assert.ok(Math.abs(a - b) < eps, a + " != " + b);
const support = (angle) => 20 * Math.abs(Math.sin(angle * rad)) + 9 * Math.abs(Math.cos(angle * rad));

test("free spinning box follows gravity and carries its angle into an ordinary Studio pose", () => {
  const start = structuredClone(recipe);
  const { source, report } = simulate(start, { ...spec, spinZ: -270, timeMs: 73 });
  const [kind, [x, y, z], size, bevel, angles] = source.parts[0][2];
  assert.equal(kind, "box");
  assert.deepEqual(size, [40, 18, 12]);
  assert.equal(bevel, 0);
  near(x, 240 * 0.073);
  near(y, 80 - 0.5 * 9810 * 0.073 ** 2);
  assert.equal(z, 0);
  assert.equal(report.contacts, 0);
  near(report.velocity[1], -9810 * 0.073);
  near(report.spinZ, -270);
  near(report.angleZ, 25 - 270 * 0.073);
  assert.deepEqual(angles, [0, 0, report.angleZ]);
  assert.deepEqual(start, recipe);
});

test("opposite corner impacts give opposite torque and the specified edge restitution", () => {
  const hit = (sign) => {
    const start = structuredClone(recipe);
    const box = start.parts[0][2];
    box[4][2] = sign * 25;
    box[1][1] = 7 + support(25) + 0.9;
    const { report } = simulate(start, {
      ...spec, timeMs: 1, velocity: [0, -1000, 0], floor: 7, bounce: 0.4,
    });
    assert.equal(report.contacts, 1);
    near(report.samples.at(-1).center[1], 7 + support(25));
    const arm = sign * (-20 * Math.cos(25 * rad) + 9 * Math.sin(25 * rad));
    near(report.velocity[1] + arm * report.spinZ * rad, 0.4 * (1000 + 9.81));
    assert.ok(sign * report.spinZ < -100);
    return report;
  };
  const a = hit(1), b = hit(-1);
  near(a.velocity[0], -b.velocity[0]);
  near(a.velocity[1], b.velocity[1]);
  near(a.spinZ, -b.spinZ);
});

test("scrubbing preserves contact clearance, damping and a stable resting face", () => {
  const sample = (timeMs) => simulate(recipe, { ...spec, timeMs });
  const settled = sample(500);
  const { report } = settled;
  assert.ok(report.contacts > 1 && report.samples.length <= 9);
  assert.deepEqual(report.velocity, [0, 0, 0]);
  assert.equal(report.spinZ, 0);
  assert.equal(report.angleZ, 0);
  near(report.samples.at(-1).center[1], 9);
  assert.deepEqual(sample(10000).source, settled.source);
  for (const frame of report.samples.toReversed()) {
    assert.ok(frame.center[1] >= support(frame.angleZ) - 1e-7);
    assert.deepEqual(sample(frame.timeMs).report.samples.at(-1), frame);
  }
  assert.deepEqual(sample(500), settled);
});

test("workshop preview, bake, cold reopen, retry, GLB and edit preserve a moving sibling", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "foundry-tumble-"));
  const open = () => new Session(join(root, "scene.db"), { allowModeling: true });
  let session = open();
  t.after(async () => {
    session.close();
    await rm(root, { recursive: true, force: true });
  });
  // Exercise the real preview dispatch and receipt validation without a GPU.
  const api = workshop(session, {
    async preview(source) {
      const scene = compileStudio(source);
      const png = Buffer.from("preview stub");
      return {
        png,
        receipt: {
          recipe: await fingerprint(source), scene: await sceneDigest(scene),
          glb: hash(exportGLB(scene).bytes), image: hash(png),
        },
      };
    },
  });
  const choices = await api.call("discover", { query: "rigid" });
  const original = structuredClone(choices.find((item) => item.spec.spinZ === 0).recipe);
  original.parts.push(["arm", "brass", ["box", [100, 135, 0], [8, 30, 8]], "pivot"]);
  original.joints.push(["pivot", [100, 150, 0], [0, 0, 1], 2, 15]);
  const first = await api.call("create", { base: 0, request: "first", recipe: original });
  const { receipt } = await api.call("simulate", { revision: 1, spec });
  assert.equal(receipt.baseScene, first.scene);
  assert.equal(session.head(), 1);
  const args = { base: 1, request: "tumble", ...spec };
  await assert.rejects(api.call("bake", { ...args, velocity: [0, 0, 15] }), /XY motion/);
  assert.equal(session.head(), 1);
  const baked = await api.call("bake", args);
  assert.equal(receipt.scene, baked.scene);
  assert.equal(receipt.recipe, baked.recipe);
  assert.deepEqual(receipt.report, baked.report);
  session.close();
  session = open();
  const again = workshop(session);
  assert.deepEqual(await again.call("bake", args), { ...baked, replayed: true });
  assert.equal(session.head(), 2);
  const before = await session.read(1);
  const pose = await session.read(2);
  assert.deepEqual(before.source, original);
  assert.deepEqual(pose.source, simulate(original, spec).source);
  assert.deepEqual(pose.scene.meshes[1], before.scene.meshes[1]);
  assert.deepEqual(pose.scene.materials, before.scene.materials);
  assert.deepEqual(pose.scene.nodes, before.scene.nodes);
  assert.deepEqual(pose.scene.clips, before.scene.clips);
  const dest = join(root, "pose.glb");
  const exported = await exportDraft(session, 2, dest);
  const bytes = await readFile(dest);
  assert.equal(exported.sha256, receipt.glb);
  assert.deepEqual(bytes, Buffer.from((await verify(pose.scene)).bytes));
  const mesh = importGLB(bytes).scene.meshes[0];
  const low = Math.min(...mesh.positions.filter((_, i) => i % 3 === 1)) * 1000;
  near(low, baked.report.samples.at(-1).center[1] - support(baked.report.angleZ), 1e-5);
  const shape = structuredClone(pose.source.parts[0][2]);
  shape[4][2] += 5;
  await again.call("edit", { base: 2, request: "tilt", id: "tile", shape });
  assert.deepEqual((await session.read()).source.parts[0][2], shape);
  await again.call("restore", { base: 3, request: "restore", revision: 1 });
  const repeat = await again.call("bake", { ...args, base: 4, request: "repeat" });
  assert.equal(repeat.scene, baked.scene);
  assert.equal(hash(exportGLB((await session.read()).scene).bytes), receipt.glb);
});

test("spinZ fails closed for unsupported shapes, modes, inputs and unresolved fast spin", () => {
  for (const change of [
    { spinZ: NaN }, { spinZ: 7201 }, { spinZ: null }, { velocity: [0, 0, 1] },
    { floor: 70 }, { kind: "cloth" }, { velocity: [0, -50000, 0] },
  ]) assert.throws(() => simulate(recipe, { ...spec, ...change }), /physics/);
  for (const shape of [
    ["ellipsoid", [0, 80, 0], [10, 10, 10]],
    ["box", [0, 80, 0], [40, 18, 12], 1],
    ["box", [0, 80, 0], [40, 18, 12], 0, [10, 0, 0]],
    ["box", [0, 80, 0], [100, 10, 12]],
  ]) {
    const start = structuredClone(recipe);
    start.parts[0][2] = shape;
    assert.throws(() => simulate(start, spec), /spinZ/);
  }
  const start = structuredClone(recipe);
  start.parts.push(["wall", "brass", ["box", [100, 50, 0], [5, 100, 50]]]);
  assert.throws(() => simulate(start, { ...spec, colliders: ["wall"] }), /floor contact only/);
  assert.throws(() => rigidTimeline(recipe, spec), /translation timeline/);
  const { spinZ, ...locked } = spec;
  assert.throws(() => simulate(recipe, locked), /axis-aligned/);
});
