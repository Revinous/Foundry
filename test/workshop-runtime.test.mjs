import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { compileStudio, fingerprint } from "../dist/studio.js";
import { exportGLB, sceneDigest } from "../dist/index.js";
import { hash } from "../tools/workshop/session.mjs";
import { serveBatches } from "../tools/workshop/runtime.mjs";

const batch = fileURLToPath(new URL("../tools/workshop/batch.mjs", import.meta.url));
const persistent = [batch, "--allow-modeling", "--persistent"];
const recipe = {
  version: 1,
  materials: { blue: ["#2030b0", 0.4, 0.2], bronze: ["#b1673e", 0.73, 0.31] },
  parts: [
    ["piece", "blue", ["box", [0, 0, 0], [3, 4, 8]]],
    ["base", "bronze", ["box", [0, -3, 0], [8, 2, 8]]],
  ],
  joints: [],
};
const call = (tool, args = {}) => ({ tool, arguments: args });
const history = call("history");
const create = call("create", { recipe });
const edit = call("edit", { id: "piece", finish: ["#905020", 0.5, 0.2] });
const request = (snapshots, ...calls) => ({ snapshots, calls, render: {} });
const line = (value) => JSON.stringify(value) + "\n";

function invoke(args, input) {
  return spawnSync(process.execPath, args, {
    windowsHide: true, encoding: "utf8", timeout: 10000, input,
  });
}

function cold(value) {
  const result = invoke([batch, "--allow-modeling"], JSON.stringify(value, null, 2));
  assert.equal(result.status, 0, result.stderr);
  const answer = JSON.parse(result.stdout);
  assert(!Object.hasOwn(answer, "runtime"));
  return answer;
}

function stream(input) {
  const result = invoke(persistent, input);
  assert.equal(result.status, 0, result.stderr);
  const answers = result.stdout.trimEnd().split("\n").map((s) => JSON.parse(s));
  for (const [i, { runtime }] of answers.entries()) {
    assert.equal(runtime.pid, result.pid);
    assert.equal(runtime.batches, i + 1);
  }
  return answers;
}

test("one live PID reuses acknowledged writes, matches cold history and retries lost replies", async (t) => {
  const first = request([], create, history);
  const update = request([recipe], history, edit, history, call("discover", { query: "tool:edit" }));
  const expected = cold(update);
  assert.equal(expected.results[0].result.history[0].operation, "snapshot");
  assert.equal(expected.results[2].result.history[0].operation, "edit");
  const journal = [recipe, ...expected.added];
  const inspect = request(journal, history, call("inspect"), call("source"));
  const resumed = cold(inspect);
  const child = spawn(process.execPath, persistent, { windowsHide: true, timeout: 10000 });
  const closed = once(child, "close");
  t.after(() => child.kill());
  const replies = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let batches = 0;
  async function send(value, reused, head) {
    child.stdin.write(line(value));
    const { runtime, ...answer } = JSON.parse((await replies.next()).value);
    const receipt = answer.results.findLast((r) => r.tool === "history").result.history[0];
    assert.deepEqual(runtime, {
      pid: child.pid, batches: ++batches, reused, seeded: 0, head,
      recipe: receipt.recipe, scene: receipt.scene,
    });
    return answer;
  }
  assert.deepEqual((await send(first, 0, 1)).added, [recipe]);
  assert.deepEqual(await send(update, 1, 2), expected);
  assert.deepEqual(await send(update, 1, 2), expected);
  assert.deepEqual(await send(inspect, 2, 2), resumed);
  child.stdin.end();
  assert.deepEqual(await closed, [0, null]);

  const [empty, { runtime, ...restored }] = stream(line(request([], history)) + line(inspect));
  assert.deepEqual(empty.results[0].result, { head: 0, history: [] });
  assert.equal(runtime.seeded, 2);
  assert.equal(empty.runtime.recipe, null);
  assert.equal(empty.runtime.scene, null);
  assert.deepEqual(restored, resumed);
});

test("ordered prefix, appended suffix, divergent material order and shorter journals are authoritative", () => {
  const reversed = { ...recipe, materials: { bronze: recipe.materials.bronze, blue: recipe.materials.blue } };
  const read = (...snapshots) => request(snapshots, history, call("inspect"));
  const [initial, appended, branch, shorter, empty] = stream([
    read(recipe), read(recipe, recipe), read(recipe, reversed), read(recipe), request([], history),
  ].map(line).join(""));
  assert.deepEqual([initial, appended, branch, shorter, empty].map(({ runtime: r }) =>
    [r.reused, r.seeded, r.head]), [[0, 1, 1], [1, 1, 2], [1, 1, 2], [1, 0, 1], [0, 0, 0]]);
  const original = appended.results[0].result.history[0];
  const different = branch.results[0].result.history[0];
  assert.equal(original.recipe, different.recipe);
  assert.notEqual(original.scene, different.scene);
  assert.equal(branch.runtime.scene, different.scene);
  assert.deepEqual(branch.results[1].result.materials, ["bronze", "blue"]);
  assert.deepEqual(shorter.results, initial.results);
  assert.deepEqual(empty.results[0].result, { head: 0, history: [] });
});

