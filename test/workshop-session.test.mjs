import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Session, hash } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";
import { discover } from "../tools/workshop/catalog.mjs";
import { exportDraft } from "../tools/workshop/export.mjs";
import { importGLB } from "../dist/index.js";

async function setup(t, name = "ellipsoid") {
  const root = await mkdtemp(join(tmpdir(), "foundry-session-"));
  const path = join(root, "studio.db");
  const s = new Session(path, { allowModeling: true });
  t.after(async () => {
    s.close();
    await rm(root, { recursive: true, force: true });
  });
  const api = workshop(s);
  const recipe = discover(name)[0].example;
  const first = await api.call("create", { base: 0, request: "a", recipe });
  return { s, root, path, api, recipe, first };
}

test("two sessions can race, only one edit wins, prior drafts are exact on reopen", async (t) => {
  const { s, api, path, recipe, first } = await setup(t);
  const other = new Session(path, { allowModeling: true });
  try {
    const edits = [api, workshop(other)].map((x, i) =>
      x.call("edit", {
        base: 1,
        request: "try" + i,
        id: "piece",
        steps: [["translate", [10 + i, 0, 0]]],
      }),
    );
    const results = await Promise.allSettled(edits);
    assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
    assert.match(results.find((x) => x.status === "rejected").reason.message, /Stale|Concurrent/);
    assert.equal(s.head(), 2);
    const restore = { base: 2, revision: 1, request: "back" };
    const branch = await api.call("restore", restore);
    assert.equal(branch.scene, first.scene);
    assert.equal((await workshop(other).call("restore", restore)).replayed, true);
    assert.equal(other.head(), 3);
    assert.deepEqual((await other.read()).source, recipe);
    const snapshot = await s.read();
    snapshot.scene.nodes[0].id = "tamper";
    assert.equal((await s.read()).scene.nodes[0].id, "piece");
    await assert.rejects(api.call("restore", { ...restore, revision: 2 }), /already used/);
  } finally {
    other.close();
  }
});

test("unknown fields, stale requests, unselected surface movement and no-op edits fail closed", async (t) => {
  const { s, api, recipe } = await setup(t, "shrinkwrap");
  assert(!api.tools.some((t) => ["preview", "trace", "simulate"].includes(t.name)));
  const body = { base: 1, request: "edit", id: "host" };
  await assert.rejects(api.call("edit", { ...body, code: "ignored?" }), /Unknown argument/);
  await assert.rejects(api.call("edit", { ...body, base: 2 }), /Stale/);
  await assert.rejects(api.call("edit", { ...body, steps: [["translate", [0, 0, 1]]] }), /Unselected/);
  await assert.rejects(api.call("edit", body), /no visible/);
  await assert.rejects(api.call("edit", { ...body, steps: [["unknown"]] }));
  assert.deepEqual((await s.read()).source, recipe);
  assert.equal(s.head(), 1);
});

test("curve pattern keeps editable IDs, shared materials separate on paint and all copies retain the joint", async (t) => {
  const { api, recipe } = await setup(t, "rotor");
  const p = { id: "piece", copies: ["a", "b"], base: 1, request: "curve" };
  await assert.rejects(api.call("inspect", { id: "piece", timeMs: -100 }), /timeline/);
  await assert.rejects(
    api.call("pattern", {
      ...p,
      curve: [
        [0, 0, 0],
        [14, 0, 0],
        [0, 0, 0],
        [6, 0, 0],
      ],
    }),
    /duplicate/,
  );
  await api.call("pattern", {
    ...p,
    curve: [
      [0, 0, 0],
      [14, 15, 0],
      [33, -12, 0],
      [54, 0, 0],
    ],
  });
  const gold = ["#dd9933", 0.8, 0.3];
  await api.call("edit", { base: 2, id: "b", request: "gold", finish: gold });
  const a = await api.call("inspect", { id: "a" });
  const b = await api.call("inspect", { id: "b", timeMs: 750 });
  assert.deepEqual(a.joint, recipe.joints[0]);
  assert.deepEqual(a.joint, b.joint);
  assert.deepEqual(b.finish, gold);
  assert.notDeepEqual(a.finish, gold);
  assert.notDeepEqual(b.worldBoundsMm, (await api.call("inspect", { id: "b" })).worldBoundsMm);
});

test("key and re-key an assembly without replacing geometry, export source and reopen a GLB", async (t) => {
  const { api, root, s } = await setup(t);
  await api.call("add", {
    request: "new",
    base: 1,
    parts: [["base", "bronze", ["box", [0, -2, 0], [25, 4, 25]]]],
  });
  const track = {
    kind: "slider",
    easing: "smoothstep",
    keys: [
      [0, 0],
      [0.5, 5],
      [1, 0],
    ],
  };
  await api.call("animate", {
    base: 2,
    request: "bind",
    id: "lift",
    parts: ["piece"],
    pivot: [0, 0, 0],
    axis: [0, 1, 0],
    period: 2,
    track,
  });
  await api.call("animate", {
    base: 3,
    request: "change",
    id: "lift",
    track: { ...track, easing: "smootherstep" },
  });
  const name = join(root, "trial.glb");
  const data = await exportDraft(s, 4, name);
  const bytes = await readFile(name);
  assert.equal(hash(bytes), data.sha256);
  assert.equal(importGLB(bytes).scene.clips.length, 1);
  await assert.rejects(exportDraft(s, 4, name), /EEXIST/);
  const json = join(root, "trial.json");
  await exportDraft(s, 4, json);
  assert.deepEqual(JSON.parse(await readFile(json)), (await s.read()).source);
  assert.deepEqual((await s.read(2)).scene.meshes, (await s.read()).scene.meshes);
});

test("reconnecting a file defaults to inspection with no self-grant, even by direct calls", async (t) => {
  const { path, root, first } = await setup(t);
  const s = new Session(path);
  try {
    const api = workshop(s);
    assert.deepEqual(api.tools.map((t) => t.name).sort(), ["discover", "history", "inspect", "source"]);
    assert.equal((await api.call("inspect")).scene, first.scene);
    await assert.rejects(api.call("edit", { id: "piece", allowModeling: true }), /unavailable/);
    await assert.rejects(api.call("inspect", { allowModeling: true }), /Unknown argument/);
    await assert.rejects(
      s.apply("restore", { base: 1, request: "bypass" }, () => {}),
      /read-only/,
    );
    assert.equal(s.head(), 1);
  } finally {
    s.close();
  }
  assert.throws(() => new Session(join(root, "new.db")));
});

test("corrupt records and unrelated SQLite files do not become editable", async (t) => {
  const { path, root, s } = await setup(t);
  const db = new DatabaseSync(path);
  db.exec("UPDATE drafts SET source='{}'");
  db.close();
  await assert.rejects(s.read(), /mismatch/);
  const unrelated = join(root, "other.db");
  const second = new DatabaseSync(unrelated);
  second.exec("CREATE TABLE other(name TEXT)");
  second.close();
  assert.throws(() => new Session(unrelated), /dedicated/);
});
