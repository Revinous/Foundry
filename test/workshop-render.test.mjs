import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRenderer } from "../tools/workshop/render.mjs";
import { physicsExamples } from "../tools/workshop/physics.mjs";
import { Session, hash } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";

const python = process.env.FOUNDRY_PREVIEW_PYTHON;
const tracePython = process.env.FOUNDRY_TRACE_PYTHON;
const recipe = {
  version: 1,
  materials: { bronze: ["#CA8153", 0.7, 0.26], ink: ["#203854", 0.1, 0.7] },
  parts: [
    ["body", "ink", ["box", [0, 28, 0], [30, 56, 20], 2]],
    ["wing", "bronze", ["box", [25, 26, 0], [18, 40, 16], 2], "wave"],
  ],
  joints: [["wave", [25, 45, 0], [0, 0, 1], 2, 65]],
};

test("render options cannot specify paths, oversize jobs or isolate an absent part", async () => {
  const renderer = await createRenderer({ python: "unused" });
  for (const options of [
    { size: 4096 },
    { part: "other" },
    { isolated: true },
    { zoom: 0 },
    { timeMs: Infinity },
    { file: "abc" },
  ])
    await assert.rejects(renderer.preview(recipe, options), /option|component|Isolation/);
  for (const options of [
    { timeMs: 0 },
    { root: "abc" },
    { samples: 129 },
    { denoise: 1 },
    { bloom: -1 },
    { aperture: 0.2 },
    { lens: 7 },
    { lens: 35, focus: 2 },
    { samples: 1.5 },
    { light: 361 },
  ])
    await assert.rejects(renderer.trace(recipe, options), /option/);
  await assert.rejects(renderer.trace(recipe), /not configured/);
  await renderer.close();
  await assert.rejects(renderer.preview(recipe), /closed/);
});

test(
  "workshop WebGL renders motion, light, orbit and isolated views without changing revisions",
  { skip: !python },
  async (t) => {
    const session = new Session(),
      renderer = await createRenderer({ python });
    t.after(async () => {
      session.close();
      await renderer.close();
    });
    const host = workshop(session, renderer);
    const draft = await host.call("create", { base: 0, request: "start", recipe });
    async function preview(options) {
      const { png, receipt: r } = await host.call("preview", { size: 224, ...options });
      assert.equal(hash(png), r.image);
      assert.equal(r.scene, draft.scene);
      assert.equal(r.recipe, draft.recipe);
      assert.equal(r.revision, 1);
      assert.equal(r.width, 224);
      assert.match(r.device.version, /WebGL 2/);
      return r;
    }
    const snap = await preview({});
    t.diagnostic(JSON.stringify(snap.device));
    const moved = await preview({ timeMs: 500 });
    assert.equal(moved.poseMs, 500);
    const rotated = await preview({ yaw: 140 });
    const relit = await preview({ light: 120 });
    const isolated = await preview({ part: "wing", isolated: true });
    assert.ok(isolated.visiblePixels > 0);
    assert.ok(isolated.triangles < snap.triangles);
    const views = [snap, moved, rotated, relit, isolated];
    assert.equal(new Set(views.map((v) => v.image)).size, 5);
    assert.equal(new Set(views.map((v) => v.glb)).size, 1);
    assert.equal((await preview({})).image, snap.image);
    assert.equal(session.head(), 1);
  },
);

test(
  "a baked cloth pose can be viewed and compared with its unchanged parent",
  { skip: !python },
  async (t) => {
    const session = new Session(),
      renderer = await createRenderer({ python });
    t.after(async () => {
      session.close();
      await renderer.close();
    });
    const host = workshop(session, renderer);
    const cloth = physicsExamples.find((item) => item.spec.kind === "cloth");
    const rest = await host.call("create", { base: 0, request: "rest", recipe: cloth.recipe });
    const bake = await host.call("bake", { base: 1, request: "drape", ...cloth.spec });
    const before = await host.call("preview", { revision: 1, size: 256 });
    const after = await host.call("preview", { revision: 2, size: 256 });
    assert.equal(before.receipt.scene, rest.scene);
    assert.equal(after.receipt.scene, bake.scene);
    assert.notEqual(before.receipt.image, after.receipt.image);
    assert.notEqual(before.receipt.glb, after.receipt.glb);
    const isolated = await host.call("preview", { part: cloth.spec.part, isolated: true, size: 256 });
    assert.ok(isolated.receipt.visiblePixels > 0);
    t.diagnostic(
      JSON.stringify({
        before: before.receipt.image,
        after: after.receipt.image,
        isolatedPixels: isolated.receipt.visiblePixels,
        device: after.receipt.device.acceleration,
      }),
    );
  },
);

test(
  "registered Mitsuba CPU adapter verifies all six views and rejects corrupt cached pixels",
  { skip: !tracePython },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "foundry-ray-test-"));
    const session = new Session(),
      renderer = await createRenderer({ root, tracePython });
    t.after(async () => {
      session.close();
      await renderer.close();
      await rm(root, { recursive: true, force: true });
    });
    const host = workshop(session, renderer);
    const draft = await host.call("create", { base: 0, request: "start", recipe });
    const options = {
      size: 96,
      samples: 2,
      denoise: true,
      bloom: 0.1,
      lens: 35,
      aperture: 0.02,
      focus: 1,
    };
    const { png, receipt: r } = await host.call("trace", options);
    assert.equal(r.backend, "mitsuba-scalar");
    assert.equal(r.views, 6);
    assert.equal(r.scene, draft.scene);
    assert.equal(hash(png), r.image);
    assert.equal((await host.call("trace", options)).receipt.image, r.image);
    await writeFile(join(root, r.renderer, r.glb, "sheet.png"), "invalid");
    await assert.rejects(host.call("trace", options), /changed/);
    assert.equal(session.head(), 1);
    t.diagnostic(JSON.stringify({ renderer: r.renderer, image: r.image }));
  },
);
