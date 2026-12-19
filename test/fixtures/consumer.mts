// Copied to an empty consumer with only the packed library installed.
import { applyEdits, compileSampler, sceneDigest } from "@revinous/foundry";
import { balance, finishEdit } from "@revinous/foundry/examples/balance";
import { buildGeometry, modifyGeometry, inspectTopology, type Sculpt } from "@revinous/foundry/geometry";
import { createModeler, geometryAdapter, sceneAdapter } from "@revinous/foundry/modeling";
import { createViewport, sampleMotion } from "@revinous/foundry/viewer";
const part = buildGeometry({
  id: "blade",
  shape: {
    kind: "extrude",
    height: 1,
    profile: [
      [0, 0],
      [1, 0],
      [0, 1],
    ],
  },
});
modifyGeometry(part, [{ kind: "bend", radians: 0.1 }]);
const stroke: Sculpt = {
  kind: "sculpt", brush: "detail", strength: 0.1, seed: 3, spacing: 0.1,
  centers: [[0, 0, 0]], radius: 1, mirrorX: true,
};
inspectTopology(modifyGeometry(part, [stroke]));
geometryAdapter({ triangles: 5000 });
const scene = balance();
const base = await sceneDigest(scene);
const revised = await applyEdits(scene, finishEdit(scene, base, [0, 0.5, 0.3]));
const at = compileSampler(revised.scene, "rock");
sampleMotion(scene, scene.clips[0]!, at);
const client = createModeler({ directory: ".", assets: [], adapter: sceneAdapter() });
const result = await client.run(
  { capability: "resize", asset: "demo", operation: "test", target: "weight", base },
  scene,
);
declare const viewer: ReturnType<typeof createViewport>;
await viewer.replace(result.scene, result.receipt.manifest.snapshot, at(0));
viewer.show(at(500), { zoom: 1.2 });
// @ts-expect-error A component resize needs a base revision.
await client.run({ capability: "resize", asset: "demo", operation: "test", target: "weight", base: null });
