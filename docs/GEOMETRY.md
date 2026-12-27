# Native geometry

Foundry creates indexed triangle meshes from plain data in a browser or Node.js. The `@revinous/foundry/geometry` module runs locally with no engine download. Lengths use metres. Angles in the API use radians. Y points up.

## Try it

Run `npm ci --ignore-scripts` and `npm run demo` in a checkout. Select **Iris**. The browser builds the sculpture from 24 mesh recipes, including lofted surfaces, swept blades and a beveled base. A hinge animates the blade assembly. This example starts without a GLB.

1. Select **Enamel blade 1** and choose **Shape**. Try Loop subdivision, 1.35 top scale and 30 degrees of twist. Apply the change and scrub the animation.
2. Use **Code** to copy the replay function. Pass in the original scene before the edits. The function uses the modifier list to reconstruct each changed mesh.
3. Return to Shape, choose **Reset values** and apply to clear the Shape settings. This keeps any subsequent sculpt strokes. **Reset model** resets the entire example. Edits in each gallery tab last until reload.
4. **Save GLB** preserves the resulting geometry, bindings and supported motion. Keep the design JSON and any modifier stacks separately for procedural editing. Importing a GLB starts from its baked mesh.

## Lattice editing

Open **Shape → Shape with a lattice** on an individual part. Pick a depth and one of the nine points. A diamond indicates an edited point. Enter offsets in millimetres. For a first edit, move the upper front corner sideways by about a tenth of the part's width. Try **Linear** subdivision if the mesh has too few vertices to show a smooth curve.

**Apply shape** evaluates all three layers of the cage together. It also checks for unsafe deformations. A rejected edit leaves the last valid revision on screen. **Reset point** clears the selected offset. **Reset values** clears the whole Shape form, preserving the sculpt strokes. The **Code** tab includes the cage in the replayable stack.

