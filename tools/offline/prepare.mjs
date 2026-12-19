import { readFile, writeFile } from "node:fs/promises";
import { importGLB, sceneDigest } from "../../dist/index.js";
import { frame } from "./frame.mjs";

const { scene, report } = importGLB(await readFile(process.argv[2]));
const settings = JSON.parse(process.argv[3]);
const revision = await sceneDigest(scene);
if (settings.expectedRevision !== undefined && settings.expectedRevision !== revision)
  throw Error("Stale render revision");
delete settings.expectedRevision;
const clip = settings.clipIndex === -1 ? null : scene.clips[settings.clipIndex]?.id;
if (clip === undefined) throw Error("Unknown clip index");
delete settings.clipIndex;
const job = await frame(scene, revision, { ...settings, clip });
job.importReport = report.map(({ detail }) => detail);
await writeFile("frame.json", JSON.stringify(job), { flag: "wx" });
