# Environmental detail from overview to ground level

**Implementation runbook · proposed · no milestone qualified by this document**

The first demonstration is a continuous descent over a wind-shaped ridge, past grounded masonry, toward a distant settlement and water. The viewer should be able to pause, turn around, move closer and find the same ripple, stone, shadow or footprint. The second demonstration uses a different landscape with the same engine and creative tools. The production target is an editable, responsive Foundry world inside Systems Canvas.

This extends [Organic realism R14–R15 and R19](ORGANIC-REALISM.md), [outdoor authoring](ECOLOGY.md), [Workshop](WORKSHOP.md) and [the photographic implementation plan](PHOTOGRAPHIC-IMPLEMENTATION.md). Keep their authoring, evidence, ownership and retention mechanisms. Track delivery here against the live Canvas and its cinematic output. Keep the independently usable Native Canvas path intact.

## 1. Reference and acceptance contract

The supplied 15.06 s clip is 1280 × 720 at 24 fps. It shows a convincing change in scale at modest resolution. Treat the following as observations and test ideas. Source techniques, physical measurements and production cost cannot be inferred from the recording. Keep the source media private. Use original scenes for qualification.

| Time | Visible cue | Implementation requirement | How to falsify it |
|---|---|---|---|
| 0–3 s | A sharp crest divides a shaded slope from a sunlit slope. The horizon opens during approach. | Asymmetric ridge geometry, continuous shadow and terrain occlusion | Inspect the silhouette with materials disabled and turn the sun |
| 3–6 s | The near slope opens onto multiple depth layers. Footfalls disturb the surface. | Scale-aware visibility, contact events, displaced material and short-lived dust | Freeze the actor in midair and check that emissions stop |
| 6–9 s | Harder ground, weathered masonry, stones and irregular deposits meet | Material transitions driven by exposure, slope and obstruction, supported masonry | Orbit behind the blocks and inspect the joins at grazing incidence |
| 9–12 s | Fine ripple patterns resolve on the near slope. Water and plants sit behind it. | Directional, spatially stable detail with filtered distant shading | Reverse camera travel, change resolution and inspect for crawling or repeated tiles |
| 12–15 s | Clear foreground, hazier distant skyline, clustered palms and reflected light | Distance-dependent scattering, environmental placement and consistent water lighting | Remove haze and compare depth, then check that foreground edges remain clear |

**Acceptance has three independent parts.** Structural correctness requires all applicable hard checks. Interactive performance requires measured delivery on the declared hardware tier. Art direction requires independent review against the frozen brief. Preserve the existing eight-criterion review and its weights. For this effort propose 80/100 and 8/8 for the target, 85 for exceptional work, with 75 recorded as the minimum tier only. Record both independent reviews separately when two are used. A missing observation stays unverified. A high score cannot excuse floating supports, broken interaction or visible seams. Artistic suggestions stay optional unless tied to a requirement.

## 2. Starting point and ownership

| Existing code | What to reuse | Boundary to change |
|---|---|---|
| [Workshop outdoor tools](../modeling/nature/terrain.mjs), [habitat](../modeling/nature/habitat.mjs), [organic host](../tools/organic/host.mjs) | Ground sampling, stand placement, revisions and deterministic edits | Extract portable formation math and data. Check each consumer actually loads it. Keep host and file access outside the renderer |
| [Direction](../canvas-engine/src/environment.ts), [compiler](../canvas-engine/src/compiler.ts) | Strict v1 schema, placement, relief fields, landform, sun and finish controls | Negotiate optional capabilities and validate units, bounds, seeds and references before allocation |
| [Landscape](../canvas-engine/src/landscape.ts) | Site and road protection, terrain samples, soil tint, filtered surface shader | Current 200 × 154 segments or 400 × 308 for finer selected features are set at construction. Introduce local refinement and a shared surface query |
| [Engine](../canvas-engine/src/worldEngine.ts), [budget](../canvas-engine/src/worldFrameBudget.ts) | Orthographic and perspective views, shadows, camera, clock and teardown | World extent currently expands at the perimeter. Supply real near-field detail as the camera moves. Preserve Fit, 0.45–8 zoom and camera identity |
| [Placement](../canvas-engine/src/worldPlacement.ts), [site details](../canvas-engine/src/siteDetails.ts), [models](../canvas-engine/src/worldModels.ts) | Authored sites, terraces, motion clearance and contact checks | Extend support evidence beyond the lowest landmark point to individual supports and moving contacts |
| [Inspection](../canvas-engine/src/worldInspection.ts), [cinematic export](../canvas-engine/src/cinematicExport.ts), [worker](../canvas-engine/offline/worker.py) | Shared renderer for review, scene snapshot and isolated rendering | Existing export bakes base pigment and leaves fine stochastic detail in the live shader. Transfer material and formation information within the current 64 MiB envelope |

