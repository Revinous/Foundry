import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { createStudioRenderer } from "../tools/offline/studio.mjs";
import { createRenderer } from "../tools/workshop/render.mjs";
import { Session, hash } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";

const tracePython = process.env.FOUNDRY_CUDA_PYTHON;
const recipe = {
  version: 1,
  materials: { blue: ["#124ADA", 0, 0.55], brass: ["#CDA453", 0.6, 0.3] },
  parts: [
    ["body", "blue", ["box", [0, 28, 0], [40, 56, 20], 2]],
    ["arm", "brass", ["box", [31, 25, 0], [14, 40, 16], 2], "wave"],
  ],
  joints: [["wave", [31, 45, 0], [0, 0, 1], 2, 60]],
};

test("CUDA needs both host opt-in and a successful native probe", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "foundry-probe-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = { root, tracePython: join(root, "missing.exe") };
  const renderer = await createRenderer(config);
  t.after(() => renderer.close());
  assert.equal(renderer.cuda, false);
  await assert.rejects(renderer.trace(recipe, { device: "cuda" }), /CUDA tracer not configured/);
  await assert.rejects(renderer.trace(recipe, { device: "auto" }), /option device/);
  await assert.rejects(renderer.preview(recipe, { device: "cuda" }), /option/);
  await assert.rejects(createRenderer({ ...config, cuda: true }), /CUDA probe failed/);
  await assert.rejects(createRenderer({ ...config, cuda: 1 }), /Invalid CUDA/);
  await assert.rejects(createStudioRenderer({ gpu: { variant: "cuda_ad_rgb" } }), /Unverified/);
  assert.deepEqual(await readdir(root), []);
});

test("Workshop CUDA verifies OptiX passes, tracks a local edit and isolates scalar cache",
  { skip: !tracePython }, async (t) => {
    const root = await mkdtemp(join(tmpdir(), "foundry-cuda-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const renderer = await createRenderer({ root, tracePython, cuda: true });
    const session = new Session();
    t.after(async () => {
      session.close();
      await renderer.close();
    });
    const host = workshop(session, renderer);
    const settings = { size: 64, samples: 2 };
    const options = { ...settings, device: "cuda" };
    const props = host.tools.find((tool) => tool.name === "trace").inputSchema.properties;
    assert.deepEqual(props.device.enum, ["cpu", "cuda"]);
    const draft = await host.call("create", { base: 0, request: "start", recipe });
    const folder = (r) => join(root, r.renderer, r.glb);
    async function capture(state) {
      const { png, receipt: r } = await host.call("trace", options);
      assert.equal(r.backend, "mitsuba-cuda");
      assert.equal(r.device, "CUDA");
      assert.equal(r.gpu.variant, "cuda_ad_rgb");
      assert.match(r.renderer, /^mitsuba-cuda-v1-/);
      assert.equal(hash(png), r.image);
      assert.equal(r.revision, state.revision);
      assert.equal(r.scene, state.scene);
      assert.equal(r.recipe, state.recipe);
      const path = folder(r);
      const manifest = JSON.parse(await readFile(join(path, "visual.json")));
      assert.equal(hash(await readFile(join(path, "input.glb"))), r.glb);
      assert.equal(manifest.sha, r.image);
      assert.equal(manifest.frames.length, 6);
      for (const frame of manifest.frames) {
        const base = join(path, String(frame.index));
        const raw = await readFile(join(base, "receipt.json"));
        const evidence = JSON.parse(raw);
        assert.equal(hash(raw), frame.receipt);
        assert.equal(evidence.sourceSha256, r.glb);
        assert.deepEqual(evidence.gpu, r.gpu);
        for (const pass of ["beauty", "mask", "ids"]) {
          const log = await readFile(join(base, pass + ".log"), "utf8");
          assert.match(log, /"cuda_ad_rgb" variant/);
          assert.match(log, /OptiX ready/);
          assert.match(log, /Rendering finished/);
        }
      }
      return r;
    }
    const before = await capture(draft);
    const next = await host.call("edit", {
      base: 1, request: "red", id: "body", finish: ["#EF3018", 0, 0.55],
    });
    const after = await capture(next);
    assert.equal(before.renderer, after.renderer);
    assert.notEqual(before.glb, after.glb);
    assert.notEqual(before.image, after.image);
    // The first frame changes from blue to red while primary geometry is unchanged.
    async function balance(r) {
      const { data } = PNG.sync.read(await readFile(join(folder(r), "0", "beauty.png")));
      let delta = 0;
      for (let i = 0; i < data.length; i += 4) delta += data[i] - data[i + 2];
      return delta;
    }
    assert.ok(await balance(before) < 0 && await balance(after) > 0);
    const firstIds = (r) => readFile(join(folder(r), "0", "ids.png"));
    assert.deepEqual(await firstIds(before), await firstIds(after));
    const retry = { ...options, revision: 1 };
    assert.deepEqual((await host.call("trace", retry)).receipt, before);
    const cpu = (await host.call("trace", { ...settings, revision: 1 })).receipt;
    assert.equal(cpu.glb, before.glb);
    assert.equal(cpu.device, "CPU");
    assert.match(cpu.renderer, /^mitsuba-scalar-v1-/);
    assert.equal((await host.call("trace", { ...settings, revision: 1, device: "cpu" })).receipt.image, cpu.image);
    await writeFile(join(folder(before), "5", "ids.log"), "scalar_rgb");
    await assert.rejects(host.call("trace", retry), /CUDA execution evidence mismatch/);
    assert.equal(session.head(), 2);
    t.diagnostic(JSON.stringify({ before, after: after.image, editedGLB: after.glb, cpu: cpu.image }));
  });
