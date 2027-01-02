import test from "node:test";
import assert from "node:assert/strict";
import { validateBytes } from "gltf-validator";
import { applyEdits, exportGLB, importGLB, sceneDigest, validateScene } from "@revinous/foundry";
import { recalculateNormals, inspectTopology } from "@revinous/foundry/geometry";
import { compileStudio } from "@revinous/foundry/studio";
import { buildForm } from "../examples/forms.mjs";
import { finishChanges } from "../examples/playground.mjs";

const api = { compileStudio, recalculateNormals, validateScene };
const low = { height: 80, belly: 46, mouth: 20, flutes: 6, twist: -100, relief: 2 };
const high = { height: 240, belly: 105, mouth: 110, flutes: 18, twist: 100, relief: 20 };

for (const key of ["cobalt", "coral", "jade"]) {
  test(key + " preserves closed, editable parts through GLB", async () => {
    const original = buildForm(api, key);
    const { bytes } = exportGLB(original);
    assert.deepEqual(bytes, exportGLB(buildForm(api, key)).bytes);
    const { issues } = await validateBytes(bytes);
    assert.equal(issues.numErrors + issues.numWarnings, 0);
    const { scene } = importGLB(bytes);
    assert.deepEqual(scene.nodes, original.nodes);
    assert.deepEqual(scene.materials, original.materials);
    for (const [i, mesh] of scene.meshes.entries()) {
      assert.deepEqual(mesh.positions, original.meshes[i].positions);
      const t = inspectTopology(mesh);
      assert.equal(t.boundaryEdges + t.inconsistentEdges + t.nonManifoldEdges + t.degenerateFaces, 0);
    }
    const revision = await applyEdits(scene, {
      base: await sceneDigest(scene),
      edits: finishChanges(scene, "rim", { roughness: 0.5 }),
    });
    const finish = id => revision.scene.nodes.find(n => n.id === id).materialId;
    assert.equal(finish("collar"), "gilt");
    assert.equal(finish("band"), "gilt");
    assert.equal(revision.scene.materials.find(m => m.id === finish("rim")).roughness, 0.5);
    assert.deepEqual(revision.scene.meshes, scene.meshes);
  });

  test(key + " bounds even the shortest, deepest and most tightly twisted walls", () => {
    for (const values of [low, high, { ...high, height: 80, belly: 46, mouth: 20 }]) {
      const scene = buildForm(api, key, values);
      assert.deepEqual(scene.nodes.map(n => n.id), ["body", "rim", "foot", "band", "collar"]);
      assert(scene.meshes.reduce((n, m) => n + m.indices.length / 3, 0) < 51000);
      assert(scene.meshes.every(m => m.positions.every(v => Math.abs(v) < 0.27)));
    }
  });
}

test("every control changes the generated surface and rejects invalid values", () => {
  const body = values => buildForm(api, "cobalt", values).meshes[0].positions;
  const original = body({});
  for (const key of Object.keys(low)) {
    assert.notDeepEqual(body({ [key]: low[key] }), original);
    for (const v of [NaN, low[key] - 1, high[key] + 1, low[key] + 0.5]) {
      assert.throws(() => body({ [key]: v }), RangeError);
    }
  }
  assert.throws(() => buildForm(api, "unknown"), /Unknown vessel/);
});