The existing ground-contact change in 0.4.2 has local replay evidence. Confirm the installed version before attributing that fix to a Sandbox capture. Preserve the previous signed build, scene and camera as controls.

**Ownership.** Foundry owns the authored world, surface and contact queries, rendering, deterministic motion and export. Syncore owns project identities, real work events, authorization, saved revisions, evidence and autonomous recovery. Astra receives typed tools and observable outcomes. A decorative effect never creates a work event. No scene-provided code, URLs, file paths or arbitrary shader source. A missing optional engine must leave saved Foundry work recoverable and Native Canvas usable.

## 3. E0 — Freeze baselines and establish contracts

**First change set.** Add an offline replay harness using the production engine entry points. Freeze one existing 30-project world and a small unbranded ridge fixture with two slopes, a supported object, one mobile actor and a water edge. Record the installed and source package digests separately. Capture identical camera matrices, clock, seed, viewport, device scale, sun and exposure on both revisions. Protect the original. Save benchmark inputs privately with surrogate project IDs.

1. Establish a world coordinate frame, up axis, origin and explicit metres per unit for new scenes. Preserve legacy proportions with unknown scale. Do not assert physical millimetres on uncalibrated archives.
2. Make one authoritative terrain definition. Sample by stable world position, revision, seeds and simulation tick. Define a low-frequency support surface, optional displacement and shading-only detail. Only the first two may alter silhouettes or physical contact. Publish approximation error for each rendered level.
3. Define immutable edits with a base digest and request ID. Map each edit to affected bounds, channels, dependencies and dirty tiles. A second application with the same ID and payload returns the same receipt. Reject conflicting payloads and stale bases.
4. Add capability discovery to the current authoring interface. Preserve existing v1 inputs and output when no additions are requested. Negotiate a new schema version for incompatible semantics. Never silently drop an unsupported field. Keep bundle, host validator, fixtures and exporter versions synchronized.
5. Validate finite coordinates, nonzero directions, monotonic scales, tile extent, bounded arrays, safe size arithmetic, material provenance and referenced IDs. Estimate memory before allocation. Report unsupported requests to the director with alternatives.
6. Register every new top-level engine source entry in the package export contract, or extend existing modules. Keep [package boundary checks](../canvas-engine/test/contract.test.mjs) green. Confirm existing layout, crossing, contact, camera, shader and export tests before feature work.

Proposed contract sketch, internal to the engine. These types are implementation targets.

```ts
type SurfaceQuery = {
  worldXZ: [number, number]
  revision: string
  tick: number
  footprintWorld: number
}
type SurfaceSample = {
  supportY: number
  displacementY: number
  geometricNormal: [number, number, number]
  materialWeights: Record<string, number>
  moisture: number
  exposure: number
  looseDepth: number
  protected: boolean
  maxErrorWorld: number
}
type TerrainEdit = {
  requestId: string
  baseDigest: string
  regionId: string
  operation: "form" | "paint" | "protect" | "scatter" | "disturb"
  parameters: Record<string, number | string | boolean>
}
```

Use a discriminated, allowlisted parameter schema per operation at runtime. Normalize weights. Distance and pixel footprint may filter detail, but cannot change the authoritative support point. Define event time in ticks, camera state in world coordinates and color inputs with explicit transfer functions. Host receipts must bind source digest, runtime version, camera, frame time, review requirements, asset hashes and evidence files. Omit project contents from visual test bundles.

**Exit.** Replay twice, reopen offline, change one region and intentionally corrupt a reference. Require stable sampled values, unchanged distant anchors, actionable rejection and zero extra SDK calls on reopen. Publish the baseline, known failures and interface fixtures before splitting work.

## 4. Delivery graph

| Owner | Work after E0 | Depends on for integration | Deliverable |
|---|---|---|---|
| E1 Geometry | Adaptive tiles and surface queries using analytic fixtures | E2 fields | Stable displacement, silhouettes and contact |
| E2 Formation | Regional formation and ecology on fixed sample grids | E1 for live display | Editable terrain and placement fields |
| E3 Materials | Layered shading and shared offline bake on a test plane | E1 and E2 | Scale-correct materials across both modes |
| E4 Interaction | Deterministic contact records, deformation and effects | E1–E3 | Persistent supported interactions |
| E5 Lighting | Atmosphere and matched light transport using frozen geometry | E1–E4 | Consistent light, depth and motion |
| E6 Direction | Tool schemas, diagnosis, inspection and recovery on mock receipts | E1–E5 | Autonomous use through the real authoring path |
| E7 Integration | Prepare comparison harness and independent prompts | All above | Signed qualification, performance and rollback record |

