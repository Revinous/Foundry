import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { balance } from "../examples/balance.mjs";
import { authorMotion, createMotionPlayer, compileSampler, sceneDigest, serializeScene, importGLB } from "@revinous/foundry";
import { createModeler, sceneAdapter, mmcadAdapter, reopenModel } from "@revinous/foundry/modeling";

async function setup(t) {
  const directory = await mkdtemp(join(tmpdir(), "foundry-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const scene = balance(),
    base = await sceneDigest(scene);
  const command = { operation: "change-1", asset: "adjust", capability: "resize", target: "weight", base };
  const source = Buffer.from(JSON.stringify({ scale: [1.2, 1, 1], center: [0, 0, 0] }));
  const assets = new Map([["adjust", { source, capability: "resize", base, target: "weight" }]]);
  return { directory, scene, assets, command, options: { directory, assets, adapter: sceneAdapter() } };
}
test("reference adapter creates from retained bytes and edits exactly one mesh on an animated scene", async (t) => {
  const { options, scene, assets, command, directory } = await setup(t);
  const source = Buffer.from(serializeScene(scene));
  const create = { capability: "create", base: null, target: null };
  assets.set("assembly", { source, ...create });
  const model = createModeler(options);
  source.fill(0);
  const initial = await model.run({ ...create, operation: "load", asset: "assembly" });
  assert.equal(serializeScene(initial.scene), serializeScene(scene));
  const result = await model.run(command, initial.scene);
  const edited = result.scene;
  assert.deepEqual(edited.nodes, initial.scene.nodes);
  assert.deepEqual(edited.materials, initial.scene.materials);
  assert.deepEqual(edited.clips, initial.scene.clips);
  const sample = compileSampler(initial.scene, "rock"),
    after = compileSampler(edited, "rock");
  for (let t = 0; t < 6000; t += 93.75) assert.deepEqual(after(t), sample(t));
  assert.deepEqual(
    edited.meshes.filter((m) => m.id !== "coin"),
    initial.scene.meshes.filter((m) => m.id !== "coin"),
  );
  assert.notDeepEqual(edited.meshes, initial.scene.meshes);
  assert.equal(result.receipt.channels[0][3], 33);
  assert.equal(await sceneDigest(initial.scene), command.base);
  assert.equal(importGLB(result.glb).scene.clips.length, 1);
  const folders = await readdir(directory);
  const retained = await Promise.all(folders.map((f) => readFile(join(directory, f, "source"), "utf8")));
  assert.ok(retained.includes(serializeScene(scene)));
});
test("authorization rejects extra fields, unsafe asset IDs, wrong targets, stale revisions and disabled capabilities", async (t) => {
  const { options, scene, command, directory } = await setup(t);
  const model = createModeler(options);
  for (const patch of [
    { asset: "../adjust" },
    { asset: "http://example.invalid" },
    { operation: "../path" },
    { command: "anything" },
    { target: "arm" },
    { capability: "create" },
    { base: "0".repeat(64) },
  ])
    await assert.rejects(model.run({ ...command, ...patch }, scene), /Unapproved|fields/);
  await assert.rejects(createModeler({ ...options, enabled: [] }).run(command, scene), /disabled/);
  scene.materials[0].metallic = 0;
  await assert.rejects(model.run(command, scene), /Stale/);
  assert.deepEqual(await readdir(directory), []);
  assert.throws(() => mmcadAdapter(Buffer.from("fake")), /Unrecognized/);
});
test("shared shapes cannot be silently changed and vertex normals use the inverse transpose", async (t) => {
  const { options, scene, assets, command } = await setup(t);
  assets.get("adjust").target = "tip";
  await assert.rejects(createModeler(options).run({ ...command, target: "tip" }, scene), /Shared geometry/);
  const coin = scene.meshes.find((m) => m.id === "coin");
  coin.normals = coin.positions.map((_, i) => (i % 3 === 2 ? 0 : Math.SQRT1_2));
  const base = await sceneDigest(scene);
  assets.set("adjust", { ...assets.get("adjust"), target: "weight", base });
  const result = await createModeler(options).run({ ...command, operation: "normals", base }, scene);
  const [x, y] = result.scene.meshes.find((m) => m.id === "coin").normals;
  assert.ok(Math.abs(x / y - 1 / 1.2) < 1e-8);
  assert.ok(Math.abs(Math.hypot(x, y) - 1) < 1e-8);
});
test("whole-scene output cannot smuggle changes outside the requested component", async (t) => {
  const { options, scene, command } = await setup(t);
  const original = serializeScene(scene);
  const cases = [
    (s) => s.nodes[0].transform.pivot[0]++,
    (s) => (s.nodes[0].name = "alias"),
    (s) => (s.materials[0].metallic = 0),
    (s) => s.clips[0].durationMs++,
    (s) => s.meshes[0].positions[0]++,
    (s) => (s.meshes.find((m) => m.id === "coin").id = "substitution"),
  ];
  for (const [i, change] of cases.entries()) {
    const adapter = {
      ...options.adapter,
      async evaluate(bytes, ctx) {
        const r = await options.adapter.evaluate(bytes, ctx);
        change(r.scene);
        return r;
      },
    };
    await assert.rejects(
      createModeler({ ...options, adapter }).run({ ...command, operation: "negative-" + i }, scene),
      /changed|unknown mesh/,
    );
    assert.equal(serializeScene(scene), original);
  }
});
test("concurrent delivery and restart after commit return one result, conflicts and corrupt output fail", async (t) => {
  const { options, scene, command, directory } = await setup(t);
  let calls = 0;
  const adapter = {
    ...options.adapter,
    async evaluate(...args) {
      calls++;
      return options.adapter.evaluate(...args);
    },
  };
  const open = () => createModeler({ ...options, adapter });
  const client = open();
  const [first, second] = await Promise.all([client.run(command, scene), client.run(command, scene)]);
  const replay = await open().run(command, scene);
  assert.equal(calls, 1);
  assert.equal(first.replayed, false);
  for (const saved of [second, replay]) {
    assert.equal(saved.replayed, true);
    assert.deepEqual(saved.glb, first.glb);
    assert.deepEqual(saved.scene, first.scene);
    assert.deepEqual(saved.receipt, first.receipt);
  }
  const offline = await reopenModel(directory, command.operation);
  assert.deepEqual(offline.scene, first.scene);
  assert.deepEqual(offline.glb, first.glb);
  assert.deepEqual(offline.original, Uint8Array.from(options.assets.get("adjust").source));
  const changed = new Map(options.assets);
  changed.set("adjust", { ...changed.get("adjust"), source: Buffer.from("different") });
  await assert.rejects(createModeler({ ...options, assets: changed }).run(command, scene), /bound/);
  const dir = join(directory, (await readdir(directory))[0]);
  await writeFile(join(dir, "derived.glb"), "broken");
  await assert.rejects(open().run(command, scene), /Corrupt/);
  assert.equal(calls, 1);
});
test("interrupted publication after writing output fails closed on restart without a second evaluation", async (t) => {
  const { options, scene, command, directory } = await setup(t);
  await writeFile(
    join(directory, "test-input.json"),
    JSON.stringify({
      command,
      recipe: options.assets.get(command.asset).source.toString("utf8"),
    }),
  );
  const halted = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("./interrupt.mjs", import.meta.url)), directory],
    { windowsHide: true, timeout: 10000 },
  );
  assert.equal(halted.status, 73, halted.stderr?.toString());
  const dir = join(
    directory,
    (await readdir(directory)).find((name) => name !== "test-input.json"),
  );
  assert.ok((await readFile(join(dir, "derived.glb"))).length > 0);
  assert.ok((await readFile(join(dir, "pending.json"))).length > 0);
  const adapter = {
    ...options.adapter,
    evaluate() {
      assert.fail("duplicate execution");
    },
  };
  await assert.rejects(createModeler({ ...options, adapter }).run(command, scene), /outcome unknown/);
});
test("cancellation after generation cannot commit an edit or cause replay to run it again", async (t) => {
  const { options, scene, command, directory } = await setup(t);
  const control = new AbortController();
  let calls = 0;
  const adapter = {
    ...options.adapter,
    async evaluate(...args) {
      calls++;
      const r = await options.adapter.evaluate(...args);
      control.abort();
      return r;
    },
  };
  const open = () => createModeler({ ...options, adapter });
  await assert.rejects(open().run(command, scene, { signal: control.signal }), /abort/i);
  await assert.rejects(open().run(command, scene), /abort/i);
  assert.equal(calls, 1);
  const dir = join(directory, (await readdir(directory))[0]);
  assert.ok(!(await readdir(dir)).includes("derived.glb"));
  assert.equal(await sceneDigest(scene), command.base);
});

