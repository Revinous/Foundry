# Studio milestones

Use the same public scene on both sides of every adapter. A model proposes data. Only the host may authorize changes to a specific revision. Keep editable source, reviewed snapshot and export separate. Refuse unsupported data before replacing a working scene.

| Phase | Deliverable | Evidence required |
| --- | --- | --- |
| M | Repair winding and duplicate vertices, refine long edges, simplify short edges, relax surfaces and combine volumes. Build the authoring interface in parallel. | Verify closures and signed volume, UV restrictions, face inversions, resource rejection and deterministic replay. Compare fresh fox and sculpture authors against the recorded Blender trials. |
| N | Editable procedural finishes with layered color, surface relief, transmission of opacity and emission through interchange. | Check distinct materials in the same view, preserve source decisions on reopen and reject unsupported channels. |
| O | Camera and lighting controls, shadows, environment and independent offline output. | Compare pixels and rendered motion at fixed poses. Separate software and hardware results. |
| P | Give the artist a structured scene language, component inspections, revision-bound edits and image feedback. | Use real model turns, replay saved data locally, reject invented targets and stale bases. |
| Q | Preserve the original brief through independent review and targeted corrections. | Bind each verdict to its candidate and evidence. Retain improvements, reject regressions and reopen without repeating requests. Record all eight checks independently of the weighted score. |
| R | Integrate through the opt-in host path. | Package and exercise saved and fresh work, failures, fallback and restart in the installed client. Keep the previous author available until parity is demonstrated. |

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

In Playground open a recipe JSON. Shape offers topology operations. Lighting exports an offline PNG with eight samples. This accumulates rasterized samples, with no path tracing, automatic light transport or subsurface scattering. Transparent surfaces use standard alpha blending. Evaluate complex overlapping transparent surfaces carefully.

In Node use `refineStudio` from the modeling entry point with a private empty directory per operation, a fixed original brief and a host-selected scope. Provide render, independent review, proposal and admission callbacks. Use a new operation when changing camera, renderer, policy or reviewer. Bind provider requests to the supplied IDs. A submitted operation missing an outcome needs manual reconciliation. Store the directory securely as it contains images and model changes. Preserve the base recipe. Replaying the same operation verifies stored outcomes and reapplies edits from the base. The application owns any write to the project and must check the head again.

Pass all eight checks with evidence and a minimum weighted score of 80 for professional or 85 for exceptional work. A missing check remains outstanding. The host establishes reviewer independence and evidence trust. Only admit a further edit when it is useful and authorized. A candidate cannot displace an earlier draft if it loses an existing pass or scores lower. The adapter returns a proposal for the host to approve, with the full review trail.

For a disposable station model, `compileStudio(recipe, density)` accepts a positive fraction up to 1. The default reproduces the master. Lower values change curve, fillet and field sampling before texture projection. Explicit mesh faces stay as authored. Check the resulting triangle count, contact, silhouette and appearance independently. Reject unsupported copies without replacing the master.
