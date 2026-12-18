import { readFile } from "node:fs/promises";
import { importGLB, parseScene } from "../dist/index.js";
import { verify } from "./verify.mjs";

if (!process.argv[2]) throw new Error("Supply a GLB or Foundry scene JSON path.");
for (const path of process.argv.slice(2)) {
  const bytes = await readFile(path);
  const scene = path.endsWith(".json") ? parseScene(bytes.toString("utf8")) : importGLB(bytes).scene;
  console.log(path, (await verify(scene)).stats);
}
