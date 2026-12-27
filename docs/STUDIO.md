# Studio milestones

See the [rendering runbook](RENDERING.md) for high-fidelity review, artist attachments and replay.

Use the same public scene on both sides of every adapter. A model proposes data. Only the host may authorize changes to a specific revision. Keep editable source, reviewed snapshot and export separate. Refuse unsupported data before replacing a working scene.

| Phase | Deliverable | Evidence required |
| --- | --- | --- |
| M | Repair winding and duplicate vertices, refine long edges, simplify short edges, relax surfaces and combine volumes. Build the authoring interface in parallel. | Verify closures and signed volume, UV restrictions, face inversions, resource rejection and deterministic replay. Compare fresh fox and sculpture authors against the recorded Blender trials. |
| N | Editable procedural finishes with layered color, surface relief, transmission of opacity and emission through interchange. | Check distinct materials in the same view, preserve source decisions on reopen and reject unsupported channels. |
| O | Camera and lighting controls, shadows, environment and independent offline output. | Compare pixels and rendered motion at fixed poses. Separate software and hardware results. |
| P | Give the artist a structured scene language, component inspections, revision-bound edits and image feedback. | Use real model turns, replay saved data locally, reject invented targets and stale bases. |
| Q | Preserve the original brief through independent review and targeted corrections. | Bind each verdict to its candidate and evidence. Retain improvements, reject regressions and reopen without repeating requests. Record all eight checks independently of the weighted score. |
| R | Integrate through the opt-in host path. | Package and exercise saved and fresh work, failures, fallback and restart in the installed client. Keep the previous author available until parity is demonstrated. |

## Change one part of a shared finish

If several parts use the same paint, an authorized editor can detach selected users. For example, when a handle and a door both use enamel, this changes only the handle.

```js
const patch = {
  parts: [], materials: {},
  localMaterials: {
    enamel: { parts: ["handle"], value: ["#2f526e", 0.15, 0.32] }
  }
}
const result = await proposeStudio(source, patch, {
  source: await fingerprint(source),
  parts: ["handle"], localParts: ["handle"], materials: []
})
```

The selected part IDs must be granted in both lists and form a nonempty proper subset of the current users. The source finish cannot be replaced in the same patch. Keep the original binding in any simultaneous geometry edits. Foundry derives an available ID, keeps joint bindings intact and checks the existing material capacity. Save `result.source` to retain the new finish on reopen. Existing approvals grant no implicit local edits.

## Professional application horizon

Beyond the host migration, measure artist workflows. A first production asset must survive modeling, UV editing, rigging, animation, shading, lighting, rendering, export and revision without an irreversible workaround. Track multi-object editing, history, project files, instancing, custom tools, rig deformation, simulation, color management, GPU scaling, interoperability and recovery separately. A single benchmark cannot certify that scope.

## Authoring from an application

Install the local package and use `@revinous/foundry/studio`. Supply `studioGuide` to the selected author alongside the brief. Parse the response's source string as JSON. `compileStudio` turns that data into a validated scene in metres. The recipe stays in millimetres. Keep the recipe to retain editable sweeps, lofts, blended volumes and material layers. Downloading the evaluated GLB preserves geometry and supported appearance and motion, with no procedural recipe.

```ts
import { compileStudio, inspectStudio, fingerprint, proposeStudio } from "@revinous/foundry/studio";
const source = {
  version: 1, joints: [],
  materials: { alloy: ["#905541", 0.7, 0.28] },
  parts: [["fin", "alloy", ["loft", [[0,0,0,12,4],[48,8,0,5,2],[60,5,0,1,1]]]]],
};
const view = await inspectStudio(compileStudio(source));
const change = await proposeStudio(source, {
  parts: [], materials: { alloy: ["#a76640", 0.8, 0.22] },
}, { source: await fingerprint(source), parts: [], materials: ["alloy"] });
```

### Surface, motion and delivery controls