Parallelize against E0 fixtures. One integrator owns edits to the strict schema, shared renderer entry, export ABI and dependency manifests. Merge in dependency order. Each owner supplies a passing case, an intentionally broken case, an off-switch, resource measurements and evidence through a real consumer. Mark progress as planned, implemented, integrated, verified and artistically accepted separately.

## 5. E1 — Adaptive terrain geometry

**Approach.** Start with a shared indexed grid and quadtree patches in WebGL2. Reuse topology and instance data. Displace vertices from a height atlas or deterministic CPU tiles on supported fallback devices. Test both paths. Keep a low-resolution parent resident until its children and neighbors are ready.

1. Key tiles by signed integer grid coordinates, level, scene seed and field revision. Sample shared borders at identical integer locations, including negative coordinates. Include a one-sample halo for normals and wider halos for filters. Keep local GPU positions relative to a stable origin, with absolute coordinates for procedural patterns.
2. Start with 32 × 32 quads per patch and compare 16 and 64 during profiling. For each patch, bound the height error relative to its parent, project the error through the actual camera at nearest visible depth, and split above 1.5 physical pixels. Merge below 0.75 px after sustained stability. Use the orthographic projection scale directly. These are initial tuning values.
3. Balance adjacent levels to differ by at most one. Stitch edge indices or constrain fine edge vertices to the coarse edge. Morph interior heights smoothly. Render shadow and depth passes with identical displacement. Never use skirts to cover exposed seams at ground level.
4. Prioritize visible patches, then prefetch in the direction of travel. Bound worker jobs, texture uploads and cache memory. Discard results for an obsolete revision. On pressure, hold the last valid level, defer distant enrichment and report the fallback. Keep project controls, text and near-field coverage stable.
5. Replace the old terrain sampler incrementally behind the same query. Cross-check roads, plant roots, support planes, water, agent paths, camera clipping and cinematic geometry. Use a projection-aware near plane and world-space precision tests to prevent flicker on joined surfaces. Orbit must keep its target and zoom.
6. At the edge of authored regions generate a deterministic continuation using parent fields. Preserve saved anchors when the world grows. Extending the visible area must never re-seed existing terrain.

**Exit.** Fly across a four-tile junction, reverse repeatedly, inspect below 10° elevation and regenerate a neighbor. Shared edge heights agree within floating-point tolerance, projected cracks are absent, a pressure event leaves no holes and recovery restores fine detail. Inspect visible triangles and normals in a debug pass. Verify the same point using the CPU sampler and depth readback.

## 6. E2 — Formation, placement and ecological logic

Separate regional formation, local landforms and surface details. A seed controls reproducibility. Artist inputs control the process. Store independent channels for slope, curvature, wind exposure, drainage, moisture, loose material, substrate, protection and obstruction.

1. Produce a coarse elevation field from authored ridges, valleys, flow paths, shoreline levels and exclusions. Derive gradients in world units. Apply stable domain warping before sampling detail. Preserve authored boundaries with smooth transition zones.
2. Add a directional transport operator. Project prevailing wind onto slopes, compute shelter behind obstructions, remove available loose material on exposed slopes and deposit it downstream. Relax over-steep faces toward an authored repose angle. Bound each step by available material. Track incoming, outgoing and retained volumes. Reject negative depth and non-finite state. Use a coarse regional solve with cached boundaries so erosion does not depend on camera travel.
3. Add runoff, pooling and deposition, with measured slope and infiltration. Feed moisture into soil color, roughness and plant suitability. Allow snow accumulation, rock exposure and vegetation cover to reuse the same fields. Expose artistic strength and masks so stylized worlds can deliberately depart from physical defaults.
4. Resolve foundations, route grades, bridge spans, banks and drainage before scatter. Preserve protected pads, entrances, stairs and actual service paths. Blend excavation into the surroundings. Repeat the support pass after formation. Avoid projecting elevated decks or intentionally floating objects onto land.
5. Scatter by suitability and competition with stable instance IDs. Vary species, age, crown size, orientation, local clustering and understory. Place stones, debris and deposits near plausible sources. Test cutouts for clearance around doors, working routes and interactive targets. Reuse existing habitat and stand logic where compatible.
6. Emit a field preview and a placement receipt. Show material balance, masked area, altered anchor count, unsupported roots and rejected placements. Regenerate only dirty regions and downstream dependencies.

