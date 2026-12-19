import { createServer } from "node:http";
import { siteFile, sitePaths } from "./playground-site.mjs";

const server = createServer(async (req, res) => {
  const file = req.url === "/" ? "index.html" : req.url.slice(1);
  if (!sitePaths.includes(file) || req.method !== "GET") return res.writeHead(404).end();
  const types = { html: "text/html", css: "text/css", svg: "image/svg+xml", txt: "text/plain", gz: "application/gzip" };
  try {
    const bytes = await siteFile(file);
    res.writeHead(200, {
      "Content-Type": (types[file.split(".").pop()] ?? "text/javascript") + "; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'",
    });
    res.end(bytes);
  } catch {
    res.writeHead(500).end("Run npm run build first.");
  }
});
server.listen(Number(process.env.PORT ?? 4173), "127.0.0.1", () => {
  console.log("Foundry demo at http://127.0.0.1:" + server.address().port);
});
