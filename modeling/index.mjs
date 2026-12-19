import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createArchive, openArchive, parseScene, serializeScene } from "../dist/index.js";
import { fields, propose, requireThat } from "./scene.mjs";

export {refineStudio,criteria} from "./refine.mjs";
export { sceneAdapter, geometryAdapter } from "./scene.mjs";
export { mmcadAdapter, mmcadVersion } from "./mmcad.mjs";
const sha = (x) => createHash("sha256").update(x).digest("hex");
const id = (x) => typeof x === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(x);
const hex = (x) => typeof x === "string" && /^[0-9a-f]{64}$/.test(x);
const options = { flag: "wx", mode: 0o600, flush: true };
const contract = "foundry-model-1";

async function finish(folder, value) {
  await writeFile(join(folder, "pending.json"), JSON.stringify(value), options);
  await rename(join(folder, "pending.json"), join(folder, "outcome.json"));
}

async function readCommitted(folder, key) {
  let result;
  try {
    result = JSON.parse(await readFile(join(folder, "outcome.json"), "utf8"));
  } catch {
    throw new Error("Operation pending or outcome unknown. Reconcile before retrying.");
  }
  requireThat(result.key === key, "Operation ID already bound to another request");
  if (result.error) throw new Error(result.error);
  const { receipt } = result;
  const { contract, engine, version, operation, asset, capability, base, target, sourceHash } = receipt;
  requireThat(
    sha(
      JSON.stringify({ contract, engine, version, operation, asset, capability, base, target, sourceHash }),
    ) === key,
    "Corrupt operation binding",
  );
  const [snapshot, original, glb] = await Promise.all(
    ["scene.json", "source", "derived.glb"].map((f) => readFile(join(folder, f))),
  );
  requireThat(
    sha(snapshot) === receipt.manifest.snapshot &&
      sha(original) === sourceHash &&
      sourceHash === receipt.manifest.source.sha256 &&
      sha(glb) === receipt.manifest.derived.sha256,
    "Corrupt operation artifacts",
  );
  return {
    snapshot: snapshot.toString("utf8"),
    receipt,
    original,
    glb: new Uint8Array(glb.buffer, glb.byteOffset, glb.byteLength),
  };
}

async function replay(folder, key) {
  const { snapshot, receipt, glb } = await readCommitted(folder, key);
  return { scene: parseScene(snapshot), receipt, glb, replayed: true };
}

// Read a committed operation without loading its engine or granting execution.
export async function reopenModel(directory, operation) {
  requireThat(id(operation), "Invalid operation ID");
  const folder = join(resolve(directory), sha(operation));
  const request = await readFile(join(folder, "request.json"));
  requireThat(JSON.parse(request).operation === operation, "Wrong operation");
  const { snapshot, receipt, original, glb } = await readCommitted(folder, sha(request));
  const saved = await openArchive({ manifest: receipt.manifest, snapshot, original, glb });
  return { ...saved, receipt, glb };
}

// The host owns the directory and the allowlist. The request never contains a path or program.
export function createModeler({ directory, adapter, assets, enabled = adapter.capabilities, onActivity }) {
  const root = resolve(directory);
  const approved = new Map();
  for (const [key, a] of assets) {
    requireThat(id(key) && a.source instanceof Uint8Array && a.source.length, "Invalid asset");
    requireThat(adapter.capabilities.includes(a.capability), "Unsupported capability");
    requireThat(
      a.capability === "create" ? a.base === null && a.target === null : hex(a.base) && id(a.target),
      "Invalid binding",
    );
    const source = Buffer.from(a.source);
    approved.set(key, { capability: a.capability, base: a.base, target: a.target, source });
  }
  const allowed = new Set(enabled);
  const engine = { engine: adapter.name, version: adapter.version };
  const pending = new Map();
  async function run(request, current = null, { signal } = {}) {
    fields(request, ["operation", "asset", "capability", "base", "target"]);
    const { operation, asset, capability, base, target } = request;
    const grant = approved.get(asset);
    requireThat(
      id(operation) &&
        grant &&
        allowed.has(capability) &&
        grant.capability === capability &&
        grant.target === target &&
        grant.base === base,
      "Unapproved operation or disabled capability",
    );
    const snapshot = current === null ? null : serializeScene(current);
    requireThat((snapshot === null ? null : sha(snapshot)) === base, "Stale base revision");
    const binding = {
      contract,
      ...engine,
      operation,
      asset,
      capability,
      base,
      target,
      sourceHash: sha(grant.source),
    };
    const key = sha(JSON.stringify(binding));
    const folder = join(root, sha(operation));
    const previous = pending.get(operation);
    if (previous) {
      requireThat(previous.key === key, "Operation ID conflict");
      await previous.promise;
      return replay(folder, key);
    }
    // Optional local telemetry. An observer must never change a committed job's outcome.
    function notify(kind) {
      try {
        const result = onActivity?.({ operation, kind, atMs: performance.now() });
        Promise.resolve(result).catch(() => {});
      } catch {}
    }
    async function execute() {
      signal?.throwIfAborted();
      await mkdir(root, { recursive: true, mode: 0o700 });
      try {
        await mkdir(folder, { mode: 0o700 });
      } catch (e) {
        if (e.code === "EEXIST") return replay(folder, key);
        throw e;
      }
      await writeFile(join(folder, "request.json"), JSON.stringify(binding), options);
      await writeFile(join(folder, "source"), grant.source, options);
      notify("start");
      try {
        return await runClaimed();
      } finally {
        notify("finish");
      }
    }
    async function runClaimed() {
      let receipt, archive, scene;
      try {
        signal?.throwIfAborted();
        const start = performance.now();
        const result = await adapter.evaluate(Buffer.from(grant.source), {
          capability,
          scene: snapshot && parseScene(snapshot),
          target,
          signal,
        });
        signal?.throwIfAborted();
        scene = await propose(snapshot && parseScene(snapshot), base, target, result.scene);
        archive = await createArchive(scene, { ...engine, bytes: grant.source });
        signal?.throwIfAborted();
        receipt = {
          ...binding,
          wallMs: performance.now() - start,
          usage: result.usage ?? null,
          outputs: 1,
          materials: scene.materials.length,
          components: scene.nodes.filter((n) => n.meshId).length,
          preserved: base === null ? null : ["bindings", "transforms", "materials", "clips", "otherMeshes"],
          channels: scene.clips.flatMap((c) =>
            c.tracks.map((t) => [c.id, t.nodeId, t.channel, t.keys.length]),
          ),
          manifest: archive.manifest,
        };
      } catch (error) {
        const message = String(error?.message || "Modeling failed").slice(0, 512);
        await finish(folder, { key, error: message });
        throw new Error(message, { cause: error });
      }
      // Once persistence starts, an interrupted write stays pending. Never re-run an uncertain job.
      await writeFile(join(folder, "scene.json"), archive.snapshot, options);
      await writeFile(join(folder, "derived.glb"), archive.glb, options);
      await finish(folder, { key, receipt });
      return { scene: parseScene(archive.snapshot), glb: archive.glb, receipt, replayed: false };
    }
    const promise = execute();
    pending.set(operation, { key, promise });
    try {
      return await promise;
    } finally {
      pending.delete(operation);
    }
  }
  return { run };
}
