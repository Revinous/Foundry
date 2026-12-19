import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { mkdtemp, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { importGLB } from "../dist/index.js";
import { requireThat } from "./scene.mjs";

export const mmcadVersion = Object.freeze({
  version: "0.4.1",
  commit: "5285aff305ff97807f040987886af33ce59b3682",
  sha256: "73a950444194d6c66bed07bf073281ada34d5a719aa912aaa2102d49d4fe567e",
  cargoLock: "f89e7e816dd000cb056de92508570b42b9b43931cda6745f84922e9925dd4d90",
});
const worker = fileURLToPath(new URL("./worker.mjs", import.meta.url));
const sha = (b) => createHash("sha256").update(b).digest("hex");

function checkSource(bytes, limit) {
  requireThat(bytes.length > 0 && bytes.length <= limit, "Recipe size outside policy");
  const script = new TextDecoder("utf8", { fatal: true }).decode(bytes);
  requireThat(
    !/[\0`$;\\]|\.\.\/|:\/\/|\b(?:import|export|include|read|write|load|exec|shell)\b/i.test(script) &&
      !/"[^"\n]*[/:][^"\n]*"/.test(script),
    "External references and commands are unsupported",
  );
}

async function evaluate(wasm, source, limits, signal) {
  signal?.throwIfAborted();
  const scratch = await mkdtemp(join(tmpdir(), "foundry-"));
  try {
    signal?.throwIfAborted();
    return await new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        [
          process.allowedNodeEnvironmentFlags.has("--permission")
            ? "--permission"
            : "--experimental-permission",
          "--allow-fs-read=" + worker,
          "--no-addons",
          "--max-old-space-size=96",
          "--wasm-max-mem-pages=" + limits.memoryMiB * 16,
          worker,
          String(wasm.length),
          String(limits.outputBytes),
        ],
        { env: {}, cwd: scratch, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
      );
      let failure,
        length = 0,
        metadata = "";
      const chunks = [];
      function stop(reason) {
        failure ??= reason;
        child.kill("SIGKILL");
      }
      const timer = setTimeout(() => stop(new Error("Modeling deadline exceeded")), limits.timeoutMs);
      const abort = () => stop(new Error("Modeling aborted"));
      signal?.addEventListener("abort", abort, { once: true });
      child.on("error", (err) => {
        failure ??= err;
      });
      child.stdin.on("error", () => {
        failure ??= new Error("Worker input interrupted");
      });
      child.stdout.on("data", (data) => {
        length += data.length;
        if (length > limits.outputBytes) return stop(new Error("Output exceeds policy"));
        chunks.push(data);
      });
      child.stderr.setEncoding("utf8").on("data", (data) => {
        metadata = (metadata + data).slice(-4096);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        if (failure) return reject(failure);
        const line = metadata.split("\n").find((s) => s.startsWith("receipt "));
        if (!line) return reject(new Error("Worker stopped without acknowledgment"));
        try {
          const { error, usage, hash } = JSON.parse(line.slice(8));
          if (error || code !== 0) throw new Error(error || "Worker failed");
          const bytes = Buffer.concat(chunks);
          requireThat(length && sha(bytes) === hash, "Incomplete worker output");
          resolve({ scene: importGLB(bytes).scene, usage: { ...usage, ...mmcadVersion, hash, limits } });
        } catch (e) {
          reject(e);
        }
      });
      child.stdin.end(Buffer.concat([wasm, source]));
    });
  } finally {
    await rmdir(scratch);
  }
}

export function mmcadAdapter(
  bytes,
  { timeoutMs = 30000, memoryMiB = 256, sourceBytes = 256 * 1024, outputBytes = 32 * 1024 * 1024 } = {},
) {
  const wasm = Buffer.from(bytes);
  requireThat(sha(wasm) === mmcadVersion.sha256, "Unrecognized mmcad executable");
  const limits = Object.freeze({ timeoutMs, memoryMiB, sourceBytes, outputBytes });
  requireThat(
    Object.values(limits).every((n) => Number.isSafeInteger(n) && n > 0 && n <= 2147483647) &&
      memoryMiB <= 4096,
    "Invalid worker limits",
  );
  return {
    name: "mmcad-wasm",
    version: mmcadVersion.version,
    capabilities: ["create", "revise"],
    async evaluate(bytes, { signal } = {}) {
      requireThat(bytes instanceof Uint8Array && bytes.length <= sourceBytes, "Invalid recipe bytes");
      const source = Buffer.from(bytes);
      checkSource(source, sourceBytes);
      return evaluate(wasm, source, limits, signal);
    },
  };
}