test("modeling activity drives a handoff only on a new claim, even across client restart", async (t) => {
  const { options, scene, command } = await setup(t);
  const events = [];
  const clip = authorMotion(scene, {
    id: "job", durationMs: 500, loop: false,
    motion: {
      version: 1, driver: "event", fixed: ["base"],
      joints: [{
        id: "lever", nodeId: "hinge", kind: "hinge", axis: [0, 0, 1],
        min: 0, max: 0.25, easing: "smoothstep",
        keys: [{ timeMs: 0, value: 0 }, { timeMs: 500, value: 0.2 }],
      }],
    },
  });
  const player = await createMotionPlayer({ ...scene, clips: [clip] }, "job");
  options.onActivity = (event) => {
    events.push(event);
    player.accept({ ...event, id: event.operation + "-" + event.kind, sequence: player.nextSequence });
  };
  const model = createModeler(options);
  const first = await model.run(command, scene);
  assert.equal(first.replayed, false);
  assert.equal((await createModeler(options).run(command, scene)).replayed, true);
  assert.deepEqual(events.map((e) => [e.operation, e.kind]), [
    [command.operation, "start"],
    [command.operation, "finish"],
  ]);
  assert.ok(events[0].atMs <= events[1].atMs);
  const peak = Math.max(events[0].atMs + 500, events[1].atMs);
  assert.ok(Math.abs(player.sample(peak).timeMs - 500) < 1e-6);
  player.assertReturned(peak + 501);
  options.onActivity = () => { throw Error("observer unavailable"); };
  const again = await createModeler(options).run({ ...command, operation: "fresh" }, scene);
  assert.deepEqual(again.glb, first.glb);
});