**Exit.** Rotate wind, move an obstacle and change water level independently. Check that shelter, deposit direction and wet margins respond. A dry ridge stays dry unless explicitly irrigated. A four-tile simulation matches a single regional solve at boundaries. Compare two seeds and verify fixed projects and protected corridors remain stable.

## 7. E3 — Physically based surfaces and clarity

Build a layer stack with independent albedo, height, normal, roughness, occlusion and optional optical controls. Support procedural fields and approved measured maps. Declare units, color space, UV scale, normal convention and asset provenance. Keep high-frequency detail anchored to the world.

| Spatial layer | Example starting scale with calibrated units | Representation | Evidence |
|---|---|---|---|
| Regional relief | Tens to hundreds of metres | Shared elevation field and patch geometry | Crest occludes distant landmarks |
| Local deposits | Decimetres to several metres | Geometric displacement or authored surface shapes | Surface rises behind a sheltering wall |
| Ripples | Centimetres to decimetres | Near displacement fading into filtered normals | Grazing light reveals orientation and continuity |
| Fine grains or pores | Submillimetres to millimetres | Filtered slope variation and roughness, resolved geometry only for a justified macro shot | Close detail resolves without distant sparkle or screen-space noise |

These ranges are examples. Derive frequency and amplitude from the brief and measured scale. For sand, vary crest separation and direction with local flow. Break phase coherence gently. Suppress loose ripples on compressed, wet or exposed substrate. Combine low-frequency material variation with finer height gradients. Avoid uniform white noise. Blend tiles using nonrepeating world-space sampling and triplanar projection where slopes require it.

- Use pixel derivatives and mip filtering to remove frequencies above screen resolution. Transfer unresolved normal variation into roughness. Weight geometry and shading contributions so a ripple is counted once across the transition.
- Keep scalar maps linear, decode color maps once, and normalize layered normals. Test under direct, overcast and grazing light. Check contact darkening against real shadowing to avoid painted black halos.
- Export the same field revision, active displacement, layer masks, optical parameters and filtered normal or height detail to the isolated worker. Add a versioned material payload with explicit dimensions, formats and byte counts. Bake visible tiles at the export camera footprint. Reuse identical resources and preflight the full transfer against 64 MiB. If it cannot fit, report the missing detail and cost. A reduced preview needs an explicit label. Preserve legacy decoding.
- Compare matching unlit base color, geometric depth, normals, material IDs, shadow and final frames. Inspect natural texture at native scale. A sharper image from sharpening filters or random speckle does not establish added detail.

**Exit.** Pause at three distances and track the same feature across level transitions. Turn the light and confirm the ripple response changes. Pan sideways and verify material features remain attached. Inspect the same patches in both output modes. Remove the normal channel on purpose and confirm the comparison flags the loss.

## 8. E4 — Physical contact and interaction

Use one contact path for work actors, authored motion and environmental effects. Resolve the contact surface by category and query its elevation, normal, stiffness, loose depth and wetness.

1. Identify each load-bearing foot, post, root or support in the recipe. Resolve a support graph to land, a deck, a mounting surface, water or an explicitly declared suspension. Sample the actual foot hull and its corners. Keep exceptions visible in the evidence. A single touching vertex cannot establish support for four legs.
2. Preserve animation sweeps independently from support. Check continuous extrema for simple joints and adaptive time subdivision for complex paths. Measure penetration and separation at critical poses, including the first and last frame. Reject unresolved motion and base conflicts with a component ID and repair location.
3. At stance onset, derive contact from the actual foot transform and downward travel. Emit a stable event containing actor, limb, tick, event ID, contact point, normal, load and tangential velocity. Consume once. A replay, repeated frame, pause, camera change or airborne interval must not create a new step.
4. Stamp deformation into sparse world-coordinate tiles. Limit depth by the substrate, move displaced material to a rim or transport field and update normals. Preserve cross-tile continuity. Compact traces with a deterministic time-based decay rule when appropriate. Store persistent deltas and the consumed event cursor, or reconstruct from a checkpoint and bounded event history.
5. Drive localized effects from contact energy and material response. Sand produces directional dust, wet soil compression, water ripples and grass temporary bending. Blend depth-tested particles with wind and light. Avoid a continuous emitter following every agent. Budget by visible area and retire expired particles.
6. Save and reopen at a known tick. Persistent footprints survive, expired particles stay expired and retiming reproduces the same state. Keep decorative simulation separate from authoritative host work and permissions.

