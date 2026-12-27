import { isAbsolute } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { Session, snapshot } from "./session.mjs";
import { createRenderer } from "./render.mjs";
import { workshop } from "./actions.mjs";

export const limit = 16 << 20;
const record = (value) => value && typeof value === "object" && !Array.isArray(value);

function parse(frame) {
  if (!frame || frame.length > limit) throw Error("Oversize batch");
  let request;
  try {
    request = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(frame), (_, value) => {
      // An overflowing number otherwise aliases null when comparing ordered JSON.
      if (typeof value === "number" && !Number.isFinite(value)) throw Error();
      return value;
    });
  } catch {
    throw Error("Invalid batch");
  }
  const { render, snapshots, calls } = request ?? {};
  if (!record(render) || !Array.isArray(snapshots) || !Array.isArray(calls))
    throw Error("Invalid batch");
  for (const [key, value] of Object.entries(render)) {
    if (key === "cuda" && typeof value === "boolean") continue;
    if (
      ["python", "tracePython", "root"].includes(key) &&
      (value === null || (typeof value === "string" && isAbsolute(value) && !value.includes("\0")))
    )
      continue;
    throw Error("Invalid renderer configuration");
  }
  if (render.tracePython && !render.root) throw Error("Missing trace cache");
  return request;
}

// Only attach a location to a dispatched operation. A failure seeding or
// rolling back the journal must never look like a correctable modeling error.
class OperationError extends Error {
  constructor(error, index, tool, args) {
    const message = String(error?.message ?? "");
    super(message);
    const issue = { index, tool, kind: "input" };
    const parts = args.parts ?? args.recipe?.parts;
    // Folded patches may be reported together after program expansion. Only
    // identify a submitted row when the compiler's first ID is unambiguous.
    const folded = /^Folded panels \["([A-Za-z0-9._-]+)"(?:,"[A-Za-z0-9._-]+")+\]$/.exec(message);
    const invalid = /^Invalid arguments\.(parts|joints)\[(\d+)\]$/.exec(message);
    if (Array.isArray(parts)) {
      const row = parts.findIndex((p) =>
        Array.isArray(p) && typeof p[0] === "string" &&
        (folded ? p[0] === folded[1] : message.startsWith(p[0] + ": ")),
      );
      if (row >= 0 && parts.filter((p) => p?.[0] === parts[row][0]).length === 1)
        issue.row = row;
      if (invalid?.[1] === "parts" && Number(invalid[2]) < parts.length)
        issue.row = Number(invalid[2]);
    }
    if (/receipt mismatch|identity mismatch|journal mismatch|sqlite|concurrent edit/i.test(message))
      issue.kind = "integrity";
    else if (["simulate", "preview", "trace", "dailies"].includes(tool)) issue.kind = "view";
    else if (["direct", "storyboard", "clearance"].includes(tool)) issue.kind = "motion";
    else if (folded || /solidify: thickness collapsed or face folded/.test(message)) {
      issue.kind = "geometry";
      this.message = "Folded patch. Use a regular 4 by 4 grid without pinched edges. Reduce thickness or use a loft.";
    } else if (invalid) {
      this.message = invalid[1] === "parts" ? "Expected an array for each part row" : "Expected a joint array";
      issue.kind = invalid[1] === "parts" ? "input" : "motion";
    } else if (/\bstack: /.test(message)) issue.kind = "modifier";
    else if (/^Program:/.test(message)) issue.kind = "program";
    else if (/material|finish/i.test(message)) issue.kind = "material";
    else if (/joint|track|keyframe|timeline/i.test(message)) issue.kind = "motion";
    else if (/unknown component|unbound part|duplicate|identifier/i.test(message)) issue.kind = "identity";
    else if (/shape|mesh|triangle|polygon|vertex|geometry|face|patch|coordinates/i.test(message))
      issue.kind = "geometry";
    else if (args.program) issue.kind = "program";
    this.issue = issue;
  }
}

