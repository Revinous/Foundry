// Optional Windows qualification. Run with the pinned interpreter as the first argument.
import { strict as assert } from "node:assert";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStudioRenderer } from "../tools/offline/studio.mjs";
import { compileStudio } from "../dist/studio.js";
import { exportGLB } from "../dist/index.js";

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const python = process.argv[2];
if (!python) throw Error("Supply the qualified Python executable");
const root = await mkdtemp(join(tmpdir(), "trace-"));
try {
  const { bytes } = exportGLB(compileStudio({
    version: 1, materials: { clay: ["#b1452c", .85, .4, [], {anisotropy:.8}] },
    parts: [["vase", "clay", ["ellipsoid", [0, 40, 0], [20, 40, 20]]]], joints: []
  }));
  const previews = [];
  const render = await createStudioRenderer({
    python, root, size: 64, samples: 16,
    onProgress: ({index, samples, preview}) => {
      assert.equal(samples, 8);
      assert.equal(preview.toString("ascii", 1, 4), "PNG");
      previews.push(index);
    }
  });
  const sheet = await render({ bytes });
  assert.equal(sheet.readUInt32BE(16), 1800);
  assert.equal(sheet.readUInt32BE(20), 1200);
  assert.deepEqual(await render({ bytes }), sheet);
  assert.deepEqual(previews.sort(), [0, 1, 2, 3, 4, 5]);
  const id = createHash("sha256").update(bytes).digest("hex");
  const base = join(render.directory, id);
  const mask = join(base, "3", "ids.png");
  const original = await readFile(mask);
  const list = join(root, "selection.json");
  const report = join(root, "report.json");
  const measure = (...other) => execFileSync(python, [
    "-I", "-B", fileURLToPath(new URL("../tools/impact.py", import.meta.url)),
    base, list, report, ...other
  ], {stdio:"pipe"});
  await writeFile(list, '["vase"]');
  measure();
  const proof = JSON.parse(await readFile(report));
  assert.equal(proof.basis, id);
  assert.equal(proof.detail, createHash("sha256").update(await readFile(join(root, "report.png"))).digest("hex"));
  measure(base);
  assert(JSON.parse(await readFile(report)).frames.every(f =>
    f.visible[0] > 0 && f.matched && f.changed === 0 && f.anyDelta === 0));
  await writeFile(list, '["unknown"]');
  assert.throws(() => measure());
  await writeFile(list, '["vase"]');
  await writeFile(mask, "damaged");
  assert.throws(() => measure());
  await assert.rejects(render({bytes}), /Frame evidence mismatch/);
  await writeFile(mask, original);
  await writeFile(join(render.directory, id, "3", "beauty.png"), "damaged");
  await assert.rejects(render({bytes}), /Frame evidence mismatch/);
  assert.equal(previews.length, 6);
  console.log("PASS six previews, publication, cache reuse and damaged-frame refusal");
} finally {
  await rm(root, { recursive: true, force: true });
}
