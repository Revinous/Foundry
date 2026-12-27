# Foundry Canvas · sourcing and qualifying creative tools

P0 calibrated surface slice qualified on Syncore .398 with Foundry 0.4.12 following the [Blender and Unreal study](BEFORE-P0-UNREAL-BLENDER.md) and [0.4.8 art direction audit](CANVAS-ART-DIRECTION.md). The target is a continuous playable world where an artist can direct the view from a whole landscape down to a moving foot touching the ground. The supplied dune clip is a visual target. It provides no evidence of which engine or techniques produced it.

## P0 · Implementation and qualification order

Keep original data separate from evaluated output. Compose the first layer through the existing art revision, retain the original master and use the same evaluated result for all consumers. The spatial index is a derived optimization. Project dependency links describe business relationships and never serve as render dependencies.

| Gate | Owner and action | Evidence required before closing |
|---|---|---|
| P0.1 Space and time | Foundry converts horizontal world units at an explicit scale. Sample scene time from the existing actor clock. Static layers are time independent. | Two scales and slopes, unknown scale blocked, pose and time unchanged by inspection. |
| P0.2 Layers | Revision owner overlays a named, switchable surface band on the existing art stack. | Enable, disable, undo and redo without changing the master, placements, other art or links. |
| P0.3 Dependencies | Invalidate the boundary index when evaluated segments change. Reuse it across finish-only edits. | Demonstrate hits, invalidation after geometry edits, mutation protection and equivalent cold evaluation. Measure remaining rebuilds. |
| P0.4 Fields | Extract the actual triangle isoline and query horizontal distance in meters. | Steep and shallow, islands, no crossing, contact at seam and reuse on an unrelated path. |
| P0.5 Discovery | Expose units, support, constraints and edit scope to Astra. Retain authorization and saved request identity. | Fresh and scoped validation, missing calibration rejection and a live prompt without API names. |
| P0.6 Diagnostics | Compare measured width, A/B visibility and cinematic transfer on demand at matching pose. | Dropped binding must fail separately from spatial checks. Compare against control captures and inspect close and wide views. |
| P0.7 Retention | Use saved bookmarks and verified revision lineage. Re-evaluate stale or missing proof. | Reject wrong parent, preserve prior preview on failure, verify exact digest on reopen and check model call count. |
| P0.8 Installed | Install exact signed app and engine. Test on retained data and a different surface. | Verify model, both processes, 30 project identities and keyboard/pointer access, nine links, preview versus saved state, restart and separate artistic verdict. |

P0.1 establishes the shared units. The layer and field work can then proceed alongside authoring. Diagnostics depend on the evaluated field and its consumers. Retention and installed acceptance follow integration. Record partial outcomes individually. Roll back by disabling the layer or restoring the retained bookmark. Preserve original evidence and do not award Strong from a passing fixture alone.

The first operation uses `@art-direction` with `art.surfaceBand` carrying `metersPerUnit`, `widthMeters` and `enabled`. Use wetMargin for strength. Keep normalized wetWidth for legacy use. The more general example below describes a future catalog operation. Use native triangle edges and exact segment lookup before considering extra dependencies or raster tiles.

**Recommendation.** Give the landscape, lighting, models and actors a common description of physical space and time. Make Foundry's existing workshop tools available to the Systems author. Buy down the remaining engineering work with small reusable libraries. Keep the optional Foundry dependency out of Native Canvas.

## P1 · A runner in the evaluated world

The [study](BEFORE-P0-UNREAL-BLENDER.md) defines the next proof as a run over a ridge with grounded contact, timed events and wind. This is authored scenery. It cannot signal real work, mint a handoff, change an agent reservation or access project contents. A future live locomotion adapter must consume verified work events separately. The production and photographic backlogs have their own numbering.