async function run(session, api, { snapshots, calls }) {
  const tools = api.tools.map((t) => t.name);
  const results = [],
    added = [];
  let image;
  let size = 0;
  for (const { tool, arguments: args } of calls) {
    const entry = api.tools.find((t) => t.name === tool);
    if (!entry || !record(args) || Object.hasOwn(args, "base") || Object.hasOwn(args, "request"))
      throw Error("Invalid call");
    const base = session.head();
    const write = !entry.annotations.readOnlyHint;
    let data;
    try {
      data = await api.call(tool, write ? { ...args, base, request: "step-" + base } : args);
    } catch (error) {
      throw new OperationError(error, results.length, tool, args);
    }
    let result = data.png ? data.receipt : data;
    // The mediated client cannot call tools/list. Expose the installed schema
    // on demand without inviting the artist to populate host-owned fields.
    if (tool === "discover" && args.query?.startsWith("tool:")) {
      const name = args.query.slice(5);
      const target = api.tools.find((t) => t.name === name);
      if (!target) throw Error("Unavailable operation");
      const inputSchema = structuredClone(target.inputSchema);
      for (const key of ["base", "request"]) delete inputSchema.properties[key];
      inputSchema.required = (inputSchema.required ?? []).filter(
        (key) => !["base", "request"].includes(key),
      );
      result = { name, description: target.description, inputSchema };
    }
    if (data.png) {
      if (image) throw Error("Expected one image");
      image = data.png.toString("base64");
    }
    if (tool === "history") {
      for (const item of result.history)
        if (item.revision <= snapshots.length) item.operation = "snapshot";
    }
    if (write) {
      const { source, programs, film } = await session.read();
      const saved = snapshot(source, programs, film);
      size += Buffer.byteLength(JSON.stringify(saved));
      added.push(saved);
    }
    size += Buffer.byteLength(JSON.stringify(result));
    if (size > limit) throw Error("Oversize reply");
    results.push({ tool, result });
  }
  return { tools, added, results, image };
}

function rejection(err) {
  // Never forward raw exceptions, filenames or native renderer output.
  const message = String(err.message ?? "");
  const safe =
    /^[a-zA-Z0-9_.,:() +\-]{1,140}$/.test(message) &&
    !/sqlite|process|worker|traceback|stack|python|method|spawn|memory|module/i.test(message);
  const result = { rejected: safe ? message : "Check modeling inputs" };
  if (err instanceof OperationError) {
    result.issue = err.issue;
    if (!safe && err.issue.kind === "program")
      result.rejected = "Program failed. Check one repeat with literal values or use explicit Studio rows.";
    // "stack" also names a modeling primitive. Allow only its known constraints.
    const reason = message.split("stack: ").at(-1);
    if (err.issue.kind === "modifier" && [
      "unknown transform", "expected one value", "unknown modifier", "expected 1..64 operations",
      "expected operation", "one base and one flat modifier list required",
    ].includes(reason)) result.rejected = "Modifier list: " + reason;
  }
  return result;
}

// One invocation belongs to a single host grant. No journal is inferred from
// an earlier reply: even a retry after lost confirmation supplies its own base.
export async function serveBatches(frames, reply, { persistent, makeRenderer = createRenderer, film = false }) {
  const session = new Session(":memory:", { allowModeling: true });
  let config,
    renderer,
    api,
    batches = 0;
  try {
    for await (const frame of frames) {
      let answer,
        reused = 0,
        seeded = 0,
        mayRender = false;
      try {
        const request = parse(frame);
        config ??= Object.freeze(request.render);
        if (!isDeepStrictEqual(config, request.render)) throw Error("Renderer configuration changed");
        if (!renderer) {
          renderer = await makeRenderer(config);
          api = workshop(session, renderer, [
            ...(film ? ["film"] : []),
            ...(config.python ? ["preview"] : []),
            ...(config.tracePython ? ["trace"] : []),
          ]);
        }
        mayRender = request.calls.some((call) => ["preview", "trace", "simulate", "dailies"].includes(call?.tool));
        ({
          result: answer,
          reused,
          seeded,
        } = await session.withSnapshots(request.snapshots, () => run(session, api, request)));
      } catch (err) {
        // An unacknowledged scene may still be displayed after a bad receipt
        // or a late error. Discard that worker before accepting more requests.
        if (mayRender) {
          await renderer.close();
          renderer = api = undefined;
        }
        answer = rejection(err);
      }
      if (persistent) {
        answer.runtime = { pid: process.pid, batches: ++batches, reused, seeded, head: session.head() };
        if (!answer.rejected) {
          const head = session.history()[0];
          answer.runtime.recipe = head?.recipe ?? null;
          answer.runtime.scene = head?.scene ?? null;
        }
      }
      await reply(answer);
      if (!persistent) break;
    }
  } finally {
    try {
      await renderer?.close();
    } finally {
      session.close();
    }
  }
}
