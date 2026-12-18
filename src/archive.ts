import type { Scene } from "./types.js";
import { serializeScene, parseScene, check } from "./scene.js";
import { exportGLB } from "./glb-export.js";

export interface Source {
  engine: string;
  version: string;
  bytes: Uint8Array;
}

async function digest(input: Uint8Array) {
  const hash = await crypto.subtle.digest("SHA-256", Uint8Array.from(input));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

function canonicalManifest(value: unknown) {
  return JSON.stringify(value, (_, entry: unknown) =>
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(
          Object.keys(entry)
            .sort()
            .map((key) => [key, (entry as Record<string, unknown>)[key]]),
        )
      : entry,
  );
}

export async function createArchive(scene: Scene, source: Source) {
  const { engine, version } = source;
  check(engine.trim() && version.trim() && source.bytes.length, "source", "missing engine, version or bytes");
  const original = Uint8Array.from(source.bytes);
  const snapshot = serializeScene(scene);
  const { bytes, identities, report } = exportGLB(scene);
  const manifest = {
    format: "foundry-archive-1",
    source: { engine, version, sha256: await digest(original) },
    snapshot: await digest(new TextEncoder().encode(snapshot)),
    identities,
    derived: { format: "glb-2.0", sha256: await digest(bytes), report },
  };
  return { manifest, original, snapshot, glb: bytes };
}

export type Archive = Awaited<ReturnType<typeof createArchive>>;

/** Rebuild the manifest against the retained snapshot. Never promote a derivative. */
export async function openArchive(archive: Archive) {
  const { manifest, snapshot, original, glb } = archive;
  const expected = canonicalManifest(manifest);
  const scene = parseScene(snapshot);
  check(snapshot === serializeScene(scene), "snapshot", "noncanonical snapshot");
  const [actual, rebuilt] = await Promise.all([
    digest(glb),
    createArchive(scene, { ...manifest.source, bytes: original }),
  ]);
  check(
    actual === rebuilt.manifest.derived.sha256 && expected === canonicalManifest(rebuilt.manifest),
    "manifest",
    "archive mismatch",
  );
  return { scene, original: rebuilt.original, source: rebuilt.manifest.source };
}
