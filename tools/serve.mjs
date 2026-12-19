import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const paths = new Map([
  ["/", "examples/index.html"],
  ...["three.module.js", "three.core.js"].map((f) => ["/" + f, "node_modules/three/build/" + f]),
  ...["three.mjs", "resources.mjs", "motion.mjs"].map((f) => ["/viewer/" + f, "viewer/" + f]),
  ...["balance.mjs", "demo.mjs", "author.mjs", "style.css"].map((f) => ["/" + f, "examples/" + f]),
  ...[
    "animation.js",
    "joints.js",
    "motion-check.js",
    "events.js",
    "edit.js",
    "index.js",
    "scene.js",
    "glb-binary.js",
    "glb-import.js",
    "glb-export.js",
    "archive.js",
  ].map((f) => ["/dist/" + f, "dist/" + f]),
]);
const server = createServer(async (req, res) => {
  const file = paths.get(req.url);
  if (!file || req.method !== "GET") return res.writeHead(404).end();
  const type = file.endsWith(".html") ? "text/html" : file.endsWith(".css") ? "text/css" : "text/javascript";
  try {
    const bytes = await readFile(new URL("../" + file, import.meta.url));
    res.writeHead(200, {
      "Content-Type": type + "; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'self'; connect-src 'none'; object-src 'none'; frame-ancestors 'none'",
    });
    res.end(bytes);
  } catch {
    res.writeHead(500).end("Run npm run build first.");
  }
});
server.listen(Number(process.env.PORT ?? 4173), "127.0.0.1", () => {
  console.log("Foundry demo at http://127.0.0.1:" + server.address().port);
});
