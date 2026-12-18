import { check, identifier, record, sceneDigest, validateScene } from "./scene.js";
import type { Scene } from "./types.js";

type Table = "nodes" | "materials" | "meshes" | "clips";
export type Edit = {
  [K in Table]:
    | { readonly op: "add" | "replace"; readonly table: K; readonly value: Scene[K][number] }
    | { readonly op: "remove"; readonly table: K; readonly id: string };
}[Table];

export interface Transaction {
  readonly base: string;
  readonly edits: readonly Edit[];
}

export interface Revision {
  readonly scene: Scene;
  readonly digest: string;
  readonly parent: string;
}

export class ConflictError extends Error {
  constructor(readonly actual: string) {
    super("Scene changed. Reload before applying this transaction.");
    this.name = "ConflictError";
  }
}

/**
 * Pure proposal. Compare the host revision again when committing to durable storage.
 * Snapshot both inputs before the first async boundary to avoid a mixed revision.
 */
export async function applyEdits(scene: Scene, tx: Transaction): Promise<Revision> {
  const before = validateScene(structuredClone(scene));
  const request = record(structuredClone(tx), "transaction", ["base", "edits"]);
  check(typeof request.base === "string" && /^[0-9a-f]{64}$/.test(request.base), "base", "expected SHA-256");
  check(Array.isArray(request.edits) && request.edits.length > 0, "edits", "expected a nonempty batch");
  const parent = await sceneDigest(before);
  if (request.base !== parent) throw new ConflictError(parent);

  const entries = (rows: readonly { id: string }[]) => new Map<string, unknown>(rows.map(r => [r.id, r]));
  const tables = {
    nodes: entries(before.nodes), materials: entries(before.materials),
    clips: entries(before.clips), meshes: entries(before.meshes),
  };
  const touched = new Set<string>();
  for (const [i, raw] of request.edits.entries()) {
    const path = "edits[" + i + "]";
    const edit = record(raw, path, ["op", "table"], ["value", "id"]);
    const { op, table } = edit;
    check(op === "remove" || op === "replace" || op === "add", path, "unknown operation");
    check(typeof table === "string" && Object.hasOwn(tables, table), path, "unknown table");
    const rows = tables[table as Table];
    const removing = op === "remove";
    check(!Object.hasOwn(edit, removing ? "value" : "id"), path, "unexpected edit field");
    const id = identifier(removing ? edit.id : edit.value && (edit.value as { id: unknown }).id, path);
    const key = table + "/" + id;
    check(!touched.has(key), path, "multiple edits to " + key);
    touched.add(key);
    check(op === "add" ? !rows.has(id) : rows.has(id), path, "unexpected existence of " + key);
    if (removing) rows.delete(id);
    else rows.set(id, edit.value);
  }

  const next = validateScene({
    ...before,
    nodes: [...tables.nodes.values()], meshes: [...tables.meshes.values()],
    materials: [...tables.materials.values()], clips: [...tables.clips.values()],
  });
  const digest = await sceneDigest(next);
  check(digest !== parent, "transaction", "no content change");
  return { scene: next, digest, parent };
}