**Exit.** Test a walker, a jump, a tilted support, a suspended lantern, a bridge, a floating dock and a rotating mechanism. Inject a hovering foot and an unsupported post. Both must fail with localized feedback. Verify an ordinary decorative wheel may stand on a plinth. A working water-driven wheel should have a credible source and connection when required by the brief.

## 9. E5 — Lighting, atmosphere and camera

1. Share sun direction and angular size, sky irradiance, exposure, color transforms, wind and haze extinction across renderers. Store camera projection, clipping range, viewport, time and light rig in the capture receipt. Lock exposure for comparisons.
2. Fit directional shadow cascades to camera depth ranges, stabilize them in light space and blend across splits. Include displaced terrain and moving occluders. Verify contact bias under grazing light. Cache static regions and refresh only affected shadows when vegetation or actors move.
3. Combine near contact shadows, sky visibility and approximate bounced light within the live budget. Add height-dependent atmospheric scattering with distance and sun direction. Use localized dust volumes or particles where motion warrants them. Depth-test haze against the actual scene. Water reflection, horizon and sky must agree.
4. Preserve a clear foreground. At Fit, avoid haze obscuring labels. At ground level, use perspective and occlusion to reveal successive layers. Make cinematic camera travel optional. Respect reduced motion. Preserve user orientation and location through tilt, resize, inspector and Systems round trips.
5. Validate the same camera with fog disabled, shadows isolated, diffuse-only shading and the complete image. Record approximations separately for real-time and offline paths. Compare light direction, shadow attachment and depth separation across multiple regions.

**Exit.** Orbit through sunrise, side light and overcast setups. No detached shadows, cascade jumps, disappearing terrain or camera-induced zoom. Physically equivalent views may differ in noise and indirect light. Save side-by-side evidence and mark unresolved discrepancies.

## 10. E6 — Give Astra control and close the correction loop

Use the existing Workshop discovery and revision model and the host’s requirement and evidence tracking. Integrate operations through the prompt-driven Canvas entry point, including validation, preview, save and reopen. A tool reachable only from an engineering script remains incomplete.

**Before generation.** Extract the requested mood, physical scale, dominant forms, environmental history, interactive elements and required viewing distances. Ask only about unresolved choices that materially change the outcome. Record chosen defaults for reversible details. If the user wants fantasy or stylization, retain that direction explicitly. A declared exception can supersede a realism default. Preserve it through compaction and agent handoff. Never infer permission to retrieve assets from an artistic request.

**Discovery.** For each operation expose purpose, typed arguments, valid ranges, compatible surfaces, defaults, examples, cost estimates, unsupported cases and a preview query. Return a stable region or component ID with every observation. Give the director controls for formation strength, material scale, layer masks, scatter rules, support, disturbance, lighting and camera. Expose the live and offline capability difference before generating a candidate.

**Example task.** “Create a late-afternoon settlement beside a lake, with a high approach that reveals the town below. Make the ground feel loose under moving feet.” The director should infer ridge formation, grade, material response, view and movement tests. The user need not name geometry, shaders or simulation algorithms.

| Finding | Investigate first | Allowed correction | Proof to retain |
|---|---|---|---|
| A ridge looks painted | Depth, silhouette and side view | Change formation or displacement locally | Horizon and shadow move with the ridge |
| Ground sparkles when panning | World-space reprojection and material bands | Change filtering or roughness transfer | Reduced shimmer without loss of resolved structure |
| Steps appear airborne | Contact transforms and support samples | Adjust stance, grade or support | Gap closes across the full contact interval |
| Plants form a repeated lattice | Nearest-neighbor distribution and ID map | Change clustering, variation or eligibility | Reduced repetition with preserved paths and seed |
| Distant scene looks flat | Depth layers and atmosphere-off comparison | Tune extinction or composition | Better separation with unchanged foreground clarity |
| Still loses live detail | Depth, normals, material payload and worker receipt | Repair export or report missing capability | Same feature appears in both views |

**Run loop.** Freeze intent and baseline → capture evidence → assign one milestone per defect → bundle independent edits on separate regions → remeasure each → replay combined changes → run independent review → retain or roll back. Share captures across specialists. Run cheap geometry checks first. Escalate to a different view, strategy or specialist when evidence is ambiguous or a repeated edit stalls. Preserve proven local improvements at a flat total score. Recheck all previously passing criteria on the combined scene. A regression cannot replace the retained best.

