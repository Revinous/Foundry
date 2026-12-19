// Optional qualification using an independently supplied, pinned mmcad module.
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyEdits } from "@revinous/foundry";
import { createModeler, mmcadAdapter } from "@revinous/foundry/modeling";
import { verify } from "./verify.mjs";

if (!process.argv[2]) throw new Error("Supply the pinned forma.wasm file.");
const wasm = await readFile(process.argv[2]);
const adapter = mmcadAdapter(wasm);
const directory = await mkdtemp(join(tmpdir(), "foundry-check-"));
function assembly(length) {
  return Buffer.from(
    [
      "units(m)",
      'Base = box(1,1,1) | mat("Steel",color=(0.5,0.5,0.5))',
      "Arm = box(" + length + ',1,1) | move(0,0,1) | mat("Copper",color=(0.9,0.4,0.1))',
    ].join("\n"),
  );
}
async function run(operation, source, scene = null, target = null, base = null) {
  const grant = { target, base, capability: scene ? "revise" : "create" };
  const assets = new Map([["assembly", { ...grant, source }]]);
  const request = { operation, asset: "assembly", ...grant };
  const submit = () => createModeler({ directory, adapter, assets }).run(request, scene);
  const result = await submit();
  const again = await submit();
  assert(again.replayed);
  assert.deepEqual(again.glb, result.glb);
  assert.equal(result.receipt.usage.imports, 0);
  assert.equal(result.receipt.usage.strict, true);
  return result;
}
try {
  const initial = await run("new", assembly(2));
  const repeated = await run("repeat", assembly(2));
  assert.deepEqual(initial.glb, repeated.glb);
  assert.equal(initial.receipt.usage.hash, repeated.receipt.usage.hash);
  const arm = initial.scene.nodes.find((n) => n.name === "Arm");
  const clip = {
    id: "travel",
    loop: true,
    durationMs: 2000,
    tracks: [
      {
        nodeId: arm.id,
        channel: "translation",
        interpolation: "linear",
        keys: [
          { timeMs: 0, value: [0, 0, 0] },
          { timeMs: 1000, value: [0, 0.2, 0] },
          { timeMs: 2000, value: [0, 0, 0] },
        ],
      },
    ],
  };
  const rigged = await applyEdits(initial.scene, {
    base: initial.receipt.manifest.snapshot,
    edits: [{ op: "add", table: "clips", value: clip }],
  });
  const revised = await run("longer", assembly(3), rigged.scene, arm.id, rigged.digest);
  for (const field of ["nodes", "materials", "clips"])
    assert.deepEqual(revised.scene[field], rigged.scene[field]);
  for (const [i, mesh] of revised.scene.meshes.entries()) {
    if (mesh.id === arm.meshId) assert.notDeepEqual(mesh.positions, rigged.scene.meshes[i].positions);
    else assert.deepEqual(mesh, rigged.scene.meshes[i]);
  }
  const { stats } = await verify(revised.scene);
  const invalid = Buffer.from("units(m)\ndef noise(t) = t\nN = box(1,1,1)");
  await assert.rejects(adapter.evaluate(invalid, {}), /Recipe: .*reserved/);
  for (const text of [
    'import("../asset")',
    'box(1,2,3); shell("anything")',
    'load("https://invalid.example")',
  ])
    await assert.rejects(adapter.evaluate(Buffer.from(text), {}), /External/);
  await assert.rejects(mmcadAdapter(wasm, { memoryMiB: 1 }).evaluate(assembly(2), {}), /memory|unreachable/i);
  await assert.rejects(mmcadAdapter(wasm, { outputBytes: 100 }).evaluate(assembly(2), {}), /policy/);
  await assert.rejects(mmcadAdapter(wasm, { timeoutMs: 1 }).evaluate(assembly(2), {}), /deadline/);
  const controller = new AbortController();
  const job = adapter.evaluate(assembly(2), { signal: controller.signal });
  const timer = setTimeout(() => controller.abort(), 5);
  try {
    await assert.rejects(job, /abort/i);
  } finally {
    clearTimeout(timer);
  }
  console.log({ engine: revised.receipt.usage, stats, replay: true, limits: true, cancellation: true });
} finally {
  await rm(directory, { recursive: true, force: true });
}
