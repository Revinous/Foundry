# Editable motion

## Try it in the inspector

1. Run `npm run demo`. With Balance open, choose **Motion**. Set the moving component to `hinge` and fixed support to `base`. The original clip stays available in the timeline.
2. Choose **Part selection**, set the upper limit to 0.25 radians and choose **Extra smooth**. The default keys for this trigger go from 0 to 0.22 radians over 900 ms. Apply the motion.
3. Select **arm**. The assembly rotates and holds. Select **base** or clear the selection to reverse it. Reduced motion suppresses automatic travel. Play and seek are manual previews of the outbound clip.
4. Reopen **Motion** to edit the active binding or add a separate clip. The form supports one new joint per clip. Use the API to create simultaneous joints. **Undo motion edit** restores the previous scene until another edit or load. Save GLB, reopen the file, select the new clip, and edit again.

## Authoring contract

`clip.motion` is optional. Version 1 defines an ordered array of joints with stable binding IDs, one per target node, and a list of stationary node IDs. New readers accept existing scenes. Older strict readers can reject the new field. Clips without this field retain the original sampling contract.

```js
import { authorMotion, applyEdits, sceneDigest, inspectMotion } from "@revinous/foundry"

const clip = authorMotion(scene, {
  id: "transfer", durationMs: 900, loop: false,
  motion: {
    version: 1, driver: "event", fixed: ["base"],
    joints: [{
      id: "lever", kind: "hinge", nodeId: "hinge", axis: [0, 0, 1],
      min: -0.25, max: 0.25, easing: "smootherstep",
      keys: [{timeMs: 0, value: 0}, {timeMs: 900, value: 0.22}]
    }]
  }
})
const revision = await applyEdits(scene, {
  base: await sceneDigest(scene), edits: [{op: "add", table: "clips", value: clip}]
})
const checks = inspectMotion(revision.scene, "transfer", {
  reference: scene,
  ground: {nodes: ["base"], y: 0, tolerance: 1e-6},
  pairs: [["weight", "base"]]
})
```

A rotor turns continuously about its pivot. Choose **Timeline**, then **Rotor**. The core API uses radians. For a complete revolution use limits from 0 to `2*Math.PI`, and linear keys from zero to that angle. Use negative limits and a negative final angle to reverse direction. The Studio recipe uses degrees instead, for example `{"kind":"rotor","easing":"linear","keys":[[0,0],[1,360]]}`. Use one direction, at most one turn between keys and an integral number of turns over the loop. Holds and eased motion are supported. The signed angle remains unwrapped in the editable recipe and inspection. Quaternion keys preserve direction in the exported animation.

Hinges rotate about the node pivot in radians within ±π. Sliders add metres to the rest translation. Both use a unit axis in the parent frame. A pivot edit affects all clips using the node. Changing a joint's rest rotation or translation may require rebaking its channels. Pass the new rest nodes with the affected clips omitted to `authorMotion` and replace affected rows together in one transaction. Undo by applying the previous rows against the current revision.

Each curve starts at zero, has strictly increasing times and reaches the declared duration. A `timeline` curve ends at its starting pose, with zero travel for a hinge or slider and a whole number of revolutions for a rotor. An `event` curve ends at its destination and must be non-looping. Neither a fixed support nor any ancestor may move. Limits reject illegal scalar keys. The compiler uses monotone interpolation, splits long rotations and approximates `smoothstep` or `smootherstep` with 32 linear subdivisions per segment. Playback, inspection and GLB use those same baked tracks. Foundry checks metadata against their values and times, allowing float32 quantization. For rotation keys only, the trigonometric bake can differ between JavaScript engines by up to four times Number.EPSILON in absolute value when both values also round to the same float32. This check leaves stored keys and the digest unchanged. Other GLB players can play the baked motion. The host supplies the event policy and reverse trip. Preserve the source archive for exact precision.

## Real host events

```js
import { createMotionPlayer } from "@revinous/foundry"
import { createModeler } from "@revinous/foundry/modeling"

const player = await createMotionPlayer(revision.scene, "transfer")
const modeler = createModeler({
  ...approvedModelingOptions,
  onActivity(event) {
    player.accept({ ...event, id: event.operation + "-" + event.kind, sequence: player.nextSequence })
  }
})
// Run an approved job with modeler.run(request). In the same process and clock domain,
// sample player.sample(performance.now()) to get the pose for each display frame.
```

The modeling adapter emits local activity after a new claim, then on settlement, including failure. A finish means activity ended. Read the modeling receipt for success. Replaying a completed operation emits neither event. This optional observer is best effort. Observer errors do not change job receipts. A process crash can interrupt notification. For durable workflows the host must persist event IDs, times and outcomes and reconcile interrupted operations.

Each stream uses monotone millisecond timestamps and contiguous sequence numbers starting at 1. `start` and `finish` share a unique operation ID. An early finish lets the outward leg complete. Overlapping operations hold the destination until the last finish. A new start during return reverses from the current position. `pause` and `resume` omit the operation and freeze or restart the stream clock. An exact duplicate returns false. Conflicts, gaps, unknown finishes and reused operations throw. Reconnect by supplying `player.checkpoint()` as the third argument to `createMotionPlayer`, then replay any missing events in order. Keep a common time base across processes. The checkpoint includes the scene digest, clip ID and full accepted event history. Storage grows with stream length. It belongs to the host and is excluded from the GLB. `assertReturned(atMs)` checks a completed trip on the stream.

## Measurement boundaries

`inspectMotion` reports signed local travel and the corresponding key times in radians or metres. It checks baked keys and midpoints. Monotone joint segments have extrema at endpoints within floating point precision. Reference checks compare fixed world transforms. A ground check requires stationary mesh bounds to touch the supplied plane within the supplied tolerance.

Specify mesh pairs explicitly. Continuous tests use relative swept world-axis-aligned boxes for translation-only chains. An enclosing sphere around a single root hinge can also prove separation from a stationary box or another bounded hinge. Touch counts as box overlap. Where a continuous test is unavailable, a sampled overlap is reported and a clean sample remains `unknown`. Box overlap is a reason to investigate. These checks do not certify triangle contact, physical stability or every possible pair. Inspection cost depends on sampled poses and the requested meshes. Keep it outside the frame loop.
