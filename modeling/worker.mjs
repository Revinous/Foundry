// Single-shot trusted bootstrap. Only the import-free Wasm guest evaluates recipe text.
import { createHash } from "node:crypto";
const start = performance.now();
function report(value) {
  process.stderr.write("receipt " + JSON.stringify(value) + "\n");
}
function run(wasm, recipe, limit) {
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length) throw Error("Runtime requires host imports");
  const e = new WebAssembly.Instance(module, {}).exports;
  const result = () => {
    const size = e.forma_result_len();
    const start = e.forma_result_ptr();
    if (e.forma_result_is_err()) {
      const detail = Buffer.from(e.memory.buffer, start, Math.min(size, 320)).toString("utf8");
      const kind = /invariant|manifold|intersect/i.test(detail) ? "Geometry" : "Recipe";
      throw Error(kind + ": " + detail);
    }
    if (size <= 0 || size > limit) throw Error("Result exceeds policy");
    return Buffer.from(e.memory.buffer, start, size);
  };
  const id = e.forma_session_new();
  const at = e.forma_alloc(recipe.length);
  new Uint8Array(e.memory.buffer, at, recipe.length).set(recipe);
  e.forma_session_eval(id, at, recipe.length, 0, 1);
  const obs = JSON.parse(result().toString("utf8"));
  if (obs.ok !== true) throw Error("Recipe: " + String(obs.text).slice(0, 320));
  // Pipe dialect, strict checks enabled, entire scene, no quantization.
  e.forma_session_export_opts(id, 0, 0, 0, 0, 0, 1, 0, 0);
  const glb = result();
  const hash = createHash("sha256").update(glb).digest("hex");
  const cpu = process.cpuUsage();
  const usage = {
    workerMs: performance.now() - start,
    cpuMs: (cpu.user + cpu.system) / 1000,
    peakRssKiB: process.resourceUsage().maxRSS,
    linearBytes: e.memory.buffer.byteLength,
    outputBytes: glb.length,
    node: process.version,
    v8: process.versions.v8,
    imports: 0,
    strict: true,
  };
  process.stdout.write(glb, () => report({ hash, usage }));
}
try {
  const chunks = [];
  for await (const part of process.stdin) chunks.push(part);
  const bytes = Buffer.concat(chunks),
    offset = Number(process.argv[2]);
  run(bytes.subarray(0, offset), bytes.subarray(offset), Number(process.argv[3]));
} catch (err) {
  process.exitCode = 1;
  report({ error: String(err.message).slice(0, 384) });
}