- Use `["#b8843f",0.98,0.37,[],{"anisotropy":0.8}]` for metal with directional reflections. The Studio compiler projects UVs for a positive strength. The viewer and offline tracer use their respective physically based shading models. The highlight responds to light and angle. A brush texture changes color independently.
- A material can use a fifth item after its fleck list. For example, `["#c46935",0,0.45,[],{"clearcoat":0.4,"clearcoatRoughness":0.3,"transmission":0.15,"emission":"#ff7722","emissionStrength":2}]` adds a glaze, optical transmission and warm emission. The viewport uses the physical material for layered finishes. Authored emission contributes to nearby surfaces in the separate [CPU renderer](OFFLINE.md).
- Studio extracts smooth fields with one vertex per crossing cell where possible. Ambiguous faces and disconnected inner corners fall back to the tetrahedral extractor for the whole field. The low-level boolean API defaults to tetrahedra and accepts `extraction: "net"`. Tube and loft radii interpolate monotonically between authored sections. Recompiling older Studio recipes can therefore change their mesh and digest. Keep the original master and revalidate any new derivative.
- A joint still accepts a swing angle, or an object such as `["carriage",[0,0,0],[1,0,0],4,{"kind":"slider","easing":"smootherstep","keys":[[0,0],[0.25,18],[0.6,18],[1,0]]}]`. The last field defines keys in cycle fractions and millimetres (degrees for hinges). Repeated values at different times hold position. All joints share a period and close at rest. No user code runs.

In Playground open a recipe JSON. Shape offers topology operations. Lighting exports an offline PNG with eight samples. This accumulates rasterized samples, with no path tracing, automatic light transport or subsurface scattering. Transparent surfaces use standard alpha blending. Evaluate complex overlapping transparent surfaces carefully.

In Node use `refineStudio` from the modeling entry point with a private empty directory per operation, a fixed original brief and a host-selected scope. Provide render, independent review, proposal and admission callbacks. Use a new operation when changing camera, renderer, policy or reviewer. Bind provider requests to the supplied IDs. A submitted operation missing an outcome needs manual reconciliation. Store the directory securely as it contains images and model changes. Preserve the base recipe. Replaying the same operation verifies stored outcomes and reapplies edits from the base. The application owns any write to the project and must check the head again.

Pass all eight checks with evidence and a minimum weighted score of 80 for professional or 85 for exceptional work. A missing check remains outstanding. The host establishes reviewer independence and evidence trust. Only admit a further edit when it is useful and authorized. A candidate cannot displace an earlier draft if it loses an existing pass or scores lower. The adapter returns a proposal for the host to approve, with the full review trail.

For a disposable station model, `compileStudio(recipe, density)` accepts a positive fraction up to 1. The default reproduces the master. Lower values change curve, fillet and field sampling before texture projection. Explicit mesh faces stay as authored. Check the resulting triangle count, contact, silhouette and appearance independently. Reject unsupported copies without replacing the master.

## Editable modeling in Studio v1

The dev.6 compiler understands a stack of operations on a single part. Keep the JSON recipe to edit the stack later. GLB delivers the evaluated geometry, material assignments and animation. It does not reconstruct the recipe from the triangles.

```js
import { compileStudio } from "@revinous/foundry/studio";
import { exportGLB } from "@revinous/foundry";

const hub = ["revolve", [0, 0, 0], [[3,0],[7,0],[8,1],[7,3],[3,3]], 64];
const fin = ["extrude", [0,0,0], [[-1,-2],[1,-2],[1,2],[-1,2]], 14, 0.3];
const array = ["stack", fin, [
  ["subdivide", 1, "linear"], ["taper", 0.4], ["twist", 32],
  ["rotate", -90, [0,0,0], [0,0,1]], ["translate", [7,1.5,0]],
  ["radial", 9, [0,0,0], [0,1,0]]
]];
const source = {
  version: 1, materials: { bronze: ["#c2834e",0.85,0.26] },
  parts: [["boss","bronze",hub,"rocker"],["vanes","bronze",array,"rocker"]],
  joints: [["rocker",[0,0,0],[0,1,0],4,36]]
};
const { bytes } = exportGLB(compileStudio(source));
```

- Draw the lathe profile counterclockwise in radius and height. Start and end on the axis to close the poles, or use an offset closed path for a hollow center. An extrusion accepts a single simple outline with inward corners. A sweep uses a convex cross-section, four Bézier controls, an initial reference axis and a final scale.
- The stack runs left to right. Deform along Y before rotating and placing the object. Linear subdivision adds resolution. Loop subdivision also rounds the silhouette. Use local refine and brush operations to adjust smaller regions. Brush radius and point coordinates are millimeters.
- Mirror, linear and radial copies share the part ID, finish and joint. These operations preserve winding and do not weld or boolean-union the copies. Use separate parts for independent interaction. Check intersections and clearance over the whole motion.
- The compiler rejects nested stacks, invalid strokes and excessive mesh growth. Stack limits are 64 operations per part, 250,000 triangles per evaluated part and four million work samples. The scene still has its own aggregate limit. A lower preview density can affect stroke coverage. Author and verify at full density.
- Use the exported studioGuide for exact array syntax. For standalone refineStudio integrations, authoring-guide changes alter the operation fingerprint. Reconcile open operations before upgrading their runtime. Reopen old operations with the original version.

