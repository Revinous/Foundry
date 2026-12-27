import { readFile, writeFile } from "node:fs/promises";
import { compileSampler, importGLB, sceneDigest } from "../../dist/index.js";
import { frame } from "./frame.mjs";

import { inspectTopology } from "../../dist/geometry.js";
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
// Resolve the host's optical override here. Only numeric indices cross the USD boundary.
const media = new Map(Object.entries(JSON.parse(await readFile("scatter.json", "utf8"))));
if (media.size) {
  // Keep surface indices aligned with frame(), even when a hidden actor precedes a visible one.
  const pose = compileSampler(scene, clip)(settings.timeMs ?? 0);
  const nodes = scene.nodes.filter((n, i) => n.meshId && !pose.nodes[i].hidden);
  const bindings = new Set(scene.nodes.map(n => n.materialId));
  if ([...media.keys()].some(id => !bindings.has(id))) throw Error("Unknown scattering surface");
  job.pathsMM = nodes.map((node, i) => {
    if (!media.has(node.materialId)) return 0;
    const top = inspectTopology(scene.meshes.find(m => m.id === node.meshId));
    const part = job.parts[i];
    const surface = scene.materials.find(m => m.id === node.materialId);
    if ((surface.opacity ?? 1) !== 1 || top.boundaryEdges || top.nonManifoldEdges || top.inconsistentEdges || top.degenerateFaces ||
        part.anisotropy || part.metallic || part.transmission || part.clearcoat || part.baseColorPng || part.emission.some(Boolean))
      throw Error("Scattering requires a closed, plain dielectric surface");
    return media.get(node.materialId);
  });
}
job.importReport = report.map(({ detail }) => detail);
await writeFile("frame.json", JSON.stringify(job), { flag: "wx" });
