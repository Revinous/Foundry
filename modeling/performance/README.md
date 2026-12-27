# Stage an adult prop transfer

This source module extends the [character generator](../character/README.md) and [rig solver](../../docs/RIGGING.md). Distances supplied by the host are in metres. Build TypeScript before running the examples.

```js
import { performance } from "./examples/realism/performance.mjs";
import { measurePerformance, retargetPerformance } from "./modeling/performance/index.mjs";

const take = await performance({ variant: "amber", fps: 12, durationMs: 2600 });
const witnesses = measurePerformance(take, { steps: 2 });
const saved = JSON.stringify(take.controls);
const actor = retargetPerformance(JSON.parse(saved), {
  variant: "cedar", height: 1.866, legRatio: .976, armRatio: 1.024,
  step: .25, platform: -.05, rise: .055
});
const comparison = measurePerformance(actor);
```

Use `node examples/realism/save.mjs performance ../carry` from the source root. For a separate hand camera pass `'{"view":"hands"}'` as the third argument after the output prefix. Supply the same controls and frame rate to compare the exact action from both views. The [offline render workflow](../../docs/REALISM.md) accepts the saved film and world sidecar. Keep the control document for rebaking.

The character stands on a moving deck, reaches for a lacquer vessel, closes five digits around the cylindrical side, takes a lateral step and places it on a second plinth. The free arm provides a countergesture. The transfer curve defines the prop during contact, with independent hand approach and release. Both ankles and wrists use two-bone targets. Distinct shoe roll, weighted sleeve and trouser meshes and joint compression correctives connect the poses. The shirt grows from the existing shoulder and neck rather than a second overlapping surface.

| Control | Meaning |
|---|---|
| height | Stature at rest. Hair, pose and bending affect the visible height. |
| legRatio, armRatio | Multipliers on scaled segment lengths. The torso compensates for leg length. Unreachable IK targets fail before export. |
| step, lift, rise | Horizontal travel between plinths, peak lift above the transfer path and difference in support heights. |
| platform | Signed amplitude of horizontal deck motion. Supports and the actor share a moving frame. |
| durationMs | Two seconds or longer. Extending the duration preserves the portrait's edit controls and holds its performance through the transfer. |
| variant, detail, face | Actor identity, preview or portrait definition, and character controls. Switching identities resets variant-specific facial settings. |
| gripStyle | `straight` preserves the original bake. `wrapped` adds wrist surfaces inside the turned cuffs, a shaped palm, five independent knuckle paths and flattened pads wrapping the vessel. The opposite hand relaxes through the countergesture. |
| drape | 0–1, default 0. Positive values increase limb tessellation, vary shoulder and waist folds, and scale asymmetric compression at elbows, hips and knees with solved bend. |
| weightShift | 0–1, default 0. Move the pelvis toward the planted shoe and counterrotate the chest. The prop, sole targets and support times remain fixed. |
| view | Wide figure or hands. Set fps, yaw, light and shutter independently. |

To inspect the lifted object, sample halfway through the take. The vessel starts to rise at 25% and is back on its support by 75%. For example, at 12 fps, frame 14 is mid-transfer in a 2,400 ms shot and still on the first plinth in a 4,800 ms shot.

```js
const wrapped = await performance({
  gripStyle:"wrapped", drape:1, weightShift:1,
  view:"hands", step:.255, lift:.12, durationMs:2400
});
const proof = measurePerformance(wrapped,{steps:2});
console.log(proof.samples,proof.mm,proof.violations);
```

Run `node --test --test-concurrency=1 test/photographic-performance.test.mjs test/organic-performance.test.mjs` from the project root. In addition to the clearance report, the wrapped-grip fixture requires all 14 intended skin and cuff joins to overlap at 41 poses. Each pad targets a different angle on the 64-sided prop. Compression and fabric folds are authored deformations, with no force solver.

The witness report probes authored contact boundaries, adaptive times during rapid travel and available camera center and shutter times. Pass the same shutter steps as the renderer. It measures support-relative foot slide, minimum sole clearance, pad-to-cylinder radial gaps and prop drift. Forbidden pairs use triangle intersections on the animated meshes. Reported residuals measure interpolated wrist and ankle positions against the intended targets in millimetres. The report records the worst time and first and last offending samples. Reopening the film alone does not restore solver controls.

Limits include sampled contact checks rather than continuous certification, one authored action, a prescribed prop size, rigid targets instead of friction or muscle simulation, and a level deck. This does not establish generalized walking, seating, arbitrary grasping, collision-free garments or independent photographic acceptance.