Checkpoint before each expensive step. Bind receipts to the precise candidate and view. On restart reconcile existing results before retrying. A missing usage receipt remains unknown and follows the host’s recovery policy. Stop safely on cancellation, revoked authority, unavailable capability or an exhausted approved budget. Report the unmet requirement and retained revision. Never keep regrading unchanged images to chase a target.

**Exit.** Run a fresh prompt without technique hints, inspect the discovered capabilities and resulting edits, then inject one defect. Require automatic diagnosis, localized correction, new evidence and a preserved original. Pause, hand off, restart and verify no duplicated edits, events or charged calls. A synthetic fixture alone cannot qualify autonomy.

## 11. E7 — Test plan and decision rules

### Reproducible camera sequence

Use a repeatable route defined by world-space anchors and a fixed clock. Render an overview, a medium approach, a ground-level traveling shot, a close surface inspection, a low-angle silhouette and a reverse traversal. Include the original framing and one unseen angle. Compare each output with the same seed, camera, exposure and tick. Record real elapsed time separately from the simulation clock.

| Shot | Action | Required evidence |
|---|---|---|
| Overview | Fit all 30 projects, orbit, change window size | Stable placement, useful labels, no clipped targets or empty perimeter |
| Approach | Cross two level boundaries at constant speed | Continuous features, no visible tile swaps or sudden changes in apparent scale |
| Ground | Travel parallel to a slope and pass a supported asset | Occlusion, shadows, terrain joins and stable surface details |
| Close | Stop at maximum normal zoom, inspect an authored detail, turn the light | Native pixel crop, scale reference, material and depth passes |
| Motion | Walk, pause, turn, jump, cross a tile border | Before, stance, airborne, recovery and rewind frames with event IDs |
| Reverse | Return along the route, reopen saved state | Persistent anchors and traces, camera restored, no regenerated scene |

Start with 1280 × 720 for the clip comparison. Repeat at actual Canvas viewport size, high DPI, narrow 150% text and a 3840-pixel-wide cinematic output retaining aspect ratio. Report actual pixel dimensions. Review native images and real-time playback. Never certify interactive quality with a still or an upscaled screenshot.

### Independent challenge briefs

Freeze prompts and review rules before running. Keep a held-out seed and independent wording per setting. Never branch engine behavior on prompt text, project name, scene ID or benchmark seed.

| Environment | Required original scene | Particular failure to catch |
|---|---|---|
| Desert | Wind-shaped pass with a sheltered settlement and active travelers | Symmetric ridges, disembodied dust, flat sand at grazing angles |
| Forest | Wet ravine with a narrow crossing and a sunlit clearing | Floating roots, repeated crowns, uniform soil, broken sightlines |
| Coast | Storm-cleared headland with exposed rock and a tidal cove | Disconnected shoreline, unstable wet sand, water crossing supports |
| Snow | Windy high pass with rocky outcrops and a guarded trail | Snow on sheltered undersides, no wind response, incorrect tracks |
| Urban | Rain-darkened stepped district with a public square | Uneven stairs, unsupported entrances, water running uphill, repeated textures |
| Existing garden | Unchanged saved 30-project input with the wheel and routes | Lost identities, hovering feet, altered routes or broken handoff display |

Use archived replay first for technical isolation. Run fresh Astra generations through the signed-in app for artistic and autonomy claims. Use the same capability catalog for all briefs. Store attempt counts, usage, recovery and human interventions for every run, including failures. Publish success counts and the weakest case. Do not average a failed environment away.

### Proposed engineering targets

These are starting targets to validate against E0, independent of existing artistic scores. Record hardware, driver, viewport, device pixel ratio, refresh rate, power mode and resource tier. Freeze agreed values before the qualification runs.

