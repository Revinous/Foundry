// Private stdio adapter. Only the trusted host controls launch and supplies
// the entire ordered snapshot journal and fixed renderer configuration.
import { once } from "node:events";
import { serveBatches, limit } from "./runtime.mjs";

const args = process.argv.slice(2);
const film = args.at(-1) === "--film";
if (film) args.pop();
const [grant, mode, ...extra] = args;
if (grant !== "--allow-modeling" || (mode !== undefined && mode !== "--persistent") || extra.length)
  throw Error("Expected host authorization");
const persistent = mode === "--persistent";

// Bound framing before decoding. Drain an oversized line without accumulating
// it or treating its tail as another request. EOF never executes partial NDJSON.
async function* frames(input) {
  let parts = [],
    size = 0;
  for await (const chunk of input) {
    let start = 0;
    while (start < chunk.length) {
      const end = persistent ? chunk.indexOf(10, start) : -1;
      const bytes = chunk.subarray(start, end < 0 ? chunk.length : end);
      size += bytes.length;
      if (size <= limit) parts.push(bytes);
      if (end < 0) break;
      yield size <= limit ? Buffer.concat(parts, size) : null;
      parts = [];
      size = 0;
      start = end + 1;
    }
  }
  if (!persistent) yield size <= limit ? Buffer.concat(parts, size) : null;
}

await serveBatches(
  frames(process.stdin),
  async (answer) => {
    const data = JSON.stringify(answer) + (persistent ? "\n" : "");
    if (!process.stdout.write(data)) await once(process.stdout, "drain");
  },
  { persistent, film },
);
