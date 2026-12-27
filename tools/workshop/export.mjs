// Host only. Never expose a destination filename to the model.
import { filmDraft } from "./stage.mjs";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { exportGLB, sceneDigest, createProduction } from "../../dist/index.js";
import { rigidTimeline } from "./physics.mjs";
import { hash, Session } from "./session.mjs";

export async function exportDraft(session, revision, dest, physics) {
  const draft = await session.read(revision);
  if (dest.endsWith(".film.json") || dest.endsWith(".mp4") || dest.endsWith(".stage.json")) {
    const saved = await filmDraft(draft);
    if (!saved.film) throw Error("No film at this revision");
    const production = hash(JSON.stringify(saved.film));
    let data;
    if (dest.endsWith(".stage.json")) {
      if (!saved.assembly || physics !== undefined) throw Error("Expected a staged film and no extra arguments");
      data = Buffer.from(saved.assembly.save());
    } else if (dest.endsWith(".mp4")) {
      const { bytes, receipt } = session.movie(revision, physics);
      if (receipt.production !== production || receipt.scene !== saved.digest)
        throw Error("Movie does not match the saved production");
      data = bytes;
    } else {
      if (physics !== undefined) throw Error("Use only a destination for an editable film");
      data = Buffer.from((await createProduction(saved.scene)).save(saved.film.cut));
    }
    await writeFile(dest, data, { flag: "wx", mode: 0o600 });
    return { revision, scene: saved.digest, production, sha256: hash(data) };
  }
  const { scene, report } = physics ? rigidTimeline(draft.source, physics) : draft;
  const isGlb = dest.endsWith(".glb");
  if (!isGlb && (!dest.endsWith(".json") || physics))
    throw Error("Use .json for Studio source or .glb for a scene or timeline");
  const data = isGlb ? exportGLB(scene).bytes : Buffer.from(JSON.stringify(draft.source));
  await writeFile(dest, data, { flag: "wx", mode: 0o600 });
  return { revision, recipe: draft.recipe, scene: await sceneDigest(scene), sha256: hash(data), report };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [db, revision, file, spec] = process.argv.slice(2);
  if (!file || !Number.isSafeInteger(+revision) || +revision < 1)
    throw Error(
      "Usage: node tools/workshop/export.mjs draft.db revision output.glb|output.json|output.film.json|output.stage.json|output.mp4 [rigid-spec.json or movie width]",
    );
  const session = new Session(db);
  try {
    const physics = file.endsWith(".mp4") ? Number(spec) : spec ? JSON.parse(await readFile(spec, "utf8")) : undefined;
    console.log(JSON.stringify(await exportDraft(session, +revision, file, physics)));
  } finally {
    session.close();
  }
}
