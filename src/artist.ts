import { check, record, identifier, canonicalJSON, sceneDigest } from "./scene.js";
import { compileStudio } from "./studio.js";
export const patchGuide = `Use the supplied photo and independent review to diagnose the most important unresolved physical or artistic defects. Preserve the original brief, all successful details, identities, animation, and the other components. Propose only changes needed. Return a JSON string containing {"parts":[complete replacement part rows],"materials":{"existingID":[complete replacement material specification]}}. Each array or map may be empty. No additions, removals, joint changes or duplicate edits. A shared material changes all its users. The following is the original authoring format for reference. Return only the patch in source.`;
export async function fingerprint(data: unknown) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalJSON(data)));
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join("");
}
export interface Approval {
  source: string;
  parts: readonly string[];
  materials: readonly string[];
}
export async function proposeStudio(original: unknown, patch: unknown, approval: Approval) {
  const source = structuredClone(original);
  const change = record(structuredClone(patch), "patch", ["parts", "materials"]);
  const base = compileStudio(source);
  const doc = record(source, "source", ["version", "materials", "parts", "joints"]);
  check((await fingerprint(source)) === approval.source, "patch", "stale source");
  const edits = new Map<string, unknown>();
  const materials = doc.materials as Record<string, unknown>;
  check(
    Array.isArray(change.parts) &&
      change.materials &&
      typeof change.materials === "object" &&
      !Array.isArray(change.materials),
    "patch",
    "invalid edits",
  );
  for (const part of change.parts) {
    check(Array.isArray(part), "patch", "expected part");
    const id = identifier(part[0], "id");
    check(approval.parts.includes(id) && !edits.has(id), "patch", "unauthorized or duplicate edit " + id);
    edits.set(id, part);
  }
  doc.parts = (doc.parts as unknown[][]).map((row) => {
    const id = row[0] as string;
    if (!edits.has(id)) return row;
    const next = edits.get(id) as unknown[];
    check(next[3] === row[3], id, "joint changed");
    edits.delete(id);
    return next;
  });
  check(!edits.size, "patch", "unknown part");
  for (const [id, m] of Object.entries(change.materials)) {
    check(
      Object.hasOwn(materials, id) && approval.materials.includes(id),
      "patch",
      "unknown or unauthorized finish " + id,
    );
    materials[id] = m;
  }
  const scene = compileStudio(source);
  const digest = await sceneDigest(scene);
  check(digest !== (await sceneDigest(base)), "patch", "no visible scene data changed");
  return { source, scene, digest, previous: approval.source, revision: await fingerprint(source) };
}
