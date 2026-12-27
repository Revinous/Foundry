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
  localParts?: readonly string[];
}
// Copy on write. A caller must explicitly grant local material bindings. It need
// not grant writes to the shared source. The patch cannot name a new resource.
function detach(
  input: unknown,
  original: unknown[][],
  rows: unknown[][],
  materials: Record<string, unknown>,
  global: object,
  approval: Approval,
) {
  check(input !== null && typeof input === "object" && !Array.isArray(input), "local", "expected map");
  for (const [key, item] of Object.entries(input)) {
    const edit = record(item, "local", ["parts", "value"]);
    check(
      Object.hasOwn(materials, key) && !Object.hasOwn(global, key),
      "local",
      "unknown or conflicting source",
    );
    check(Array.isArray(edit.parts) && edit.parts.length > 0, "local", "expected users");
    const ids = edit.parts.map((v) => identifier(v, "local")).sort();
    const users = original.filter((row) => row[1] === key);
    check(new Set(ids).size === ids.length && ids.length < users.length, "local", "need a proper subset");
    check(canonicalJSON(edit.value) !== canonicalJSON(materials[key]), "local", "unchanged finish");
    const stem = "local." + ids[0];
    let copy = stem;
    for (let i = 2; Object.hasOwn(materials, copy); i++) copy = stem + "." + i;
    for (const id of ids) {
      const row = rows.find((r) => r[0] === id);
      check(
        row &&
          row[1] === key &&
          users.some((r) => r[0] === id) &&
          approval.parts.includes(id) &&
          approval.localParts?.includes(id),
        "local",
        "unauthorized or rebound part",
      );
      row[1] = copy;
    }
    materials[copy] = edit.value;
  }
}

export async function proposeStudio(original: unknown, patch: unknown, approval: Approval) {
  const source = structuredClone(original);
  const change = record(structuredClone(patch), "patch", ["parts", "materials"], ["localMaterials"]);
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
  const originalRows = doc.parts as unknown[][];
  doc.parts = originalRows.map((row) => {
    const id = row[0] as string;
    if (!edits.has(id)) return [...row];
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
  if (Object.hasOwn(change, "localMaterials")) {
    detach(
      change.localMaterials,
      originalRows,
      doc.parts as unknown[][],
      materials,
      change.materials,
      approval,
    );
  }
  const scene = compileStudio(source);
  const digest = await sceneDigest(scene);
  check(digest !== (await sceneDigest(base)), "patch", "no visible scene data changed");
  return { source, scene, digest, previous: approval.source, revision: await fingerprint(source) };
}