| Milestone | Implementation contract | Strong evidence |
|---|---|---|
| P1.1 Direction | Teach the existing art operation to author a runner with calibrated dimensions, speed, heading, clothing and wind. Preserve prior operation order and revision authorization. | Two natural-language requests produce the requested changes without API hints. Reject invalid or inconsistent scale including on syntax recovery. |
| P1.2 Route | Probe the stable surface, find a clear lane across a crest and avoid structures, walkways, foliage, protected areas and water. Prefer the requested bearing, then a safe alternate. | Measure a crest and clearances on the installed terrain. Recheck another topography and refuse impassable routes. |
| P1.3 Footing | Articulate both legs using a planted interval and airborne arc. Fit displayed feet after dynamic terrain refinement. | Measure slip, swing and planted gap. Regress an offset rendered surface. Inspect motion at Fit and in a tracking shot. |
| P1.4 Impacts | Derive one touchdown ID at a scheduled contact. Rebuild the recent window on seek and separate it from permanent marks. | Negative controls for duplicate, protected, future and airborne samples. Dry sediment, damp substrate and hard ground respond differently. |
| P1.5 Wind | Sample the same gust at absolute scene time for the garment, rooted vegetation and impact particles. | Reverse the wind, check roots and garment attachment, and compare independent frame rates after seek. |
| P1.6 Camera | Offer an opt-in follow shot, keep the free camera intact, and prefer a static side with a clear line of sight along the course. | Occluder fixture, signed view, pause, manual exit, exact return pose, no agent or station changes. |
| P1.7 Transfer | Compare the same poses in standalone and installed-engine replay, including rewind and material and motion controls. | Match projected geometry and frame hashes, inspect the moving subject, render a paused cinematic frame and measure time and memory. |
| P1.8 Retention | Use the installed app and the existing revision flow. Save, undo, redo and restart. | Reopen the same digest without reauthoring, retain all 30 project identities, 9 recorded links, keyboard and pointer access. Leave the original scene recoverable. |

Signed .399 and .400 Sandbox results for the eight rows are recorded in Syncore docs/qualification/FOUNDRY_SYSTEMS.md under Signed P1 qualification. Both Astra edits passed the scoped Strong checks.

Strong applies only to this proof. Record missed controls and failures, cold and warm costs, renderer identity, and any visual limitation separately. Do not claim a general cloth solver, live work simulation, universal camera collision avoidance or an artistic score from these checks.

## P2 · Integrated action in a saved world

This is the implementation of section 4 steps 3 and 4. Run the two briefs without API hints, record the authorized parent and patch, and retain any failed attempts. Require distinct climate direction, stable project layout and deterministic scene replay. Use controlled alternate landscapes to isolate geometry from the agent's choices. Keep evidence of motion separate from evidence of actual work.

| Gate | Required evidence for Strong |
| --- | --- |
| P2.1 Direction | Two installed Astra art revisions direct travel to water, wind and changing sunlight. Invalid units, invalid lighting and malformed recovered patches fail closed. |
| P2.2 Course | A clear 12 m or longer run crosses a crest of at least 0.30 m, passes a footprint within 6 m and reaches a dry endpoint with water 0.30–2 m ahead. Test rotated structures, obstructions, another landform and a false shoreline. Report failed searches. |
| P2.3 Contact | Sample planted and airborne feet across both courses against displayed height. Check no sliding, distinct touchdown IDs and ground-dependent response on different materials. |
| P2.4 Weather | Lighting, shadow direction, wind and surface state sample absolute time. Confirm pause, scrub, rewind, resume, and a static control. |
| P2.5 Inspection | Inspect start, crest and shore from the paused tracking camera. Preserve free view and project inputs. Do not feed seeks to actual work. |
| P2.6 Transfer | Match native pixel frames in source and packaged replay, inspect a signed cinematic still, and record resource cost and limitations. |
| P2.7 Live boundary | Check 30 distinct names and 9 links, exercise each name by keyboard and pointer and verify a real approved handoff separately from decorative motion. |
| P2.8 Retention | Verify undo, redo, save and process restart against exact recipe hashes, camera and usage receipts. Reopening must not invoke generation. |

