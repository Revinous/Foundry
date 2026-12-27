import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Session, snapshot } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";
import { serveBatches } from "../tools/workshop/runtime.mjs";
import { expandProgram, programExample } from "../tools/workshop/program.mjs";
import { exportGLB, importGLB } from "../dist/index.js";

test("parameter group survives a real close, hand-painted sibling, rollback and restore", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "foundry-group-"));
  const name = join(dir, "auth.db");
  let s = new Session(name, { allowModeling: true });
  t.after(async () => {
    s.close();
    await rm(dir, { recursive: true, force: true });
  });
  let api = workshop(s);
  const { example: program } = await api.call("discover", { query: "program" });
  await api.call("create", { program, base: 0, request: "a" });
  const shape = (await api.call("discover", { query: "poly" }))[0].example.parts[0][2];
  await api.call("add", { parts: [["keel", "brass", shape]], base: 1, request: "b" });
  await api.call("edit", { id: "keel", steps: [["extrudeFace", 3, 2]], base: 2, request: "c" });
  await api.call("edit", { id: "vane-1", finish: ["#176395", 0.3, 0.5], base: 3, request: "d" });
  const before = await s.read();
  const old = exportGLB(before.scene).bytes;
  s.close();
  s = new Session(name, { allowModeling: true });
  api = workshop(s);
  const set = { id: "vane-1", params: { pitch: 48 }, base: 4, request: "pitch" };
  const { report } = await api.call("edit", set);
  assert.equal(report.changed.length, 8);
  assert.equal((await api.call("edit", set)).replayed, true);
  const after = await s.read();
  assert.deepEqual(after.scene.meshes.at(-1), before.scene.meshes.at(-1));
  assert.deepEqual(after.scene.materials, before.scene.materials);
  assert.deepEqual(after.scene.clips, before.scene.clips);
  const next = exportGLB(after.scene).bytes;
  assert.notDeepEqual(next, old);
  assert.equal(importGLB(next).scene.meshes.length, 10);
  assert.equal((await api.call("source")).programs[0].program.params.pitch, 48);
  await api.call("edit", {
    id: "vane-0",
    steps: [["translate", [0, 2, 0]]],
    base: 5,
    request: "manual",
  });
  await assert.rejects(
    api.call("edit", { ...set, params: { pitch: 12 }, base: 6, request: "conflict" }),
    /manual geometry/,
  );
  assert.equal(s.head(), 6);
  await api.call("restore", { base: 6, revision: 4, request: "restore" });
  assert.deepEqual(exportGLB((await s.read()).scene).bytes, old);
  assert.deepEqual((await api.call("source")).programs[0].program, program);
});

test("cold private adapter keeps parameter metadata and rejects altered history", async () => {
  const source = expandProgram(programExample);
  const saved = snapshot(source, [{ program: programExample, ids: source.parts.map((p) => p[0]) }]);
  const edit = { tool: "edit", arguments: { id: "vane-1", params: { pitch: 37 } } };
  const frame = (doc) => Buffer.from(JSON.stringify({ snapshots: [doc], render: {}, calls: [edit] }));
  const bad = structuredClone(saved);
  bad.programs[0].program.params.pitch = 99;
  const answers = [];
  await serveBatches([frame(bad), frame(saved)], async (r) => answers.push(r), { persistent: true });
  assert.match(answers[0].rejected, /journal/);
  assert.equal(answers[1].added[0].programs[0].program.params.pitch, 37);
  assert.equal(answers[1].runtime.head, 2);
  assert.equal(answers[1].runtime.scene, answers[1].results[0].result.scene);
});
