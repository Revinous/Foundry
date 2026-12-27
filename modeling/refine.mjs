import { stat, mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  compileStudio,
  inspectStudio,
  proposeStudio,
  studioGuide,
  patchGuide,
  fingerprint,
} from "../dist/studio.js";
import { exportGLB } from "../dist/index.js";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const criteria = Object.freeze([
  "purpose",
  "connectivity",
  "physical",
  "functionality",
  "visual",
  "interaction",
  "animation",
  "completeness",
]);
function requireThat(ok, message) {
  if (!ok) throw Error(message);
}
// The application owns this private directory and authorization. A reservation without
// its immutable outcome might already have incurred usage. Never issue it again.
async function once(directory, key, task) {
  const folder = join(directory, key);
  try {
    await mkdir(folder, { mode: 0o700 });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    let text;
    try {
      text = await readFile(join(folder, "receipt.json"), "utf8");
    } catch {
      throw Error("Unconfirmed submission. Reconcile before resuming " + key);
    }
    const saved = JSON.parse(text);
    requireThat(
      saved.key === key && saved.hash === (await fingerprint(saved.result)),
      "Damaged studio receipt",
    );
    return saved.result;
  }
  const result = await task(key);
  const json = JSON.stringify({ key, hash: await fingerprint(result), result });
  await writeFile(join(folder, "pending.json"), json, { flag: "wx", mode: 0o600, flush: true });
  await rename(join(folder, "pending.json"), join(folder, "receipt.json"));
  return JSON.parse(json).result;
}
function checkReview(review, binding) {
  requireThat(
    review.binding === binding && typeof review.receipt === "string" && review.receipt.trim(),
    "Review is unbound",
  );
  requireThat(Number.isFinite(review.score) && review.score >= 0 && review.score <= 100, "Bad score");
  requireThat(typeof review.findings === "string" && review.findings.trim(), "Missing observations");
  for (const id of criteria) {
    const item = review.checks?.[id];
    if (item !== undefined)
      requireThat(
        ["pass", "fail", "unknown"].includes(item.status) &&
          typeof item.evidence === "string" &&
          item.evidence.trim(),
        "Unsubstantiated check " + id,
      );
  }
}
const passed = (r) => criteria.filter((k) => r.checks?.[k]?.status === "pass");
// Review is an independent, trusted host callback. A generator cannot award itself a pass.
export async function refineStudio(options) {
  const { brief, directory, operation, minimum = 80, signal } = options;
  requireThat(
    typeof brief === "string" &&
      brief.trim() &&
      typeof operation === "string" &&
      operation.trim() &&
      [80, 85].includes(minimum),
    "Invalid brief, operation or quality target",
  );
  const start = structuredClone(options.source),
    scope = structuredClone(options.scope);
  const renderer = options.render.identity;
  if (renderer !== undefined) requireThat(typeof renderer === "string" && renderer.trim(), "Invalid renderer identity");
  const instructions = scope.localParts?.length
    ? patchGuide + '\nFor an isolated shared finish you may also include "localMaterials" mapping an existing material ID to {"parts":["id"],"value":[complete new specification]}. Choose a proper subset of its current users in both parts and localParts. Do not change the original or reassign these parts.'
    : patchGuide;
  const run = await fingerprint({ ...(renderer ? { renderer } : {}), operation, brief, minimum, scope, start, guide: studioGuide, patchGuide: instructions });
  const history = [],
    seen = new Set(),
    receipts = new Set();
  async function assess(source, scene, edit) {
    const inspection = await inspectStudio(scene);
    const { bytes } = exportGLB(scene);
    const key = { run, source: await fingerprint(source), scene: inspection.digest, glb: sha(bytes) };
    signal?.throwIfAborted();
    const capture = await once(directory, await fingerprint({ ...key, stage: "capture" }), async () => {
      const frame = await options.render({
        bytes: bytes.slice(),
        inspection: structuredClone(inspection),
        signal,
      });
      requireThat(frame instanceof Uint8Array && frame.length > 0, "No visual evidence");
      return { png: Buffer.from(frame).toString("base64") };
    });
    const images = new Uint8Array(Buffer.from(capture.png, "base64"));
    const evidence = { imageSha256: sha(images), glbSha256: key.glb, renderer: renderer ?? null };
    const binding = await fingerprint({ ...key, images: evidence.imageSha256 });
    signal?.throwIfAborted();
    const review = await once(directory, binding, (id) =>
      options.review({
        brief,
        binding: id,
        images: images.slice(),
        evidence: { ...evidence },
        inspection: structuredClone(inspection),
        signal,
      }),
    );
    checkReview(review, binding);
    requireThat(!receipts.has(review.receipt), "Reused review receipt");
    receipts.add(review.receipt);
    const item = { ...key, binding, review, edit, evidence };
    history.push(item);
    seen.add(key.scene);
    return { source, inspection, images, item };
  }
  let best = await assess(start, compileStudio(start), null);
  const result = (reason) => ({
    reason,
    source: best.source,
    best: best.item,
    history,
    outstanding: criteria.filter((k) => !passed(best.item.review).includes(k)),
  });
  for (;;) {
    const prior = best.item.review;
    if (prior.score >= minimum && passed(prior).length === criteria.length) return result("accepted");
    signal?.throwIfAborted();
    const key = await fingerprint({ run, base: best.item.binding, history: history.map((h) => h.binding) });
    const reserved = await stat(join(directory, key)).catch((e) => {
      if (e.code !== "ENOENT") throw e;
    });
    if (!reserved && !(await options.admit(structuredClone(history)))) return result("paused");
    const draft = await once(directory, key, async (id) => {
      signal?.throwIfAborted();
      return {
        response: await options.propose({
          id,
          brief,
          source: structuredClone(best.source),
          scope: structuredClone(scope),
          images: best.images.slice(),
          evidence: { ...best.item.evidence },
          feedback: structuredClone(history),
          inspection: structuredClone(best.inspection),
          instructions: instructions + "\n" + studioGuide,
          signal,
        }),
      };
    });

    const { patch, receipt } = draft.response;
    requireThat(
      typeof receipt === "string" && receipt.trim() && !receipts.has(receipt),
      "Missing or reused proposal receipt",
    );
    receipts.add(receipt);
    const candidate = await proposeStudio(best.source, patch, { ...scope, source: best.item.source });
    if (seen.has(candidate.digest)) return result("repeated");
    const next = await assess(candidate.source, candidate.scene, receipt);
    const r = next.item.review;
    const preserved = passed(prior).every((k) => passed(r).includes(k));
    if (
      preserved &&
      r.score >= prior.score &&
      (r.score > prior.score || passed(r).length > passed(prior).length)
    )
      best = next;
  }
}
