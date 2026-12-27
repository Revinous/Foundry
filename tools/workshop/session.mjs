// One host-owned database per scratch scene. No model-controlled paths, SQL or publication.
import { filmDraft } from "./stage.mjs";
import { isDeepStrictEqual } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { compileStudio, fingerprint } from "../../dist/studio.js";
import { sceneDigest, createProduction } from "../../dist/index.js";
import { createHash } from "node:crypto";

export function hash(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

// Private journal envelope. The public compiler, GLB and artist recipe remain Studio v1.
export function snapshot(source, programs = [], film) {
  if (film) return {
    workshopSource: source, programs, film,
    checksum: hash(JSON.stringify([source, programs, film])),
  };
  if (!programs.length) return source;
  return {
    workshopSource: source,
    programs,
    checksum: hash(JSON.stringify([source, programs])),
  };
}
function unpack(value) {
  if (!Object.hasOwn(value, "workshopSource")) return { source: value, programs: [] };
  const { workshopSource: source, programs, film } = value;
  if (
    !Array.isArray(programs) ||
    (!programs.length && !film) ||
    value.checksum !== snapshot(source, programs, film).checksum
  )
    throw Error("Program journal mismatch");
  return { source, programs, film };
}

async function verifyFilm(scene, film, digest) {
  if (typeof film.brief !== "string" || !film.brief.trim() ||
      Object.keys(film).some(k => !["cut", "brief", "instances"].includes(k)))
    throw Error("Invalid film brief");
  const stage = await filmDraft({ scene, digest, film });
  (await createProduction(stage.scene)).compile(film.cut);
}

export class Session {
  #db;
  #latest;
  #canEdit;
  #scratch;
  get canEdit() {
    return this.#canEdit;
  }
  constructor(database = ":memory:", { allowModeling = database === ":memory:" } = {}) {
    this.#canEdit = allowModeling === true;
    this.#scratch = database === ":memory:";
    const db = (this.#db = new DatabaseSync(database, { readOnly: !this.#canEdit }));
    const appId = 0x464e4459;
    const existing = db.prepare("PRAGMA application_id").get().application_id;
    if (!this.#canEdit) {
      if (existing !== appId) {
        db.close();
        throw Error("Use a dedicated Foundry workspace");
      }
      return;
    }
    if (
      existing !== appId &&
      (existing !== 0 || db.prepare("SELECT name FROM sqlite_master LIMIT 1").get())
    ) {
      db.close();
      throw Error("Use a dedicated Foundry workspace");
    }
    db.exec(`
      PRAGMA application_id = ${appId};
      PRAGMA busy_timeout = 1500;
      CREATE TABLE IF NOT EXISTS drafts (
        revision INTEGER PRIMARY KEY,
        parent INTEGER NOT NULL,
        request TEXT NOT NULL UNIQUE,
        intent TEXT NOT NULL,
        source TEXT NOT NULL,
        recipe TEXT NOT NULL,
        scene TEXT NOT NULL,
        operation TEXT NOT NULL,
        result TEXT NOT NULL
      );
    `);
  }
  head() {
    return this.#db.prepare("SELECT coalesce(max(revision),0) AS rev FROM drafts").get().rev;
  }
  // Only the serial, private adapter can stage a whole request (including
  // awaits) in memory. Never hold a file-backed write lock across a tool call.
  async withSnapshots(snapshots, run) {
    if (!this.#scratch || !this.#canEdit) throw Error("Expected private scratch session");
    const db = this.#db;
    const previous = this.#latest;
    db.exec("SAVEPOINT batch");
    try {
      const head = this.head();
      const saved = db.prepare("SELECT source FROM drafts WHERE revision=?");
      let reused = 0;
      // A recipe fingerprint sorts keys. Reuse only exact ordered JSON from
      // revisions already compiled and verified in this private database.
      while (reused < Math.min(head, snapshots.length)) {
        if (saved.get(reused + 1).source !== JSON.stringify(snapshots[reused])) break;
        reused++;
      }
      if (reused < head) {
        db.prepare("DELETE FROM drafts WHERE revision > ?").run(reused);
        this.#latest = undefined;
      }
      for (let base = reused; base < snapshots.length; base++) {
        await this.apply(base ? "restore" : "create", { base, request: "seed-" + base }, () =>
          unpack(snapshots[base]),
        );
      }
      const result = await run();
      db.exec("RELEASE batch");
      return { result, reused, seeded: snapshots.length - reused };
    } catch (error) {
      db.exec("ROLLBACK TO batch; RELEASE batch");
      this.#latest = previous;
      throw error;
    }
  }
  history(before = this.head() + 1) {
    return this.#db
      .prepare(
        "SELECT revision,parent,operation,recipe,scene FROM drafts WHERE revision < ? ORDER BY revision DESC LIMIT 20",
      )
      .all(before);
  }
  async read(revision = this.head()) {
    if (!Number.isSafeInteger(revision) || revision <= 0) throw Error("Select a saved revision");
    const row = this.#db
      .prepare("SELECT revision,source,recipe,scene FROM drafts WHERE revision=?")
      .get(revision);
    if (!row) throw Error("Unknown revision");
    const { source, programs, film } = unpack(JSON.parse(row.source));
    if ((await fingerprint(source)) !== row.recipe) throw Error("Source receipt mismatch");
    const scene = this.#latest?.revision === revision ? this.#latest.scene : compileStudio(source);
    if ((await sceneDigest(scene)) !== row.scene) throw Error("Scene receipt mismatch");
    if (film) await verifyFilm(scene, film, row.scene);
    return {
      revision,
      ...(film ? { film } : {}),
      source,
      programs,
      scene: structuredClone(scene),
      digest: row.scene,
      recipe: row.recipe,
    };
  }
  #receipt(request, intent) {
    const saved = this.#db.prepare("SELECT intent,result FROM drafts WHERE request=?").get(request);
    if (!saved) return;
    if (saved.intent !== intent) throw Error("Request key already used for another operation");
    return { ...JSON.parse(saved.result), replayed: true };
  }
  async apply(operation, args, compute) {
    if (!this.#canEdit) throw Error("This session is read-only");
    const { base, request } = args;
    if (
      !Number.isSafeInteger(base) ||
      base < 0 ||
      typeof request !== "string" ||
      !/^[A-Za-z0-9_.-]{1,96}$/.test(request)
    )
      throw Error("Invalid base or request key");
    // Preserve dictionary order here: material order affects compiled bytes.
    const intent = hash(JSON.stringify([operation, args]));
    const replay = this.#receipt(request, intent);
    if (replay) return replay;
    if (base !== this.head()) throw Error("Stale head. Inspect history before editing.");
    const current = base ? await this.read(base) : null;
    if ((operation === "create") !== !current) throw Error("Create is only valid on an empty workspace");
    const {
      source,
      report = {},
      programs = current?.programs ?? [],
      parameterParts,
      film,
    } = await compute(current);
    const json = JSON.stringify(snapshot(source, programs, film));
    if (Buffer.byteLength(json) > 4 * 1024 * 1024) throw Error("Scratch recipe exceeds 4 MiB");
    const recipe = await fingerprint(source);
    const compiled = compileStudio(source);
    const reshape = operation === "direct" && args.edit?.op === "reshape";
    if (reshape) {
      // Only the exact requested shape fields and the scene binding may change.
      // Never let a planner widen the edit to materials, motion or sibling actors.
      if (!film || !current.film) throw Error("Missing film");
      const expected = structuredClone(current.source);
      const rows = new Map(expected.parts.map(row => [row[0], row]));
      for (const {id, shape} of args.edit.parts) {
        if (!rows.has(id)) throw Error("Unknown or duplicate source part: " + id);
        rows.get(id)[2] = shape;
        rows.delete(id);
      }
      const prior = structuredClone(current.film);
      prior.cut.revision = film.cut.revision;
      if (!isDeepStrictEqual(source, expected) || !isDeepStrictEqual(programs, current.programs) ||
          !isDeepStrictEqual(film, prior))
        throw Error("Reshape must preserve all other source and film fields");
    }
    if (current && operation !== "restore") {
      const target =
        operation === "edit" ? args.id : ["sculpt", "bake"].includes(operation) ? args.part : undefined;
      for (const [i, mesh] of current.scene.meshes.entries()) {
        const selected = reshape ? args.edit.parts.some(p => p.id === mesh.id)
          : parameterParts ? parameterParts.includes(mesh.id) : mesh.id === target;
        if (!selected && !isDeepStrictEqual(mesh, compiled.meshes[i]))
          throw Error("Unselected geometry would change: " + mesh.id);
      }
    }
    const scene = await sceneDigest(compiled);
    if (film) await verifyFilm(compiled, film, scene);
    if (operation === "direct" && !reshape) {
      if (!film || scene !== current.digest || recipe !== current.recipe)
        throw Error("Direction must preserve the source scene");
      if (isDeepStrictEqual(film, current.film)) throw Error("No timeline change");
    } else if (current && scene === current.digest && operation !== "restore")
      throw Error("No scene change. Nothing committed.");
    const revision = base + 1;
    const result = { revision, parent: base, recipe, scene, operation, report };
    if (film) result.production = hash(JSON.stringify(film));
    else if (current?.film) result.detachedFilmRevision = base;
    const db = this.#db;
    // A private batch may nest an edit. File-backed sessions still take
    // the same immediate write lock for compare and swap across processes.
    const rollback = this.#scratch ? "ROLLBACK TO draft; RELEASE draft" : "ROLLBACK";
    db.exec(this.#scratch ? "SAVEPOINT draft" : "BEGIN IMMEDIATE");
    try {
      const duplicate = this.#receipt(request, intent);
      if (duplicate) {
        db.exec(rollback);
        return duplicate;
      }
      if (this.head() !== base) throw Error("Concurrent edit. Inspect history before editing.");
      db.prepare("INSERT INTO drafts VALUES (?,?,?,?,?,?,?,?,?)").run(
        revision,
        base,
        request,
        intent,
        json,
        recipe,
        scene,
        operation,
        JSON.stringify(result),
      );
      db.exec(this.#scratch ? "RELEASE draft" : "COMMIT");
    } catch (err) {
      db.exec(rollback);
      throw err;
    }
    this.#latest = { revision, scene: compiled };
    return result;
  }
  // Rendering is host-authorized and never part of a speculative batch.
  // Reserve before encoding. A process crash leaves an explicit unresolved
  // claim rather than silently doing the same expensive work again.
  async deliver({ base, request, width }, pixelBudget, render) {
    if (!this.#canEdit || this.#scratch || !Number.isSafeInteger(pixelBudget) || pixelBudget <= 0)
      throw Error("Video delivery requires a host grant and durable workspace");
    const draft = await filmDraft(await this.read(base));
    if (!draft.film) throw Error("Create a film before export");
    const { cut } = draft.film;
    const frames = cut.shots.reduce((sum, shot) => sum + shot.frames, 0);
    const height = width * 9 / 16;
    if (![640, 1280, 1920].includes(width) || frames * width * height > pixelBudget)
      throw Error("Film exceeds approved frame pixels. Shorten it or reduce the resolution.");
    const production = hash(JSON.stringify(draft.film));
    const identity = { revision: base, production, scene: draft.digest, width, height, frames, fps: cut.fps };
    const intent = hash(JSON.stringify(identity));
    const db = this.#db;
    db.exec(`CREATE TABLE IF NOT EXISTS movies (
      request TEXT PRIMARY KEY, intent TEXT UNIQUE NOT NULL, revision INTEGER NOT NULL,
      width INTEGER NOT NULL, receipt TEXT, data BLOB)`);
    const saved = db.prepare("SELECT request,intent,receipt FROM movies WHERE request=? OR intent=?").all(request, intent);
    if (saved.length) {
      if (saved.length !== 1 || saved[0].intent !== intent || saved[0].request !== request)
        throw Error("Conflicting export. Reuse the original request for this revision and size.");
      if (!saved[0].receipt) throw Error("Unconfirmed export. Inspect the host job before retrying.");
      return { ...this.movie(base, width).receipt, replayed: true };
    }
    const reserve = db.prepare(`INSERT INTO movies(request,intent,revision,width)
      SELECT ?,?,?,? WHERE (SELECT max(revision) FROM drafts)=?`);
    if (reserve.run(request, intent, base, width, base).changes !== 1) throw Error("Stale export revision");
    let result;
    try {
      result = await render(draft, width);
      const expected = cut.shots.reduce((sum,s) => sum + (s.look ? s.frames : 0), 0);
      if (expected && (result.receipt.cinema?.backend !== "webgl2" ||
          result.receipt.cinema.frames !== expected || !result.receipt.device?.renderer))
        throw Error("Cinematic movie receipt mismatch");
      if (!Buffer.isBuffer(result.bytes) || result.bytes.toString("ascii", 4, 8) !== "ftyp" ||
          result.receipt.scene !== draft.digest || result.receipt.production !== production ||
          result.receipt.frames !== frames || result.receipt.width !== width ||
          result.receipt.height !== height || result.receipt.fps !== cut.fps ||
          result.receipt.sha256 !== hash(result.bytes)) throw Error("Movie receipt mismatch");
    } catch (error) {
      // Nothing was delivered. The worker has no filesystem destination.
      db.prepare("DELETE FROM movies WHERE request=? AND receipt IS NULL").run(request);
      throw error;
    }
    const receipt = { ...identity, bytes: result.bytes.length, sha256: result.receipt.sha256,
      ...(result.receipt.cinema ? {cinema:result.receipt.cinema,device:result.receipt.device} : {}) };
    const changed = db.prepare("UPDATE movies SET receipt=?, data=? WHERE request=? AND receipt IS NULL")
      .run(JSON.stringify(receipt), result.bytes, request);
    if (!changed.changes) throw Error("Lost video reservation");
    return receipt;
  }
  movie(revision, width) {
    const row = this.#db.prepare("SELECT receipt,data FROM movies WHERE revision=? AND width=?")
      .get(revision, width);
    if (!row?.receipt) throw Error("No confirmed video at this size");
    const receipt = JSON.parse(row.receipt);
    if (receipt.revision !== revision || receipt.width !== width || hash(row.data) !== receipt.sha256)
      throw Error("Corrupt movie receipt");
    return { receipt, bytes: Buffer.from(row.data) };
  }
  close() {
    this.#db.close();
  }
}
