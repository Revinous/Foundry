# Foundry physics pose baker

Use the workshop to drop a prop, see where a metal ball settles, pin the edge of a flag in a breeze, or drape a mesh over a support. Each bake creates a new editable Studio pose and leaves the previous revision available. The recipe keeps material assignments and unrelated joints. The GLB contains the chosen pose and any pre-existing animation elsewhere in the scene.

## Try it

1. Call `discover` with `{"query":"physics"}` to get three working recipe and simulation pairs. Use a separate empty scratch session per example.
2. Call `create` with the chosen recipe, base 0 and a fresh request ID.
3. With a preview renderer, call `simulate` to inspect motion without an edit. Keep the original revision fixed and change `spec.timeMs`. Once a pose works, call `bake` with the spec at the top level, plus the returned base revision and a fresh request ID.
4. Inspect the samples and preview the new revision. For a different time on the same trajectory, restore the original revision first. A bake from an already baked shape starts a new trajectory with the new rest geometry.

For the example ball, this read-only call previews its first rebound.

```json
{"revision":1,"spec":{"kind":"rigid","part":"ball","timeMs":128},"pitch":15}
```

The preview receipt includes the source revision, source scene and recipe fingerprints, the simulation settings, a numeric report and the rendered candidate's own identifiers. It spends no revision. The solver always starts at the specified revision, so request order does not affect the result. Long intervals cost more work per sample. For a saved pose, use the same settings with `bake` and the same starting revision as the base. This example captures a later settled pose.

```json
{"base":1,"request":"ball-drop","kind":"rigid","part":"ball","timeMs":500}
```

For the example flag, these settings lock the two left vertices while wind deflects the other edge.

```json
{"base":1,"request":"flag-wave","kind":"cloth","part":"flag","timeMs":150,"pins":[0,1],"wind":[3000,0,5500]}
```

The brass tile starts tilted 25° with zero angular velocity. Its first edge impact sets it spinning. Scrub the original at 113, 114, 180 and 500 ms to compare free fall, impact, rocking and rest. To save the rocking pose, call `bake` with the following arguments.

```json
{"base":1,"request":"tile-rock","kind":"rigid","part":"tile","timeMs":180,"velocity":[240,0,0],"spinZ":0}
```

## Contract

- The part and all named colliders must be unrigged. The baker refuses a target used by another part's Shrinkwrap operation. `colliders` selects up to 16 stationary spheres or unbeveled axis-aligned boxes in the same recipe. Other parts exert no force. The implicit `floor` defaults to Y = 0 mm. Gravity is −9810 mm/s² along Y.
- `rigid` moves a single body. `velocity` is the initial three-vector in mm/s. `bounce` is normal restitution from 0 to 1, default 0.35. Friction uses a coefficient of 0.2 and normal impact speeds at or below 50 mm/s produce no rebound. Omit `spinZ` for fixed-orientation translation of a sphere or unbeveled axis-aligned box against the floor and selected static shapes. This mode uses swept tests for thin obstacles. Supply `spinZ` for the floor-only tumbling mode below.
- `cloth` accepts a welded triangle mesh with distinct vertex indices for distinct particles. `pins` holds zero-based vertex indices at their original coordinates. `wind` adds a constant acceleration in mm/s². The solver uses position-based edge constraints and weaker cross-edge constraints. Collision applies at vertices. Increase resolution for curved obstacles. Triangles may clip between samples. There is no self-collision, aerodynamic pressure model or continuous fabric thickness.
- `timeMs` selects the pose from 0 through 10,000 milliseconds. Integration uses 4 ms steps and a fractional final step. For an exact match to a longer run's intermediate samples, use multiples of 4 ms from the same original pose. Unchanged poses are available through `simulate` in-process but a workspace write with no geometric change is refused.
- The report includes up to nine samples, with each center in mm and speed in mm/s. Cloth uses mean vertex position and maximum vertex speed. Rigid uses center position and translational speed. Contacts count solver contacts, including repeated support contact. Cloth reports maximum fractional final edge-length change. Rigid reports final velocity. Samples summarize the simulation and do not create animation tracks.

## Tumble an editable box