| Signal | Starting target and measurement |
|---|---|
| Tile seams and joins | No visible holes, Z-fighting or detached edges through the entire traversal. Shared-edge disagreement below 0.5 projected pixel at the closest supported view |
| Ground contact | In calibrated close fixtures, unintended persistent gap or penetration below 5 mm and below one projected pixel. In legacy scenes report world and screen error, with no invented metric scale. Exempt only documented material compression or design intent |
| Camera stability | Fixed anchor drift below one pixel after a reversible tour at the same pose. Check projection scale separately from expected perspective foreshortening |
| Temporal detail | Compare a fixed-light, fixed-time moving camera with a high-detail reference. Reproject visible static patches by depth, excluding disocclusion and moving effects. Report p95 change and inspect worst frames. Reject new visible shimmer and detail loss |
| Interactive delivery | Reference tier target 60 Hz with p95 frame time ≤16.7 ms. Constrained tier 30 Hz with p95 ≤33.3 ms. Report p99, frames over 50 ms, input delay and any active degradation |
| Initial response | Compare cold and warm first controls separately. Investigate >10% median regression against the same-device baseline. Report app launch, stage mount and first detailed frame separately |
| Resource stability | Log resident memory, GPU allocations where available, visible triangles, texture bytes, pending jobs and cache evictions. After ten tours and teardown, require no accumulating live resources or orphan workers |
| Export | Same scene, time, lens, sun, scale and assigned materials. Verify saved PNG dimensions, unique filename, render time, worker exit and cancellation. No unreported loss of an authored layer |

Measure five alternating baseline/candidate runs per tier, including one cold start per build and a 30-second continuous tour per run. Record presentation timing separately from CPU submission and diagnostic GPU readback. Do not infer FPS from draw duration. If host or guest instrumentation cannot observe presentation, mark it unmeasured. Keep high-DPI labels intact during degradation. Prefer reducing invisible work, distant update frequency and secondary effects before sacrificing near detail.

### Local preflight

From the Foundry root with the development engine built and dependencies present, run the existing checks first.

```powershell
node --test canvas-engine/test/contract.test.mjs
node --test --test-concurrency=1 test/photographic-nature.test.mjs test/organic-master.test.mjs test/organic-workshop.test.mjs test/organic-meadow.test.mjs test/realism-environment.test.mjs test/realism-environment-audit.test.mjs
```

Use the consuming app’s pinned TypeScript bundler and declared peers for the other engine tests. Include the existing contact, adaptive, craft, cinematic and cinema cases. Run [the offline worker qualification](../canvas-engine/offline/README.md) for payload changes. Add dedicated tests for tile continuity, transport balance, surface filtering, event replay, support graphs, light agreement, transfer bounds and resource disposal. Run the same scenes through standalone and the actual external bundle. Compare camera and geometry before pixels. Preserve diagnostic logs on mismatch.

### Installed qualification and rollback

1. Follow the consuming repository’s change assurance workflow. Record source revisions, package integrity, renderer digest, worker inventory and the previous known-good package. Use an isolated qualification installation. Preserve user data and active jobs.
2. Verify Native Canvas with the optional package absent. Install the candidate and open the same saved world. Check all 30 controls, focus, selection, route direction, motion, pause, Fit, perspective, Systems exploration and Back. Model work activity only from authorized events. Label synthetic movement in evidence.
3. Test first use, interrupted creation, cancellation, guest restart, context loss, invalid payload, offline reopen and a failed worker. Confirm no duplicate calls or partial candidate promotion. Verify loading, resource recovery and a usable last-known-good view.
4. Save matched camera pairs and actual motion recordings. Review all six settings, complete independent scores, and verify per-criterion receipts. Run the previous build against an untouched copy of its own scene to prove rollback. Keep new revisions for recovery without rewriting older originals.
5. Disable a failing capability by version or restore the prior signed package. Maintain Native access and report unavailable features. Never silently certify output produced by a fallback.

### Evidence record for every milestone

```text
Milestone and owner
Frozen brief, essential decisions, allowed exceptions and required shots
Source and installed versions, engine and worker digests, device tier
Scene, revision, seed, units, camera, clock and asset hashes
Before, candidate and retained revisions with operation receipts
Failing control, measured outcome, visible proof and regression checks
Runtime profile, usage, retries, interventions and unresolved risks
Independent verdicts by criterion and links to exact evidence
Rollback verified, status and next unmet requirement
```

## 12. First implementation sequence

- [ ] **E0** Capture the existing garden, make the ridge fixture and record the current fixed-grid limitation. Agree on scale, feature discovery, sample semantics, receipt schema and benchmark hardware.
- [ ] **E1–E3** In parallel build tiled geometry, directional formation and a layered test material. First integration must show one real crest, a protected support and a ripple resolving at three distances in both modes.
- [ ] **E4–E6** Integrate event-driven deformation, atmosphere and autonomous diagnosis. Prove the same path handles a different substrate, interrupted work and an intentionally broken candidate.
- [ ] **E7** Qualify the signed installation and compare fresh environments. Resolve the weakest failed requirement, retain verified improvements and rerun affected plus held-out cases before declaring success.