### Local paint

The optional finish object accepts a `paint` array. Give a signed axis and then one or more strokes. Each stroke supplies color, diameter, opacity and a path. One point gives a dot. Overlapping segments in a single stroke share coverage. New strokes build opacity.

```js
const enamel = ["#163354", .25, .38, [], {
  paint: ["+z",
    ["#fff1bc", .035, .95, [[.16,.60],[.5,.84],[.84,.60]]],
    ["#f07443", .12, 1, [[.5,.38]]]
  ]
}];
```

Coordinates run from the lower left to the upper right in the selected view, normalized across the resting part. The diameter scales with the projection, so a round dab stretches on a long panel. A material used on multiple parts repeats per part. The dominant face normal selects affected triangles. The paint can reach several facing surfaces on a concave part. Other projections retain the base tile. Use separate materials to isolate small details.

The compiler bakes both halves into one portable PNG and writes the UVs to the mesh. Existing tile-only recipes keep their 40 mm mapping. A projected material fits its pattern and flecks across the part along with the strokes. Avoid changing the mapping on a shared finish unless every use should change.

### Curved shells

Use `["patch",rows,[uSegments,vSegments],thicknessMm]` for a bicubic sheet. Each of four rows contains four XYZ controls, in millimetres. Use `["solidify",thicknessMm,offset]` in a stack for an existing open mesh. Omit the offset for a centred wall. Read the [surface requirements and limitations](GEOMETRY.md#curved-panels-and-wall-thickness) before applying the operation to imported geometry.

### Rest-space deformation cages

A lattice gives a designer one control frame for multiple meshes. For example, curve a body and its trim together by applying the same operation to each in their common rest coordinates. Split long faces first so the curve has room to show. In Studio, cage bounds and control offsets are in millimetres. Each index runs from 0 to 2 along X, Y and Z.

```js
const cage = ["lattice", [-32, 0, -12], [32, 80, 12], [
  [[0, 2, 1], [-3, 0, 5]],
  [[1, 2, 1], [ 0, 0, 7]],
  [[2, 2, 1], [ 3, 0, 5]],
]];
const curve = shape => ["stack", shape, [["subdivide", 2, "linear"], cage]];
```

The geometry API uses `{kind: "lattice", min, max, offsets}` with lengths in metres. Quadratic Bernstein weights blend the offsets. Omitted controls are stationary and points outside follow the displacement at the closest cage boundary. Control points influence the surface, so interior points usually move less than the corresponding handle. A cage can be reused across separate finishes and joints without merging their meshes. Existing UV indices stay separate.

The compiler rejects duplicate controls, invalid dimensions, cages whose derivative bounds cannot exclude collapse, and faces that turn over. The conservative derivative check can reject a valid deformation. Split a large edit into smaller stages if needed. These checks do not establish clearance between independent parts in motion. See [the cage tests](../test/lattice.test.mjs) for the seam and export checks and [Heliotrope](../examples/heliotrope.mjs) for an editable animated example of the other stack tools.

### Attach an inlay with Shrinkwrap

```json
[
  ["case", "blue", ["ellipsoid", [0,0,0], [40,30,35]]],
  ["foil", "gold", ["stack",
    ["mesh", [[-18,-7,50],[18,-7,50],[18,7,50],[-18,7,50]], [[0,1,2],[0,2,3]]],
    [["subdivide",4,"linear"], ["shrinkwrap","case",[0,0,-1],50,0.5], ["solidify",0.4,1]]
  ]]
]
```

These two part rows need materials called blue and gold. The operation accepts an earlier host ID, ray direction, maximum reach in millimetres and signed lift in millimetres. Place both parts on the same joint or leave both stationary. Recompiling after an edit to the case also updates the foil. Consumers tracking component changes should include fitted dependents in the review. A GLB contains the fitted result. Keep the Studio recipe for editable links. The animated regression lives in `test/shrinkwrap.test.mjs`.

Fine paint is metered by the total area of the clipped brush bounds along each segment, including each first dab. The per-atlas work budget is 4,000,000 candidate pixels at 256 × 256 resolution. Many small marks can cost less than a few full-width strokes. A stroke contributes at most once per pixel. Layers build up in order. The compiler rejects excessive work and invalid input without truncating artwork.

When thickening one bicubic panel fails, the compiler checks other independent panel control nets within the remaining scene budget. It reports a bounded ordered group of folded panels when possible. Single failures preserve their part-specific message. No geometry is repaired or omitted by the compiler. Recompile the entire document after correction.