test("late rejection and malformed branch restore the exact cache, without exposing stale revisions", () => {
  const ready = request([recipe], edit);
  const journal = [recipe, ...cold(ready).added];
  const inspect = request(journal, history, call("inspect"), call("source"));
  const [initial, late, invalid, stale, restored, retry] = stream([
    ready,
    request([recipe], call("restore", { revision: 1 }), call("inspect", { id: "missing" })),
    request([recipe, {}], history),
    request([recipe], call("source", { revision: 2 })),
    inspect,
    ready,
  ].map(line).join(""));
  for (const failed of [late, invalid, stale]) {
    assert(failed.rejected);
    assert.deepEqual(Object.keys(failed), failed === invalid
      ? ["rejected", "runtime"] : ["rejected", "issue", "runtime"]);
    assert.equal(failed.runtime.head, 2);
  }
  assert.deepEqual(late.issue, { index: 1, tool: "inspect", kind: "identity" });
  assert.match(stale.rejected, /Unknown revision/);
  assert.equal(restored.runtime.reused, 2);
  assert.deepEqual(restored.results, cold(inspect).results);
  assert.deepEqual(retry.results, initial.results);
});

test("failed stack in an atomic addition reports its row without reflecting the payload", () => {
  const result = cold(request([recipe], edit, call("add", { parts: [
    ["ok", "blue", recipe.parts[0][2]],
    ["secret", "blue", ["stack", recipe.parts[0][2], [["invalid", 1]]]],
  ] })));
  assert.deepEqual(result.issue, { index: 1, tool: "add", kind: "modifier", row: 1 });
  assert.equal(result.rejected, "Modifier list: unknown modifier");
  assert.equal(JSON.stringify(result).includes("secret"), false);
  assert.equal(result.added, undefined);
});

test("repeated folded panels use a fixed diagnostic without reflecting generated identifiers", () => {
  const coords = [0, 1, 2, 3];
  const grid = coords.map((y) =>
    coords.map((x) => [x * 10, y * 10 - (x === 3 && y === 3 ? 15 : 0), x * y * 0.3]),
  );
  const bad = ["patch", grid, [8, 8], 0.2];
  const program = { version: 1, parts: [
    { repeat: 2, index: "i", parts: [[{ $id: ["private", { $var: "i" }] }, "blue", bad]] },
  ] };
  const result = cold(request([recipe], call("add", { program })));
  assert.deepEqual(result.issue, { index: 0, tool: "add", kind: "geometry" });
  assert.match(result.rejected, /Folded patch.*thickness/);
  assert(!JSON.stringify(result).includes("private"));
  const malformed = cold(request([recipe], call("add", { parts: [false] })));
  assert.equal(malformed.issue.row, 0);
  assert.match(malformed.rejected, /part row/);
});

test("no self-grant, renderer changes, injected request keys or partially framed edits", () => {
  const value = { ...request([], create), allowModeling: true };
  for (const flags of [[], ["--persistent"], ["--allow-modeling", "--other"]]) {
    const denied = invoke([batch, ...flags], line(value));
    assert.notEqual(denied.status, 0);
    assert.equal(denied.stdout, "");
    assert.match(denied.stderr, /Expected host authorization/);
  }
  const render = { root: process.cwd(), python: null, cuda: false };
  const pinned = (change, ...calls) => ({ ...request([recipe], ...calls), render: { ...render, ...change } });
  const [ok, scratch, preview, device, base, key, malformed, after, ...extra] = stream([
    pinned({}, history),
    pinned({ root: process.execPath }, history),
    pinned({ python: process.execPath }, history),
    pinned({ cuda: true }, history),
    pinned({}, call("edit", { ...edit.arguments, base: 1 })),
    pinned({}, call("edit", { ...edit.arguments, request: "mine" })),
  ].map(line).join("") + "{broken}\n" + line(pinned({}, history)) + JSON.stringify(pinned({}, edit)));
  for (const failure of [scratch, preview, device, base, key, malformed]) assert(failure.rejected);
  assert.equal(after.runtime.batches, 8);
  assert.equal(after.runtime.reused, 1);
  assert.deepEqual(after.results, ok.results);
  assert.deepEqual(extra, []);
});

test("a rejected image rolls back its edit and evicts the unverified renderer", async () => {
  const replies = [], events = [];
  const render = { python: process.execPath };
  const frames = [
    request([recipe], history),
    request([recipe], edit, call("preview")),
    request([recipe], history),
  ].map((v) => Buffer.from(line({ ...v, render })));
  await serveBatches(frames, (reply) => replies.push(reply), {
    persistent: true,
    makeRenderer() {
      events.push("open");
      return {
        preview() {
          return { png: Buffer.from("wrong"), receipt: {} };
        },
        close() {
          events.push("close");
        },
      };
    },
  });
  assert.match(replies[1].rejected, /Render identity mismatch/);
  assert.equal(replies[1].runtime.head, 1);
  assert.equal(replies[2].runtime.reused, 1);
  assert.deepEqual(replies[2].results, replies[0].results);
  assert.deepEqual(events, ["open", "close", "open", "close"]);
});

test("one renderer handles repeated verified requests and closes at EOF (synthetic pixels)", async () => {
  let opens = 0, previews = 0, closes = 0;
  const answers = [];
  const frame = Buffer.from(line({ ...request([recipe], call("preview")), render: { python: process.execPath } }));
  await serveBatches([frame, frame], (answer) => answers.push(answer), {
    persistent: true,
    makeRenderer() {
      opens++;
      return {
        async preview(source) {
          previews++;
          const scene = compileStudio(source);
          const png = Buffer.from("mock");
          const receipt = {
            recipe: await fingerprint(source), scene: await sceneDigest(scene),
            glb: hash(exportGLB(scene).bytes), image: hash(png),
          };
          return { png, receipt };
        },
        close() {
          closes++;
        },
      };
    },
  });
  assert.deepEqual([opens, previews, closes], [1, 2, 1]);
  assert.equal(answers[1].image, Buffer.from("mock").toString("base64"));
  assert.deepEqual(answers[1].results, answers[0].results);
});
