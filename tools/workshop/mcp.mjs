// Developer entry point, stdio only. Trusted hosts supply the workspace and
// interpreter paths at launch. They are never taken from tool arguments.
import { isAbsolute } from "node:path";
import { once } from "node:events";
import { Session } from "./session.mjs";
import { createRenderer } from "./render.mjs";
import { workshop } from "./actions.mjs";

const args = process.argv.slice(2);
const allowModeling = args[0] === "--allow-modeling";
if (allowModeling) args.shift();
const film = args[0] === "--film";
if (film) args.shift();
let videoPixels;
if (args[0] === "--video-pixels") {
  args.shift();
  videoPixels = Number(args.shift());
  if (!film || !allowModeling || !Number.isSafeInteger(videoPixels) || videoPixels <= 0)
    throw Error("A video grant needs modeling, film and a positive pixel budget");
}
const cuda = args[0] === "--cuda";
if (cuda) args.shift();
const [database, previewPython, tracePython, traceCache] = args;
if (
  args.length > 4 ||
  (videoPixels && (!previewPython || previewPython === "-")) ||
  (cuda && !tracePython) ||
  !database ||
  !isAbsolute(database) ||
  (previewPython && previewPython !== "-" && !isAbsolute(previewPython)) ||
  !!tracePython !== !!traceCache ||
  (tracePython && (!isAbsolute(tracePython) || !isAbsolute(traceCache)))
) {
  throw Error("Expected absolute paths: <scratch.db> [preview-python|-] [trace-python private-cache]");
}
const session = new Session(database, { allowModeling });
const python = previewPython === "-" ? undefined : previewPython;
const renderer = await createRenderer({ python, tracePython, root: traceCache, cuda });
const api = workshop(session, renderer, [
  ...(film ? ["film"] : []),
  ...(python ? ["preview"] : []),
  ...(tracePython ? ["trace"] : []),
], { videoPixels });
let state = "new";

function fail(code, message) {
  return { error: { code, message } };
}
function readable(e) {
  const msg = String(e?.message ?? "Operation failed");
  if (/sqlite|stack size|[A-Za-z]:[\\/]|[\\/]\w+[\\/]|\n/i.test(msg))
    return "Local operation failed. Check the input and host configuration.";
  return msg.slice(0, 350);
}

async function dispatch({ method, params = {} }) {
  if (method === "ping") return { result: {} };
  if (method === "initialize" && state === "new") {
    if (typeof params?.protocolVersion !== "string") return fail(-32602, "Missing protocol version");
    state = "ready";
    return {
      result: {
        protocolVersion: ["2025-03-26", "2025-06-18", "2025-11-25"].includes(params.protocolVersion)
          ? params.protocolVersion
          : "2025-11-25",
        capabilities: { tools: {} },
        serverInfo: { name: "foundry-workshop", version: "0.1.0" },
        instructions: !allowModeling
          ? "Read-only draft. Call history first. Only the trusted host can grant modeling for a new session."
          : "Use discover with query program for the Creative SDK. Call history first. Use discover for techniques and examples. Every change requires the current head as base and a fresh request key. Retry identical arguments with the same key. Drafts never replace published work.",
      },
    };
  }
  if (state !== "active") return fail(-32600, "Initialize the session first");
  if (method === "tools/list") return { result: { tools: api.tools } };
  if (method !== "tools/call") return fail(-32601, "Unknown method");
  if (!api.tools.some((t) => t.name === params?.name))
    return fail(-32602, "Unknown or unavailable tool");
  try {
    const value = await api.call(params.name, params.arguments);
    const content = [{ type: "text", text: JSON.stringify(value.png ? value.receipt : value) }];
    if (value.png)
      content.push({ type: "image", mimeType: "image/png", data: value.png.toString("base64") });
    return { result: { content, isError: false } };
  } catch (err) {
    return { result: { content: [{ type: "text", text: readable(err) }], isError: true } };
  }
}

async function write(id, response) {
  const line = JSON.stringify({ jsonrpc: "2.0", id, ...response }) + "\n";
  if (!process.stdout.write(line)) await once(process.stdout, "drain");
}
async function handle(line) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return write(null, fail(-32700, "Invalid JSON"));
  }
  if (
    msg?.jsonrpc !== "2.0" ||
    typeof msg.method !== "string" ||
    ("id" in msg && typeof msg.id !== "string" && !Number.isSafeInteger(msg.id))
  )
    return write(null, fail(-32600, "Invalid request"));
  if (!("id" in msg)) {
    if (msg.method === "notifications/initialized" && state === "ready") state = "active";
    return;
  }
  return write(msg.id, await dispatch(msg));
}

try {
  // Limit framing before parsing. Keep only one pending call, including renders.
  let chunks = [],
    bytes = 0;
  for await (const buffer of process.stdin) {
    let pos = 0;
    while (pos < buffer.length) {
      const end = buffer.indexOf(10, pos);
      const slice = buffer.subarray(pos, end < 0 ? buffer.length : end);
      bytes += slice.length;
      if (bytes <= 5 * 1024 * 1024) chunks.push(slice);
      if (end < 0) break;
      if (bytes > 5 * 1024 * 1024) await write(null, fail(-32600, "Request too large"));
      else if (bytes) await handle(Buffer.concat(chunks).toString("utf8"));
      chunks = [];
      bytes = 0;
      pos = end + 1;
    }
  }
} finally {
  session.close();
  await renderer.close();
}