The geometry API uses metres and the [Studio recipe](STUDIO.md#rest-space-deformation-cages) uses millimetres. The interactive editor builds a cage for one mesh at a time. In code the same cage can span several parts with a common rest frame.

## Curved panels and wall thickness

The [Vesper example](../examples/vesper.mjs) shapes four independently animated wing panels. A 4 × 4 control net defines each bicubic surface. The same parameter coordinates place the edging, wires and stones on the curved surface. Changing the camber keeps these details attached.

```js
import { buildGeometry, modifyGeometry } from "@revinous/foundry/geometry";
const steps = [0, 1, 2, 3];
const rows = steps.map(y => steps.map(x =>
  [x * .01, y * .008, x === 1 || x === 2 ? y * .003 : 0]
));
const foil = buildGeometry({
  id: "foil", shape: { kind: "patch", rows, segments: [12, 16], thickness: .0004 }
});
const plate = modifyGeometry({
  id: "plate", positions: [0,0,0, .1,0,0, .1,.1,0, 0,.1,0], indices: [0,1,2, 0,2,3]
}, [{ kind: "solidify", thickness: .002, offset: 1 }]);
```

The patch interpolates the four corners. Interior points pull the surface, with curvature resolved by at least three intervals on each axis. Both examples use metres. Solidify offsets along averaged face normals. Set offset to 0 for symmetric thickness, 1 to keep the original back, or -1 to keep the original front. Open contours and holes get connecting walls. Both sides use the input UVs, and rims sample the adjacent edge. There is no separate rim UV chart.

Use welded open sheets with consistent winding. The operation rejects duplicate positions, disconnected vertex fans, closed components and local folds. It cannot guarantee clearance between distant sections of a folded sheet or an exact offset at sharp corners. Inspect the result, especially around bends.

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

A profile is one counterclockwise ring of [x, z] pairs in the two-dimensional profile plane. Sweeps and lofts require strictly convex sections. Extrusions also accept simple concave profiles with no holes or collinear turns. The tessellator clips ears to preserve openings and checks the entire inset for channel collapse. Omit the repeated closing point. Rims are capped. The sweep uses local cross-section coordinates.

| Shape | Inputs and behavior |
| --- | --- |
| extrude | `profile`, positive `height` and optional `bevel: { radius, segments }`. Both end rims are inset along the edge bisectors. Keep the radius smaller than half the narrowest local feature. A collapsed edge or overlapping rims fail. |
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

Boolean operands include spheres with radius, Y-axis cylinders with radius and height, axis-aligned boxes with full XYZ size, ellipsoids with XYZ radii and capsules with a radius and nonzero half-axis vector. Each has a center. Use `union`, `subtract`, `intersect` or `blend`. Resolution specifies cells across the longest extent of the seed and unions. A step that changes no sampled inside/outside classifications fails. Even a successful operation can lose details below the grid pitch. Compare several resolutions for critical dimensions. There is no exact CAD or arbitrary mesh Boolean guarantee.

## Organic shapes and brushes

Mochi uses a single continuous mesh for its ears, head and body. Two capsules blend into an ellipsoid. A capsule runs from `center - halfAxis` to `center + halfAxis` with a rounded cap at each end. Blend width controls a smooth minimum of the sampled fields. Ellipsoid distance is approximate, so measure the result if dimensions matter.

```js
import { buildGeometry, inspectTopology, modifyGeometry } from "@revinous/foundry/geometry";

const clay = buildGeometry({
  id: "bud",
  shape: {
    kind: "boolean", resolution: 24,
    seed: { kind: "ellipsoid", radii: [1, .64, .7], center: [0, 0, 0] },
    steps: [{
      op: "blend", width: .31,
      solid: { kind: "capsule", center: [.11, .77, 0], halfAxis: [.2, .5, 0], radius: .26 }
    }]
  }
});
const patch = { centers: [clay.positions.slice(0, 3)], radius: .16 };
const edited = modifyGeometry(clay, [
  { kind: "refine", ...patch },
  { kind: "sculpt", brush: "detail", strength: .12, seed: 81, spacing: .06, ...patch }
]);
console.log(inspectTopology(edited));
```

- A stroke supplies one or more local XYZ centers and a positive radius in metres. The strongest dab at each vertex determines its falloff. Optional `mirrorX` reflects centers around local X = 0. Strength is greater than zero and at most one.
- `inflate` and `carve` displace along the brush-scale surface normal. `smooth` moves toward the one-ring neighbor average. `pinch` pulls toward the closest dab. Grain uses `detail` with integer seed and positive lattice spacing. Strokes use spherical influence and can reach through thin surfaces of the same mesh.
- `refine` splits intersected triangles and stitches adjacent triangles at shared edge midpoints. Exact position matches move together, including coincident pieces within a mesh. UV indices stay separate. Local edits retain authored normals outside changed faces. Folded faces, misses and no-op strokes fail.
- `inspectTopology` distinguishes indexed vertex count from distinct positions. It counts open edges, edges with more than two uses, same-direction pairs and degenerate faces after matching exact positions. It cannot detect every non-manifold vertex, self-intersection or separation between shells.
- Keep the starting mesh and ordered strokes for replay. Shape settings run before strokes. Changing those settings can move the surface away from a recorded center. Undo the affected strokes first if necessary.

## Mesh edits

- Linear subdivision splits each triangle four ways per level. Loop subdivision also moves the original vertices and requires closed, consistently wound indexed edges. A UV seam or flat shading can make the index boundaries open. Use linear subdivision in those cases.
- Twist rotates around local Y. Bend curves local Y toward X. Taper scales X and Z from one at the mesh bottom to the requested positive factor at its top. The local origin and modifier order matter. The Playground applies subdivision, taper, bend, then twist. Each edit starts from the original mesh.
- Edits recalculate vertex normals. Existing UVs stay attached, with interpolated UVs at split edges. Newly generated solids have no authored texture coordinates. Existing textured parts can use modifiers. Replacing them with a recipe that drops their UVs fails.
- Construction checks finite output, triangle area after float32 conversion and directed edge pairing before optional flat shading. These checks cannot rule out global self-intersection, collisions, thin features or an artistically poor design.

### Protect a region while sculpting

Attach a `mask` to an individual sculpt stroke. The geometry API uses metres. This stroke protects the center of the brush and gradually increases its effect over the next 4 mm.

```js
const stroke = {
  kind: "sculpt", brush: "inflate", strength: 0.1,
  centers: [[0, 0, 0]], radius: 0.02,
  mask: { centers: [[0, 0, 0]], radius: 0.006, feather: 0.004 }
};
const edited = modifyGeometry(clay, [stroke]);
```

The equivalent Studio brush row for a stack or Workshop `edit` uses millimetres.

```json
["brush", "inflate", [[0, 0, 0]], 20, 0.1, {"centers": [[0, 0, 0]], "radius": 6, "feather": 4}]
```

- Provide one or more centers and a positive radius. Vertices inside any sphere stay put. Optional nonnegative `feather` controls the transition outside the protected area and defaults to zero. Set `invert` to true to restrict editing to this region instead. Overlapping spheres use the strongest protection once. Mirroring a brush leaves the mask in place so you can protect only one side.
- Masks evaluate incoming rest positions at each stroke, including newly refined vertices. They protect positions from displacement. They do not prevent subdivision or changes to adjacent face normals. Keep a little clearance near a strict boundary to account for float32 rounding. Exact positional seams share displacement and retain their separate UVs.
- Each mask center adds one sampling charge per vertex. Masks that prevent all movement trigger the usual no-op error. Keep the recipe to adjust or remove the mask later. GLB carries the evaluated geometry.

## Host integration

Use [geometryAdapter](MODELING.md) for source retention, exact target checks, stale-revision protection and replay. The direct functions are synchronous. Use approved, bounded inputs in a worker for expensive operations. The browser editor works on local data.

Optional `{ triangles, samples }` limits default to 250,000 triangles and 4,000,000 sample operations. The triangle budget spans all meshes in a design. Sampling limits apply to each Boolean grid including operand count and to deformation vertex visits per mesh. These are allocation and work guards. They do not bound total process memory or guarantee completion time. The engine rejects an oversized request without silently lowering quality.

### Fit a panel to another mesh

Use the directional Shrinkwrap modifier to seat a badge, inlay or armor plate on a curved host. Both meshes must be in the same local coordinate system. Keep the inputs and ordered operations for later adjustments.

```js
import { modifyGeometry } from "@revinous/foundry/geometry";

const badge = modifyGeometry(openPanel, [
  { kind: "subdivide", levels: 3, scheme: "linear" },
  { kind: "shrinkwrap", target: shell, direction: [0, 0, -1], distance: 0.05, offset: 0.0005 },
  { kind: "solidify", thickness: 0.0004, offset: 1 }
]);
```

Each vertex takes the first forward hit within the distance in metres on either face of the target. Positive clearance lifts against the ray. Negative clearance embeds. Increase the subdivision before projecting if chords cut through a curved host. The projection preserves UVs and topology and regenerates normals. The ray grid, target triangles and intersection candidates count toward the geometry budget. Any missed vertex, edge-on panel face or exhausted budget rejects the edit. Holes between rays, collisions and self-intersections still need inspection.