The first review should show the moving ridge test, its reverse traversal and the same view under a different light. It should also include a broken control. If reviewers cannot tell whether displacement is present, improve the evidence before adding more effects.

## 13. Implementation and remaining qualification

The first delivery implements a vertical slice through all eight milestones. The exit tests above remain authoritative. A green build alone does not close a milestone.

| ID | Working path | Still required to close |
| --- | --- | --- |
| E0 | Immutable garden, derivative ridge, fixed cameras, host and standalone comparisons, signed local add-on and frozen Syncore snapshot | Common end-to-end evidence record with scale, all revisions, interrupted restore and region invalidation |
| E1 | Up to three local grids replace complete parent cells. Parent-edge interpolation, distance thresholds, pressure fallback, reusable buffers, exact sample reuse, drawn triangle queries and cinematic export | Asynchronous tile stream, temporal transitions, four-way seam traversal and subpixel error proof during movement |
| E2 | Seeded directional ridges, upwind shelter, bounded rain, wind and downslope sediment transfer. Placement masks protect routes and graded sites | Verify regrowth when relocating obstacles, drainage through connected channels, changing water levels and persistent edits across a growing world |
| E3 | Surface data drives displacement, shading, wetness, roughness and oriented detail. Cinematic mesh carries wet finish and fine relief | Full calibrated map sets and material filtering tests across substrates, near and distant temporal detail, consistent appearance in motion |
| E4 | Real triangle query distinct from continuous physical height. Authored impressions, replayable contact input and descending segment intersection with protected-area rejection | Connect animated feet and moving supports, continuous joint sweeps, persistent local compaction, dust and vegetation response. Airborne drones must stay exempt |
| E5 | Shared camera-aligned haze and 4K transfer with foreground protection, existing lighting and shadow path | Stabilized cascades, height-dependent volume, fog diagnostics and isolated shadow and illumination comparisons |
| E6 | Optional formation in the actual author, scoped ground edit, revision validation and review context. Direction remains optional on old scenes | Demonstrate discovery, localized repair and rollback with real defect evidence and no regression outside the affected area |
| E7 | Replayed 30 slots and nine links. Signed guest upgrade, both modes, camera, selection, restart, offline worker and adverse inputs | Six independent creative reviews, held-out motion and context recovery, sustained two-tier performance and rollback drill |

### Reproduce and diagnose

Use the host's pinned Three.js 0.186.1 and Zod 4.6.4 with the vendored package. A different Three.js in a parent folder can change every pixel slightly. Reject a comparison until the loader, pose, scale, shader time, light, device, image size and document hash agree. The live and offline paths use different light transport. Pixel equality applies to standalone vs embedded at equal interactive settings only.

Run the local preflight above plus the formation tests. In Syncore run both foundry-world-environment-edit and foundry-world-relief tests and the terrain, revisions and review API suites. Reject unstable contacts if rendered height differs from a ray cast on the current mesh, or if tile reuse changes normals, index ranges or rewind results. On a cache discrepancy restore the complete parent index before computing normals and recheck the cold build. See the Syncore qualification ledger under Environmental detail for measurements and evidence locations.

### Landmark entry regression

A project-route pass cannot prove a decorative path is connected. Check scenic paths separately, including their landings at the first tread. The .390 case in the consumer ledger showed a road ending at a padded rectangle with daylight to the platform. For a supported static approach, check the actual tread, width, orientation, slope, both sides of the turn and clearance against surrounding objects. Test the visible route from above as well as from the principal camera. A hidden segment warrants a different view. A missing segment requires geometry repair. Keep unresolved entries marked as such until contact is established. Never count a clearance box as evidence of access.

### Grounding and seam controls

On terrain with formation enabled, unraised land landmarks use a protected grade under the oriented footprint. Test contact at the center and all rotated corners, movement of the camera across the apron, and an unrelated control site. Check the surface from above to catch visible rectangular pads even when the model touches the support. Station slabs, floating, mounted, deck and legacy paths keep their independent support rules. The structural test checks visible grid area, face winding and interpolated height and normal continuity at all four boundaries during a pressure change. It cannot certify artistic fit or replace an instrumented moving camera test.

### Consumer checkpoint · 0.4.6

Syncore .391 and module 442 passed the installed control and geometry checks on one restored coastal design. The independent review scored 77/100, a minimum pass. The boardwalk connection and deck grounding improved across renderer revisions. The planted landscape and granular sand were visible, but staged landmark motion did not verify agent travel. Preserve this as a control and test live movement separately. Keep the open E0–E7 items in the matrix above until they have their own evidence.