Signed .403 Sandbox and module 456 passed P2.1–6 and P2.8 for two Astra revisions. P2.7 passed 60 selections, nine links and archived event replay. A fresh approved supplied-text handoff delivered Dec 26. Its two animation legs were checked by receipt replay because the installed view was still loading. P2 is Strong for the eight specified gates. See Syncore docs/qualification/FOUNDRY_SYSTEMS.md under Signed .403 P2 evidence.

## 1 · Build the shared surface first

The current [landscape shader](../canvas-engine/src/landscape.ts) measures wetness width in a normalized field. The same value can cover a broad flat or disappear on a steep bank. Raising texture resolution cannot correct that. The same missing information affects placement, reflections and footprints.

1. Persist a local origin, meters per world unit, seed and terrain revision. For legacy scenes retain their old interpretation until scale is established. Never report guessed dimensions as measured.
2. Extract the water boundary from the same coverage function that draws it. Use [d3-contour](https://github.com/d3/d3-contour) for marching squares and [Flatbush](https://github.com/mourner/flatbush) for nearby segment candidates, both ISC. Reconcile shared tile edges, ignore artificial polygon closures at the map border and compute exact point-to-segment distances in scaled horizontal coordinates. Sign each distance using water occupancy. Preserve all-dry and all-water tiles.
3. Bake signed distance, height, normal, material and moisture in a worker. Include neighboring tiles out to the largest influence radius. Key cached tiles by dependency hashes. Derive support and contact from the actual displaced surface. Where bridges or overhangs exist, query the relevant mesh too.
4. Feed one result to [live shading](../canvas-engine/src/worldEngine.ts), [cinematic export](../canvas-engine/src/cinematicExport.ts), placement, vegetation and [inspection](../canvas-engine/src/worldInspection.ts). Bake equivalent masks for offline shading wherever WebGL shader code cannot travel.
5. First proposed test uses a 0.40 m band across shallow, steep, curved and tile-crossing banks. Compare horizontal width against analytic fixtures to within one source texel at a resolution of 0.04 m or better. Verify continuity during a camera move, dry islands, and a world with no shoreline. Then let Astra select the width on unseen scenes. These numbers are test inputs, never artistic defaults.

## 2 · Capability and source inventory

**Bridge** means existing Foundry code has useful functionality outside the active Systems path. **Adapter** means a candidate library supplies part of the mechanism. **Build** means Foundry owns the semantics, integration and validation. Every row below is proposed work. An installed library alone earns no capability credit.

### Ground, architecture and ecosystems

| Capability | Reuse and implementation | Proof required for Strong |
|---|---|---|
| Regional landforms | **Build** on [formation](../canvas-engine/src/formation.ts). Use [terrain-erosion-3-ways](https://github.com/dandrino/terrain-erosion-3-ways) (MIT) as an algorithm reference for drainage and erosion. Use [FastNoiseLite](https://github.com/Auburn/FastNoiseLite) (MIT) for seeded variation. Let Astra paint sediment supply, prevailing wind, shelter, rock resistance and drainage masks. Implement lee-side deposition separately. | Change wind and verify crest orientation and sheltered deposits respond. Switch to a river valley and verify drainage. Protect fixed entrances and avoid repeated stamped ridges. |
| Sharp, stable ground while moving | **Adapter** for [MARTINI](https://github.com/mapbox/martini) (ISC) adaptive heightfield meshes inside [terrain detail](../canvas-engine/src/terrainDetail.ts). Add projected error, matching border samples, transition blending and tile prefetch. Handle cliffs with separate meshes. | Traverse overview to grazing view and back. Measure projected surface error against a dense master, inspect silhouettes for cracks, shimmer and jumps. |
| Layered materials at real scale | **Adapter** for selected [ambientCG](https://docs.ambientcg.com/license/) and [Poly Haven](https://polyhaven.com/license) CC0 surfaces, [KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html) and mipmaps. Astra sets repeat size, roughness, displacement depth and regional blending. Use physical relief for silhouettes, normals for small features, filtered roughness below a pixel. Consider [MaterialX](https://github.com/AcademySoftwareFoundation/MaterialX) for offline interchange after defining the supported subset. | A measured patch keeps its dimensions at Fit, close range and oblique angles. Inspect the same patch under two lights, at rest and in motion. Reject swimming, visible repetition and grain added in screen space. |
| Detailed buildings, ruins and landmarks | **Adapter** for [glTF Transform](https://github.com/donmccurdy/glTF-Transform) and [meshoptimizer](https://github.com/zeux/meshoptimizer) (MIT). Preserve editable masters. Generate runtime variants with stable material IDs, attachment sockets, entrances, pivots and collision proxies. Batch repeated parts in [world models](../canvas-engine/src/worldModels.ts). Evaluate [3D Tiles Renderer](https://github.com/NASA-AMMOS/3DTilesRendererJS) only if a large spatial hierarchy is warranted. | A customized facade stays distinct and selectable across detail changes. Doors meet paths, connected pieces remain locked through zoom, and reopening preserves the original component identities. |
| Weight, supports and physical contact | **Bridge** [shore inspection](../modeling/nature/shore-check.mjs) into [placement](../canvas-engine/src/worldPlacement.ts). **Adapter** for [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) (MIT) for support rays and clearance. Let Astra declare footing, attached, suspended, floating or airborne behavior with support references. | Probe every load-bearing foot, including the garden wheel on uneven ground. Reject unsupported feet, deep penetration and wall intersections. Accept a correctly suspended fixture. Recheck after terrain edits. |
| Believable vegetation and ground cover | **Bridge** [habitat cohorts](../modeling/nature/habitat.mjs), [stands](../modeling/nature/stand.mjs), [meadow](../modeling/nature/meadow.mjs) and [wind](../modeling/nature/motion.mjs). Use [MeshSurfaceSampler](https://threejs.org/docs/pages/MeshSurfaceSampler.html) for weighted mesh scatter. Evaluate [EZ Tree](https://github.com/dgreenheck/ez-tree) for missing forms. Astra directs ecological succession, gaps, clumps and exclusion zones. | Measure density by habitat and clearance along paths. Verify anchored roots, varied age and silhouette, stable instance IDs, no synchronized swaying or sudden population changes during camera travel. |

### Light, water and atmosphere

| Capability | Reuse and implementation | Proof required for Strong |
|---|---|---|
| Low-angle sunlight and contact shadows | **Adapter** for Three.js [cascaded shadows](https://threejs.org/docs/pages/CSM.html) and optional [GTAO](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/postprocessing/GTAOPass.js). Stabilize cascades and tune depth bias from scene scale. Keep direct sun, sky illumination and contact occlusion separate. | Inspect moving shadows under eaves, feet and tree roots at noon and dusk. Check detachment, acne, excessive dark edges and cascade transitions on a recorded orbit. |
| Atmospheric depth and light continuity | **Bridge** [sky radiance](../canvas-engine/src/skyRadiance.ts) and [film settings](../src/production.ts). Share sun vector, exposure, white balance, visibility distance and environment lighting with offline output. Evaluate [three-geospatial atmosphere](https://github.com/takram-design-engineering/three-geospatial) (MIT) if a local-world coordinate adapter and frame cost are acceptable. | Compare aligned live and cinematic frames with a neutral test chart. Measure shadow direction, exposure and near/middle/far contrast. Preserve a deliberate silhouette and a clear scene without compulsory haze. |
| Flowing water and wet edges | **Adapter** using [Three.js Water2](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/Water2.js) as a flow-map starting point. Reuse the signed shore field and [wave motion](../modeling/nature/motion.mjs). Add depth absorption, shallow breakup, roughness and local wakes. Budget reflection and refraction passes separately. | Verify that flow follows the authored current, waves meet the bank, and a calm pool stays calm. Inspect glancing reflections under camera motion and measure additional draw cost. Water2 alone provides no river simulation. |

### Action and direction

| Capability | Reuse and implementation | Proof required for Strong |
|---|---|---|
| Moving agents and grounded feet | **Bridge** [journeys](../canvas-engine/src/journeys.ts), [actor clock](../src/actor-clock.ts) and [rig](../src/rig.ts). Use [Recast Navigation JS](https://github.com/isaac-mason/recast-navigation-js) (MIT wrapper) for walkable paths where needed, and [Three.js CCD IK](https://threejs.org/docs/pages/CCDIKSolver.html) for limbs. Author stride, gait, slopes, planted intervals and obstacle policy. | A real request and response travel only along permitted routes. Inspect foot slip and penetration on a slope and stairs. Idle, cancellation, pause and reopen produce no fictional work. |
| Footprints, displaced sand and dust | **Bridge** [dynamics](../src/dynamics.ts) and existing terrain impressions. Emit a unique contact event with time, velocity, normal and substrate. Optionally use [three.quarks](https://github.com/Alchemist0823/three.quarks) (MIT) for pooled effects. [Niagara's footstep workflow](https://dev.epicgames.com/documentation/unreal-engine/quick-start-for-niagara-effects-in-unreal-engine) is a behavior reference. | Count one eligible impact per touchdown, none while airborne. Dry sand, wet sand and stone react differently. Scrubbing and replay recreate the effect without duplicate events. |
| Cloth, foliage and hair in shared wind | **Bridge** [fixed-step dynamics](../src/dynamics.ts) with existing pins, contacts and moving sphere colliders. Share a gust field with vegetation and particles. Add swept collision and body proxies where tests expose tunneling. Use [Blender cloth](https://docs.blender.org/manual/en/latest/physics/cloth/introduction.html) for behavioral comparison. | A cape follows the runner without crossing the torso during turns. Wind reversal changes cloth and foliage consistently. Compare replay at two frame rates and after seeking. |
| Cinematic follow, orbit and inspection | **Bridge** [shot authoring](../src/production.ts) and [cinema viewer](../viewer/cinema.mjs). Separate pivot, distance, tilt and lens. Use the same BVH for camera collision. Persist focus target, shot timing and free-view return pose. | Orbit without changing focal length or distance on clear paths. Occlusion recovery returns smoothly. Match camera matrices on export. Keep labels, controls and evidence sharp with depth of field isolated to the scene. |

## 3 · How Astra actually uses the tools

Extend the existing authoring and revision paths with a versioned capability catalog. For each tool publish its editable fields, units, supported targets, dependencies, quality tiers, estimated cost, incompatibilities and proof outputs. Report unsupported requests before generation. Provide a selected-region preview and permit revision of a single layer without rebuilding the world.

Example proposed operation, independent of any one environment:

```json
{
  "operation": "surface.transition",
  "version": 1,
  "target": "region-17",
  "boundary": "water-contact",
  "widthMeters": 0.4,
  "featherMeters": 0.06,
  "changes": { "roughnessDelta": -0.18 },
  "preserve": ["terrain.height", "placement", "routes", "camera"]
}
```

Resolve the target against the retained scene revision. Validate prerequisites and asset rights, compute the affected tiles, apply to a copy, then render matching before/after views. Attach operation, asset, geometry, material, camera, time and output hashes to the evidence. If the measured defect persists, report which stage failed. Keep verified local gains only if protected regions and interactions still pass. Reopening reuses verified artifacts without another authoring call.

## 4 · Delivery and qualification

1. **Baseline and spatial contract.** Record current output, native buffer size, GPU, memory, timings and exact camera path. Establish scale, surface queries, shared clock and the shoreline proof above.
2. **Parallel work after that contract.** Terrain and materials, asset and ecosystem placement, light and water, actors and effects, camera and replay. Each lane must ship its own authoring operation, renderer behavior, saved representation and independent check together.
3. **Integrated action test.** Follow a runner over a crest past a structure down to water. Review each contact, wind response, changing light and close surface at native resolution. Repeat with different topography and materials. Do not add a desert-specific branch.
4. **Installed test.** Use the retained 30-project scene and verify all 30 labels by keyboard and pointer, all nine recorded links, a real handoff, camera return and restart. Test two unseen briefs with different climates. Require Astra to discover and use relevant operations without technique hints.
5. **Release evidence.** Record cold load separately from warm navigation. Proposed initial target on a named reference GPU is p95 at or below 33.3 ms over 600 moving frames at 1920 × 1080 after warm-up. Record p99, peak memory, streaming stalls and actual internal resolution. Test 3840 × 2160 separately. Label upscaled captures honestly. Review uncompressed crops and motion, including a low-end tier.

Award **Strong** only with the relevant row's proof, a negative test that catches a broken implementation, installed use on multiple briefs, save/reopen and measured resource cost. Score artistic output separately. Keep 75 as minimum acceptance, 80 as professional and 85 as exceptional. No aggregate score excuses a broken support, missing interaction or dropped creative instruction.

## 5 · Reuse and distribution

Start with the [Three.js](https://github.com/mrdoob/three.js) add-ons shipped in the host dependency tree. Pin to the host version and exercise the installed WebGL backend. Avoid a second Three.js runtime. Treat new dependencies as candidates pending version, maintenance, license, third-party notices, offline operation and memory checks. Record source URL, revision, license and content hash for each asset. [Poly Haven's asset license](https://polyhaven.com/license) has a different scope from its website and API. Check transcoder and WASM payloads separately from wrappers.

Use [Unreal virtualized geometry](https://dev.epicgames.com/documentation/en-us/unreal-engine/nanite-virtualized-geometry-in-unreal-engine) and [Blender instancing](https://docs.blender.org/manual/en/latest/modeling/geometry_nodes/instances.html) as comparison targets. Keep engine source and third-party sample content out of the proposed package. This inventory proposes no engine redistribution or new runtime installation.

## Execution register after P2

The three integrated proofs cover specific slices of the inventory above. They cannot confer a grade on an entire capability. Retain the Strong evidence column for every row. Advance independent rows while waiting for measurements. Each review must identify the exact module, affected scene and untouched controls. Record the next failing case in the Syncore ledger linked from STATUS. Keep the release profile separate from appearance and the final live SDK benchmark separate from development fixtures.

| Inventory | Next proof or missing operation |
| --- | --- |
| Regional landforms | Verify the existing erosion and crest fields with a drainage profile and entrance masks on a second basin. |
| Ground in motion | Compare evaluated LOD vertices and seam continuity with a dense reference from a grazing orbit. |
| Material layers | Compare physical sampling intervals on two scales, two lights and a camera sweep. |
| Architecture | Track facade identity, detail changes, door and path contact across orbit, zoom and archive changes. |
| Supports | Probe individual supports on edited grade and reject penetration, excluding explicit suspension. |
| Vegetation | Test stable cohort placement, clearance, anchored roots and independent gust phases. |
| Sun and shadows | Compare contact and moving shadows at grazing and high solar elevations. |
| Atmosphere | Use a neutral reference with matched projection to quantify color, visibility and fog in both outputs. |
| Water | Validate directional transport, calm control, glancing reflections, cost, export transfer, depth and wake behavior. |
| Grounded actors | Extend recorded work replay to steps and sloped paths with cancellation. |
| Impressions | Transfer P1 contact checks to the second substrate. Verify the history and paused output. |
| Wind | Test garment collision on turns, separate response for strands and vegetation and deterministic seek. |
| Camera | Challenge a moving obstruction and test camera export and focus separately from labels. |
| Authoring and retention | Inspect tool discovery, regional edits, preservation, provenance, cost and stale proof rejection across consumers. |
| Release | Keep native dimensions and frame durations, cold and warm paths, memory and stalls. Name actual hardware. Measure a constrained tier separately. |

Only after the Strong evidence is present, run the final signed SDK test on unseen briefs. Keep one-time sharing permissions separate from creative generation. Do not reuse the P2 disclosure.
