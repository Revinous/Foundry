# Native geometry

Foundry creates indexed triangle meshes from plain data in a browser or Node.js. The `@revinous/foundry/geometry` module runs locally with no engine download. Lengths use metres. Angles in the API use radians. Y points up.

## Try it

Run `npm ci --ignore-scripts` and `npm run demo` in a checkout. Select **Iris**. The browser builds the sculpture from 24 mesh recipes, including lofted surfaces, swept blades and a beveled base. A hinge animates the blade assembly. This example starts without a GLB.

1. Select **Enamel blade 1** and choose **Shape**. Try Loop subdivision, 1.35 top scale and 30 degrees of twist. Apply the change and scrub the animation.
2. Use **Code** to copy the replay function. Pass in the original scene before the edits. The function uses the modifier list to reconstruct each changed mesh.
3. Return to Shape, choose **Reset values** and apply to restore just this mesh. **Reset model** resets the entire example. Edits in each gallery tab last until reload.
4. **Save GLB** preserves the resulting geometry, bindings and supported motion. Keep the design JSON and any modifier stacks separately for procedural editing. Importing a GLB starts from its baked mesh.

## A first mesh

After building the checkout, run this as an ES module in its root.

```js
import { buildGeometry, modifyGeometry } from "@revinous/foundry/geometry";

const base = buildGeometry({
  id: "pedestal",
  shape: {
    kind: "extrude",
    profile: [[-.2, -.14], [.2, -.14], [.2, .14], [-.2, .14]],
    height: .32,
    bevel: { radius: .025, segments: 5 }
  }
});
const proposal = modifyGeometry(base, [
  { kind: "subdivide", levels: 1, scheme: "linear" },
  { kind: "taper", factor: .72 },
  { kind: "twist", radians: .32 }
]);
console.log(proposal.id, proposal.indices.length / 3);
```

Use a mesh ID in a node’s `meshId`. Give the node its material and transform as in the [scene contract](FORMAT.md). `buildDesign` accepts the same scene structure with a geometry recipe in place of each mesh. Optional recipe fields are `name`, `shading` (smooth by default, or flat) and an ordered list of `modifiers`. The functions return new data.

## Surface operations

A profile is one strictly convex ring of [x, z] pairs, counterclockwise in the two-dimensional profile plane. Omit the repeated closing point. Rims are capped. The sweep uses local cross-section coordinates.

| Shape | Inputs and behavior |
| --- | --- |
| extrude | `profile`, positive `height` and optional `bevel: { radius, segments }`. Both end rims are inset along the edge bisectors. A collapsed edge or overlapping rims fail. |
| loft | `sections: [{ y, profile }, ...]`. Supply increasing heights with matching point counts and corresponding corners. The engine connects points by index. |
| sweep | `profile`, a cubic Bézier `curve` of four XYZ points, `reference` for the first cross-section axis, `segments` and optional positive `endScale`. The frame follows the tangent with minimum rotation. Avoid stationary and reversing tangents. `bezierPoint(curve, t)` evaluates the path at 0 through 1. |
| boolean | `seed`, ordered `steps` and `resolution`. The engine combines signed fields on a lattice and triangulates the result with marching tetrahedra. |

```js
import { buildGeometry } from "@revinous/foundry/geometry";

const washer = buildGeometry({
  id: "washer",
  shape: {
    kind: "boolean", resolution: 40,
    seed: { kind: "cylinder", center: [0, 0, 0], radius: .08, height: .025 },
    steps: [{
      op: "subtract",
      solid: { kind: "cylinder", center: [0, 0, 0], radius: .025, height: .04 }
    }]
  }
});
console.log(washer.indices.length / 3);
```

Boolean operands are spheres with radius, Y-axis cylinders with radius and height, or axis-aligned boxes with full XYZ size. Each has a center. Use `union`, `subtract` or `intersect`. Resolution specifies cells across the longest extent of the seed and unions. A step that changes no sampled inside/outside classifications fails. Even a successful operation can lose details below the grid pitch. Compare several resolutions for critical dimensions. There is no exact CAD or arbitrary mesh Boolean guarantee.

## Mesh edits

- Linear subdivision splits each triangle four ways per level. Loop subdivision also moves the original vertices and requires closed, consistently wound indexed edges. A UV seam or flat shading can make the index boundaries open. Use linear subdivision in those cases.
- Twist rotates around local Y. Bend curves local Y toward X. Taper scales X and Z from one at the mesh bottom to the requested positive factor at its top. The local origin and modifier order matter. The Playground applies subdivision, taper, bend, then twist. Each edit starts from the original mesh.
- Edits recalculate vertex normals. Existing UVs stay attached, with interpolated UVs at split edges. Newly generated solids have no authored texture coordinates. Existing textured parts can use modifiers. Replacing them with a recipe that drops their UVs fails.
- Construction checks finite output, triangle area after float32 conversion and directed edge pairing before optional flat shading. These checks cannot rule out global self-intersection, collisions, thin features or an artistically poor design.

## Host integration

Use [geometryAdapter](MODELING.md) for source retention, exact target checks, stale-revision protection and replay. The direct functions are synchronous. Use approved, bounded inputs in a worker for expensive operations. The browser editor works on local data.

Optional `{ triangles, samples }` limits default to 250,000 triangles and 4,000,000 sample operations. The triangle budget spans all meshes in a design. Sampling limits apply to each Boolean grid including operand count and to deformation vertex visits per mesh. These are allocation and work guards. They do not bound total process memory or guarantee completion time. The engine rejects an oversized request without silently lowering quality.
