# Editable outdoor scenes

See the [environmental detail implementation runbook](ENVIRONMENT-DETAIL.md) for the planned live Canvas terrain, material, interaction and cinematic delivery work.

Source checkout · [Photographic workflow, sections 2 and 3](PHOTOGRAPHIC-PRODUCTION.md) · [Workshop setup](WORKSHOP.md#local-organic-authoring)

## Direct an environment

Open an organic Workshop session with an approved brief, reference lock and private database. The following calls use the `host` from the Workshop setup. The host owns file access, rendering and publication. Discovery and edits accept plain data.

```js
const catalog = await host.call("discover", {query:"clearingRadius"});
const first = await host.call("create", {
  id:"lake", builder:"environment", request:"lake-1", base:0,
  params:{detail:"production", seed:7163, view:"travel",
          treeDensity:1, maturity:.76, firShare:.39, wind:.245}
});
const opening = await host.call("parameters", {
  id:"lake", request:"lake-2", base:first.revision,
  params:{clearingX:-10, clearingDepth:17, clearingRadius:2.5}
});
const {film, world, receipt} = await host.bake("lake", opening.revision);
console.log(receipt.proof.ecology.stand);
```

Reuse the same request and inputs to recover a committed operation. After restarting, reopen the same database with the same context and call `inspect` with `{id:"lake", revision:1}`. Baking reconstructs that revision and checks its proof against the saved result. Retain the original film and world strings together. A builder change can prevent exact replay.

**Detail selection.** Omitting detail and all production-specific controls keeps the existing small examples. The explicit `preview` setting uses the same budget. Select `production` for a denser, independently authored scene. Supplying a production-specific control also enables it. An explicit preview combined with those controls is rejected. Preview and production can have different placements and geometry. Use production for both sides of a local edit comparison.

| Builder | Production controls and defaults | What changes |
| --- | --- | --- |
| environment | `treeDensity` 1 (0–1.5), `maturity` .76 and `firShare` .39 (0–1) | Recruitment probability before competition, mature versus young growth, fir versus spruce preference. A density of zero removes trees and retains low growth. |
| environment | `clearingX` 0 (−100–100 m), `clearingDepth` 0 (0–200 m), `clearingRadius` 0 (0–50 m) | Set all three together. Positive depth runs along −Z. Positive radius removes tree and juniper roots in the circle after competition. Branches from outside may overhang. |
| environment | `needles` "spray" or "fine" | Fine replaces near fans with folded shoots and alternating pinnae, keeps middle and distant canopies unchanged and separates tip transmission. |
| environment | `moss` 0 (0–1), `wetRoughness` .26 (.1–.6) | Positive coverage adds small-leaved brush, cushions on exposed stones and ground, plus damp litter. Roughness changes the wet gneiss finish. |
| environment | `cushion` 0 (0–1) with positive `moss` | Sample the highest overlapping rock or terrain triangle under each contour point. Embed the outer rim, reject large surface drops, and raise irregular three-ring moss cushions with separate buds. |
| environment | `canopy` 0 (0–1) | Vary the crown profile, widen needle clusters, use up to seven templates per middle and far species, and simplify the middle folds while preserving their footprint. Pair with fine needles. Existing stems and their transforms stay fixed. |
| environment and coast | `wetBand` .22 (.04–1 m) | Soil transition above still water and strand deposition. The coast also classifies wet rock by height. |
| coast | `fracture` .78 (0–1), `wrack` 1 (0–2) | Intersecting joints, dipping ledges and basalt outcrops. Wrack adjusts stranded kelp on the wet margin. |
| meadow | `bloom` .51 (0–1), `hedge` 1 (0–2) | Flower stage across bud, cupped bloom, open flower and seed head. Hedge density is independent of the rails. |

To inspect fine foreground detail on an existing production inlet, submit a parameter edit containing `{needles:"fine", moss:.8, wetRoughness:.19}`. In a separate edit, try `{sky:.84, haze:.00075, ripple:.42}` to raise the skylight, reduce atmospheric extinction and attenuate short ripples while keeping long waves. The lake controls cover skylight multipliers from .25 to 2, haze from .0001 to .01 per metre and ripple strength from .05 to 1. Changing ripple affects the water mesh samples and the relief scale together.

Discovery lists additional scalar controls, including solar angles and disc radius in degrees, cloud cover, exposure in EV, grade, wind and seed. The meadow also supports `posts` (2–35), `focusDistance` (.4–25 m), `density` and `flowers`. The shore views are `travel`, `wide`, `gust` and `bank`. Keep the same view, grade, seed, time, weather and trace settings when measuring a repair. Try a second view and relight separately.

## Read a stand receipt

The ground sampler measures the triangulated bank. World cells supply deterministic candidate IDs and random streams. Spacing depends on age and species. Candidates respond to exposure, water clearance, shelter, available substrate, drainage, disturbance, local shade and the treeline. A circular clearing removes plants after the spacing pass to preserve neighbours. Expanding the survey at the far boundary preserves the earlier cells.

`proof.ecology.stand` records accepted trees by layer, species and distance band, prototype count, field ranges and rejection reasons. The five histogram bins cover unit intervals for normalized fields, −π to π for aspect, 0–2 for slope and 0 to the treeline in metres for elevation and vertical water clearance. Limits clamp to the end bins. These statistics describe sampled dry candidates. Water clearance measures vertical elevation above still water. Horizontal distance to the shore, measured irradiance and hydraulic simulation remain open.

The two conifer species have two asymmetric variants each. Near, middle and far versions remain fixed through the shot. Near copies share a tapered leader, flared roots, bare limbs and folded sprays with a lighter foliage zone. Each zone rotates about the root in a common gust with a different lag. This approximates bending. Individual needles and continuous branch elasticity remain unresolved. The compact far version combines foliage and the leader. Distance selection uses authored depth bands rather than a screen error estimate over every reflection and shutter sample.

The first retained production lake study used a tree density of 1.46, maturity of .85 and fir share of .58. Its film and world hashes reproduced after the optional detail controls were added. An offline rebuild with the six suggested changes retained 1,273 trees and went from 516,181 to 726,035 stored triangles and 2,880,641 to 3,177,553 placed triangles. This check establishes placement counts and source compatibility. Judge the changed image separately.

The production inlet at the default seed placed 1,103 trees across 12 specimen variants and distance bands. Its scene stored 514,991 triangles and placed 2,786,743 before visibility tests. `proof.triangles` counts stored geometry once per mesh. The renderer receipt describes actual submission. These are development measurements, not minimum quality thresholds.

## Edit one mesh or every inheritor

The organic master accepts a mesh-local landmark binding. Shared geometry requires an explicit `scope`. A `prototype` edit updates all nodes referencing that mesh, including any distinct material bindings. A `placement` edit copies the mesh and its vertex samples on first write and redirects only the selected node. The current operation targets one mesh zone. To address the bark and the spray separately, select each zone's node. Workshop parameter edits regenerate the recipe, so keep a master edit as its own saved source.

The following source example exercises the same mechanism with a small animated surface and a second placement. Positions are in mesh coordinates. A locked landmark, ambiguous number of copies, duplicate fork ID or stale revision blocks the edit.

```js
import {createProduction} from "./dist/index.js";
import {patch} from "./examples/realism/patch.mjs";
import {createMaster, openMaster} from "./modeling/organic/master.mjs";

const asset = await patch();
const peer = structuredClone(asset.scene.nodes[0]);
peer.id = "other";
peer.transform.translation = [.63,0,0];
asset.scene.nodes.push(peer);
asset.cut.revision = (await createProduction(asset.scene)).revision;
const master = await createMaster(asset, {
  node:"sample", scope:"placement",
  origin:{type:"procedural", name:"two patches", restrictions:"local study"},
  landmarks:[{id:"center", at:[0,0,0], copies:2, locked:false}]
});
const changed = await master.edit(master.revision, {
  kind:"reshape", id:"center", delta:[0,0,.002], radius:.041
});
const reopened = await openMaster(await changed.save());
const {manifest} = await reopened.bake();
console.log(manifest.mesh, manifest.inheritors);
const original = await reopened.undo(reopened.revision);
const restored = await original.redo(original.revision);
```

Use `scope:"prototype"` to affect both patches. Inspect `manifest.inheritors`, material and component hashes, and deformation channels after baking. Undo to the initial state removes the placement fork. Save the full source archive for edits and animated replay. Its rest GLB omits animated caches. Linear refinement preserves the existing charts. General crease weighting, rig remapping, automatic landmark placement and a full interchangeable guide editor remain open.

## Focused checks

Run against the built development engine, from the repository root.

```powershell
node --test --test-concurrency=1 test/photographic-nature.test.mjs test/organic-master.test.mjs test/organic-workshop.test.mjs test/organic-meadow.test.mjs test/realism-environment.test.mjs test/realism-environment-audit.test.mjs
```

The checks exercise spacing, clearing, extension, repeated geometry in the numeric planner, local transforms and root motion, seasonal changes, Workshop rejection and replay, copy-on-write, archive reopening and undo. They do not establish native appearance, full-motion continuity, installed availability or artistic acceptance.
