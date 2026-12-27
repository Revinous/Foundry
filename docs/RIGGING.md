# Direct a rig

`compileRig(scene, spec)` takes a snapshot of a validated scene and a JSON rig specification. It can aim an arm at a moving prop, blend a second performance into a subset of nodes, or flex a surface as the arm bends. Keep both input documents for editing.

## Reach for a prop

In this example the scene has a one-second `carry` clip, a second `lift` clip and a shoulder → elbow → tip hierarchy. The end effector follows the origin of the prop. For a handle, put a child marker at the desired grip point and target that marker.

```js
import { compileRig, createProduction } from "@revinous/foundry";

export async function direct(scene) {
  const rig = compileRig(scene, {
    base: "carry",
    layers: [{
      clip: "lift", mask: ["prop"],
      weight: [{timeMs: 0, value: 0}, {timeMs: 1000, value: 0.5}]
    }],
    chains: [{
      root: "shoulder", middle: "elbow", tip: "tip", target: "prop",
      pole: [0, 5, 0], bend: [0, Math.PI / 2]
    }]
  });
  const frame = rig.sample(750);
  const blockers = rig.occluders(750, [0, 0, 5], "prop");
  const times = Array.from({length: 25}, (_, i) => i * 1000 / 24);
  const bake = rig.bake("reach", times);
  const production = await createProduction(bake.scene);
  return { contacts: frame.contacts, blockers, losses: bake.losses,
    project: production.save(production.start("reach", 24)) };
}
```

- **Layers** apply in order to the channels each clip authors. Weight 0 preserves the previous value. Weight 1 replaces it. Translation and scale blend linearly. Rotations follow the shorter quaternion arc. Scalar weights or linearly interpolated curves stay in [0,1]. Masks select exact node IDs. Layers must match the base duration. Visibility and any existing vertex cache come from the base. Base motion supports, their ancestors and authored joint bindings stay protected.
- **Constraints** evaluate after blending. Each two-bone solver uses a world-space pole and flexion limits in radians. Zero flexion is straight. Shoulder and elbow rotate without stretching. Chains require direct parent links, unit scale, zero pivots, nonzero segments and no dependencies between solvers. A singular pole picks a deterministic perpendicular. The residual `gap` in metres measures tip-to-target separation. A gap above 1e-8 sets `limited`. Contact does not attach the prop or simulate friction.
- **Sight lines** use two-sided triangle tests from the supplied eye to the target origin, skipping the target itself and hidden geometry. The result identifies intersecting meshes in scene order. This geometric probe ignores transparency, camera framing and partial visibility. An empty result alone cannot certify a visible performance.

## Bind and deform a surface

Add `deform` to the rig specification. This example uses a triangle with a blended middle vertex.

```js
const deform = [{
  nodeId: "sleeve",
  weights: [
    [{bone: "shoulder", weight: 1}],
    [{bone: "shoulder", weight: 0.35}, {bone: "elbow", weight: 0.65}],
    [{bone: "tip", weight: 1}]
  ],
  shapes: [{
    id: "fold", delta: [0,0,0, 0,0,0.02, 0,0,0],
    weight: [{timeMs: 0, value: 0}, {timeMs: 500, value: 1}]
  }]
}];
```

Shape deltas are packed XYZ displacements in metres, one triple per vertex in local space. Multiple shapes add before skinning. Each vertex's bone weights must be positive and sum to one. The solver derives the inverse bind mapping from the scene's rest transforms, applies linear blend skinning and converts positions back to mesh space. Supply shapes, weights or both. Each deformed mesh must have one owner and no competing base cache. Duplicate the mesh first to deform instances separately.

## Review and bake

Seek in any order with `sample(timeMs)`. Sampled positions are in `pose.meshSamples`. A bake appends a new clip to a copy, preserves the original clips and reports losses. Provide strictly increasing times from 0 through the duration, including all critical contact and transition frames. Looping playback wraps at the duration. Baking samples the actual endpoint before wrapping.

A baked clip retains visibility steps, sampled transforms and sampled positions. It loses editable layer, solver, bone and shape controls. Between keys, interpolation can miss contact, short gestures or reversals. Check the intended frame rate. Vertex storage scales with the number of affected vertices times sample count. Final delivery uses the scene and cut in a Foundry film project.

The executable fixture in `test/rig.test.mjs` covers a skinned sleeve, offset bind space, shape deformation, masked motion, an unreachable prop, contact at the elbow limit, a moving line of sight and a film round trip into Three.js geometry buffers.