`spinZ` sets the initial angular velocity in degrees per second, positive from +X toward +Y. Zero enables contact torque. Both the samples and the final report include `angleZ` in degrees and `spinZ` in degrees per second. A positive-duration bake stores an ordinary `["box",center,size,0,[0,0,angleZ]]` row. Reopen and edit it like any other Studio box. Resume the same experiment by sampling the original revision and initial settings at a later time. Only the pose is saved in the Studio recipe.

- Use a uniform unbeveled box with only Z rotation, zero Z velocity and no named colliders. The Z coordinate stays constant. X and Y sides must each be 1–10,000 mm with a ratio no larger than 5:1 in either direction. The initial Z angle must be within ±1,000,000° and initial spin within ±7,200°/s.
- The solver advances free flight under constant gravity in 0.25 ms increments, at most 40,000 per request. It projects the lowest edge to the floor on overlap and applies coupled normal and friction impulses using the box's moment of inertia. A flat landing balances the friction torque across the face. A post-impact spin above 200 rad/s in magnitude aborts the request, limiting angular travel to 0.05 rad per increment.
- Contact is discrete. Impact timing and corrected heights are approximate, especially at high speed. Near rest the solver snaps to the nearest flat face when the angular gap in radians times the XY half-diagonal is below 0.025 mm and vertical speed plus rim speed is below 25 mm/s. Sliding can continue until friction stops it. There are no body pairs, non-floor obstacles, out-of-plane rotations or continuous impact guarantees in this mode.
- Export the baked revision as a static pose. The translation-only `rigidTimeline` refuses `spinZ`, including zero. Existing motion elsewhere in the model survives.

## Export a moving rigid body

`rigidTimeline(recipe, spec)` builds an editable Foundry Scene from the original resting recipe and a positive rigid simulation duration. The clip is an additional non-looping translation track targeting only the unrigged dynamic part. The static geometry stays at the original rest pose. Any earlier animation clips remain separate, so choose `report.clipId` in a player that defaults to the first animation.

```js
import { exportGLB } from "./dist/index.js";
import { physicsExamples, rigidTimeline } from "./tools/workshop/physics.mjs";

const [{recipe,spec}] = physicsExamples;
const {scene,report} = rigidTimeline(recipe,spec);
const {bytes} = exportGLB(scene);
console.log(report.clipId, report.keys, report.maxErrorMm, bytes.byteLength);
```

The solver records its integration steps and sub-step impacts, folding repeated stationary holds. The clip uses linear interpolation. It must agree with scrubbing at every whole millisecond within 0.125 mm, under both precise and float32 clocks. This bound applies to the sampled centers. It does not certify continuous-time error or force accuracy. A stationary target, unrepresentable timing or excessive sampled drift stops the export. Cloth is available as sampled poses only. Reimported GLB tracks can be edited directly. Keep the initial Studio recipe and physics spec to change the dynamics and run the solver again.

## Guardrails and verification

The compiler checks inputs and outputs. Time, velocity and wind components are bounded by the tool schema. Cloth admits at most 1024 vertices and 2048 triangles and budgets constraint and collision work before integration. Initial penetration, unresolved contacts, non-manifold cloth edges and final stretch or compression above 15% fail the operation. Use a shorter interval, fewer colliders or a simpler mesh if the work budget is exceeded.

Run `node --test --test-concurrency=1 test/workshop-physics.test.mjs test/workshop-dynamics.test.mjs` against the compiled Foundry modules. The checks cover discovery, restore and replay, invalid inputs, fast swept contacts, glancing impact, settling, cloth pinned in wind and a sheet draping over a sphere. Independent GLB validation and Three.js playback include a rebound clip beside an unchanged moving part, plus a fast-moving box hitting a thin wall. The round trip checks an edited translation key.

The tumble checks cover free spin, mirrored edge restitution, floor clearance, rest, reopening a saved workshop, request replay, editing the baked box and reproducing the GLB after restore. They stub the preview image and verify the actual exported geometry and existing sibling animation with the GLB validator, Foundry reimport and Three.js. These are mechanical tests of the local workshop. They do not grade artwork or qualify live SDK usage.
