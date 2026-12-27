import test from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { siteFile, sitePaths } from "../tools/playground-site.mjs";
import { finishChanges, sceneCode } from "../examples/playground.mjs";
import { applyEdits, authorMotion, compileSampler, exportGLB, importGLB, sceneDigest } from "../dist/index.js";
import { validateBytes } from "gltf-validator";

async function sample(key) {
  const raw = gunzipSync(await siteFile("models/" + key + ".glb.gz"));
  const { issues } = await validateBytes(raw);
  assert.equal(issues.numErrors + issues.numWarnings, 0);
  return importGLB(raw).scene;
}

// Execute only the generated code from these two checked-in fixtures.
async function replay(before, after) {
  const snippet = sceneCode(before, after, after.clips[0], 3000);
  const url = new URL("../dist/index.js", import.meta.url).href;
  const source = snippet.replace("@revinous/foundry", url);
  const entry = await import("data:text/javascript," + encodeURIComponent(source));
  const result = await entry.replay(before);
  assert.deepEqual(result.glb, exportGLB(after).bytes);
}

test("every generated Foundry runtime import resolves in the public site", async () => {
  const { preProcessFile } = await import("typescript");
  for (const path of sitePaths.filter(p => p.startsWith("dist/") && p.endsWith(".js"))) {
    const files = preProcessFile((await siteFile(path)).toString(), true, true).importedFiles;
    for (const { fileName } of files) {
      assert(fileName.startsWith("./"), path + " imports a nonlocal dependency " + fileName);
      const target = new URL(fileName, "https://local.invalid/" + path).pathname.slice(1);
      assert(sitePaths.includes(target), path + " needs " + target);
    }
  }
});

test("hosted gallery has explicit public files, local modules and attribution", async () => {
  const html = (await siteFile("index.html", true)).toString();
  assert.match(html, /data-start="fox"/);
  assert(!sitePaths.some(p => /(^\/|\.\.|node_modules|worker|offline|\.env|\.py$)/.test(p)));
  for (const path of sitePaths) assert((await siteFile(path)).length);
  assert.match((await siteFile("licenses.txt")).toString(), /three\.js authors/);
  await assert.rejects(siteFile("../package.json"));
});

test("fox finish changes detach the head from shared clay and replay from the original", async () => {
  const fox = await sample("fox");
  const head = scene => scene.nodes.find(n => n.id === "head");
  const body = scene => scene.nodes.find(n => n.id === "body");
  assert.equal(fox.meshes.length, 29);
  assert.equal(fox.materials.length, 7);
  assert.equal(head(fox).materialId, body(fox).materialId);
  const edits = finishChanges(fox, "head", { metallic: .56, roughness: .17, baseColor: [.5, .4, .2] });
  const next = (await applyEdits(fox, { base: await sceneDigest(fox), edits })).scene;
  assert.notEqual(head(next).materialId, body(next).materialId);
  assert.deepEqual(body(fox), body(next));
  assert.equal(finishChanges(next, "head", { metallic: .4 }).length, 1);
  await replay(fox, next);
});

test("sculpture has a working hinge, fixed plinth and replayable easing", async () => {
  const scene = await sample("kinetic");
  assert.equal(scene.meshes.length, 24);
  assert.equal(scene.materials.length, 11);
  const clip = scene.clips[0];
  assert.equal(clip.durationMs, 12000);
  const at = compileSampler(scene, clip.id);
  const matrix = (t, id) => at(t).nodes.find(n => n.id === id).worldMatrix;
  assert.notDeepEqual(matrix(3000, "counterweight"), matrix(9000, "counterweight"));
  assert.deepEqual(matrix(3000, "plinth"), matrix(9000, "plinth"));
  const { tracks, ...draft } = structuredClone(clip);
  draft.motion.joints[0].easing = "smootherstep";
  const edited = { ...scene, clips: [authorMotion(scene, draft)] };
  assert.notDeepEqual(edited.clips[0].tracks, tracks);
  await replay(scene, edited);
});
