// Stage only the current private Studio model. The journal stores placements,
// never copies of the evaluated meshes, and the film stays bound to the bake.
import { createAssembly, compileSampler, sceneDigest } from "../../dist/index.js";

export function sourceBoundsM(scene) {
  const meshes = new Map(scene.meshes.map(m => [m.id,m.positions]));
  const min = [Infinity, Infinity, Infinity], max = min.map(() => -Infinity);
  const rest = compileSampler(scene, null)(0);
  for (const [i,node] of scene.nodes.entries()) {
    if (!node.meshId) continue;
    const m = rest.nodes[i].worldMatrix, p = meshes.get(node.meshId);
    for (let n = 0; n < p.length; n += 3) {
      for (let j = 0; j < 3; j++) {
        const x = m[j]*p[n] + m[j+4]*p[n+1] + m[j+8]*p[n+2] + m[j+12];
        min[j] = Math.min(min[j],x);
        max[j] = Math.max(max[j],x);
      }
    }
  }
  return { min, max };
}

export async function assemble(source, digest, instances) {
  if (!Array.isArray(instances) || !instances.length) throw Error("Provide model instances");
  // Keep the private film render inside the existing Studio part envelope.
  if (instances.length * source.nodes.filter(n => n.meshId).length > 512)
    throw Error("Film staging exceeds the Studio 512-part workspace");
  const animated = instances.some(row => row.clip === undefined ? source.clips.length : row.clip);
  const gates = instances.some(row => row.visibility?.length || row.travel?.length);
  return createAssembly({
    // Align visibility-only productions with createProduction's rest shot.
    ...(!animated && gates ? { durationMs:4000 } : {}),
    assets: [{ id: "model", provenance: "sha256:" + digest, source }],
    instances: instances.map(({clip = source.clips[0]?.id ?? null, ...row}) => {
      if (clip !== null && typeof clip !== "string") throw Error("Invalid clip");
      if (Object.hasOwn(row,"assetId")) throw Error("Stage uses the current model only");
      return { ...row, assetId: "model", ...(clip ? {clip} : {}) };
    }),
  });
}

export async function filmDraft(draft) {
  if (!draft.film || !Object.hasOwn(draft.film,"instances")) return draft;
  const assembly = await assemble(draft.scene, draft.digest, draft.film.instances);
  const scene = assembly.scene(), digest = await sceneDigest(scene);
  if (digest !== draft.film.cut.revision) throw Error("Stale stage");
  return { ...draft, scene, digest, assembly };
}
