# Before P0 · What Foundry should learn from Blender and Unreal

**Decision pending.** This is a study of primary documentation and the Foundry 0.4.8 source. No engine benchmark, parity claim, dependency adoption or implementation is implied. It refines the [capability sourcing proposal](CANVAS-CAPABILITY-SOURCING.md). The dune clip supplies observable goals. Its production pipeline is unknown.

## What is worth adopting

| Production question | Mechanism worth studying | Foundry decision proposed |
|---|---|---|
| How can an artist change one property without destroying the last good version? | Blender's [dependency graph](https://developer.blender.org/docs/features/core/depsgraph/) separates authored data from evaluated results. Unreal's [Landscape Edit Layers](https://dev.epicgames.com/documentation/en-us/unreal-engine/landscape-edit-layers-in-unreal-engine) support hiding and reordering terrain edits. | Retain the master, apply named edits to a candidate revision and compare with a layer disabled. Record affected dependencies and protect unrelated identities. Only the accepted candidate advances the retained revision. |
| How does the same instruction work in different landscapes? | Blender [fields](https://docs.blender.org/manual/en/latest/modeling/geometry_nodes/fields.html) evaluate in context. Unreal [runtime virtual textures](https://dev.epicgames.com/documentation/en-us/unreal-engine/runtime-virtual-texturing-in-unreal-engine) let materials read cached spatial information. | Define typed queries such as slope, support, signed distance, material and wind. Declare units, coordinate space, domain, revision and valid region. Permit direct evaluation or a cached representation with stated error. Never derive collision from a color texture. |
| How do a distant city and a close leaf coexist? | Blender [instances](https://docs.blender.org/manual/en/latest/modeling/geometry_nodes/instances.html) share source geometry. Unreal [hierarchical PCG](https://dev.epicgames.com/documentation/en-us/unreal-engine/using-pcg-generation-modes-in-unreal-engine) separates generation by scale. [Nanite](https://dev.epicgames.com/documentation/en-us/unreal-engine/nanite-virtualized-geometry-in-unreal-engine) adapts clusters to the view. | Generate persistent large features first. Give each instance one owner cell and a deterministic ID. Stream finer detail with overlap for queries and unique ownership for drawing. Changing camera quality must leave logical positions and selections intact. Defer virtualized geometry until profiling justifies it. |
| How does movement affect the world? | Blender [simulation zones](https://docs.blender.org/manual/en/4.4/modeling/geometry_nodes/simulation/simulation_zone.html) carry state across frames and support caching. Unreal [animation notifies](https://dev.epicgames.com/documentation/en-us/unreal-engine/animation-notifies-in-unreal-engine) synchronize actions with motion. | Sample the planted foot against the evaluated surface at the event time. One contact ID feeds dust, sound if enabled, and surface deformation. Seek through cached simulation without resending a real work event. Keep ambient motion distinct from project activity. |
| How does an artist diagnose an apparently bad render? | Blender [render passes](https://docs.blender.org/manual/en/latest/render/layers/passes.html) isolate normals, depth, lighting and material/object identity. Unreal [Lumen diagnostics](https://dev.epicgames.com/documentation/en-us/unreal-engine/lumen-technical-details-in-unreal-engine) expose gaps in surface coverage. | Expose targeted probes, masks and aligned crops on demand. Let Astra distinguish a missing feature, wrong scale, occlusion, shading, undersampling and export loss. Missing evidence stays unknown. Diagnostic views never enter beauty output. |
| How can a moving view remain responsive while the final frame is richer? | Unreal [virtual shadow maps](https://dev.epicgames.com/documentation/en-us/unreal-engine/virtual-shadow-maps-in-unreal-engine) reuse valid pages. [Movie Render Queue](https://dev.epicgames.com/documentation/en-us/unreal-engine/movie-render-pipeline-in-unreal-engine) can spend more samples on output. | One evaluated scene and shot can have multiple quality budgets. Cache by dependencies. Preserve lens, pose, lighting intent, material scale and time. Report dropped features and internal resolution. Check aligned output, allowing differences in sampling and light transport. |

## What this changes in Foundry

The [project graph](../canvas-engine/src/graph.ts) describes placement and links. Keep that separate from the dependencies that determine which visual results an edit invalidates. Reuse [kit compilation](../canvas-engine/src/compiler.ts) and the existing [Workshop](WORKSHOP.md) permission and artifact boundaries. A scoped workshop operation needs an explicit bridge into Systems.

The [landscape shader](../canvas-engine/src/landscape.ts) uses a field threshold of 0.42 and adds the width to that field. On a locally linear bank, horizontal width is approximately the field interval divided by the magnitude of the horizontal field gradient. Doubling that gradient halves the visible width. A field interval of 0.04 yields 0.40 m at 0.10 per meter and 0.20 m at 0.20 per meter. These are illustrative values. A nearly flat or discontinuous field defeats the approximation. Measure distance to the actual boundary.

[Inspection](../canvas-engine/src/worldInspection.ts) includes an image clarity metric. It cannot by itself tell whether the wet edge exists. [Cinematic export](../canvas-engine/src/cinematicExport.ts) transfers scene data and texture tiles. A live procedural effect needs a measured equivalent on that path. Prove the transfer explicitly.

## Proposed P0 scope for agreement

Start with one end-to-end edit. Limit the new contract to what this proof consumes.

1. **Editable intent.** Identify the retained source, target, edit, units and protected properties. Record edits against an exact parent revision. Reject stale application. Preserve legacy appearance when physical scale is unknown.
2. **Evaluated result.** Attach stable identities, scale, sample time, dependency versions and a queryable region to the candidate. Build the minimum shared surface query and measurement required. Reuse existing artifacts where possible.
3. **Visible evidence.** Record the measured profile, material mask, beauty crop, camera and output mode for each result. Return the first failing stage to Astra with a supported corrective action. Generate expensive diagnostics only on demand.
4. **Retention.** Keep proof bound to the candidate and camera. Verify unaffected placements and routes, undo, save and reopen. Reuse valid evidence across restart. Never let an authoring operation award itself a pass.

### Two tests before expanding the catalog

**Positive control.** Ask for a 40 cm wet strip measured horizontally on two differently sloped shores and across a tile seam. Use a calibrated synthetic scene with texels no larger than 4 cm. Require width within one texel where the banks are isolated, and matched live and cinematic views with enough pixels to resolve it. Add dry terrain and tiny islands. Preserve the original uncalibrated scene until its scale is known.

**Adversarial control.** Keep the measured strip correct but deliberately disconnect the material in one output. The spatial check should pass and the presentation check should fail for that output. Reapply the material without regenerating the terrain. Then reuse the distance query for a clearance around a path in an unrelated scene. This catches a shoreline-specific solution.

| Evidence | Correct next action |
|---|---|
| No calibrated scale or no relevant boundary | Report the missing input or inapplicable operation |
| Width varies with slope | Repair the spatial evaluation |
| Distance correct but material mask empty | Repair the binding or layer order |
| Mask present but edge smaller than a pixel | Inspect closer and state that the overview is inconclusive |
| Live image correct but cinematic mask absent | Repair the export adapter |
| Both views correct but direction feels wrong | Return to artistic review with aligned comparisons |

**Deferred.** A public visual node editor, universal graph language, custom virtualized geometry, global illumination engine, physics rewrite and mandatory third-party runtime are outside the proposed P0. The follow-on proof is runner contact on a ridge using the same surface, a timed event and wind. Keep the 30-project installed comparison as the integration gate. Score artistic quality independently of technical correctness.
