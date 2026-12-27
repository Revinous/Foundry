# Production workflow for photographic scenes

Implementation runbook · 20 December 2026 · Development checkout

For the next milestone, start with [P0 in the implementation runbook](PHOTOGRAPHIC-IMPLEMENTATION.md#start-here). It assigns the four capability workstreams and defines how to verify them in the consuming application.

## Mandate and definitions

A director describes an environment, subject, action and photographic treatment. The host preserves that intent while the artist can inspect, assemble, light, animate, diagnose and revise a scene. A user must be able to change one choice without losing unrelated approved work. Preserve other styles. A stylized scene does not owe anyone a photographic appearance.

Use the [organic implementation record](ORGANIC-REALISM.md), [Workshop](WORKSHOP.md), [interchange profile](GLB.md) and [production workflow](PRODUCTION.md). The workflow is informed by [Sakkas's forest study](https://80.lv/articles/studying-short-forest-scenes-with-dimitris-sakkas) and [terrain scattering in Houdini](https://www.sidefx.com/docs/houdini/heightfields/scattersop.html). Separate the lesson about placing good assets in layers from the artist's particular choice of forest, camera and effects. Never require three tree types or fog for every prompt.

Each milestone needs an executable operation, a consumer reachable by the artist, a saved editable result, diagnostic feedback, a negative check and a receipt from a real use. Mark authored, wired, exercised offline, live, installed and visually accepted separately. No totals substitute for this chain.

## Baseline, constraints and sequence

1. Retain the original inlet, meadow, coast and two faces under separate immutable identifiers. Preserve briefs, seed, camera, frame ranges, exposure, scale and image hashes. The lake control is a 395,575-triangle snapshot and a 24-frame 896 × 504 clip. Its density is a historical measurement. Never enforce that complexity on future scenes. Keep the small test fixture inexpensive.
2. Reproduce the reported sparse canopies, synthetic ground, specular noise, repetitive flowers, angular cliffs, stiff eyes and hands before touching the corresponding builder. Save a reference view, close view and relight. Record asset, distribution, geometry, material, light, sampling and framing as distinct possible causes.
3. Freeze the capability contract before parallel work. Native transport owns numeric compilation, geometry owns persistent controls and prototypes, ecology owns placement, the media host owns asset authority, finishing owns optical response and compositing, Syncore owns grants and work state. Every owner publishes actual capabilities and limitations. Missing capabilities remain visible.
4. Execute 1 and 2 concurrently with 4, the diagnostic part of 5 and the host part of 6. Start 3 against the prototype API with a portable mesh path. Join 1–3 on a repeated stand. Join 4–5 on a swatch with a cutout and a relight. Join all six in Workshop and in the director. Run environments before adults. Keep old film, GLB and studio routes open.
5. Use new output directories, a project-private render cache, existing pinned interpreters and no credential copies. Reserve one large GPU trace at a time. Record failed work and discarded candidates in cost. Suspend on missing usage, uncertain delivery, revoked grants or resource exhaustion. Never buy quality by changing acceptance.

## Shared contracts and integration tests

- Creative source. A versioned metre-space Y-up recipe references stable semantic IDs, parents, transforms, attributes, prototypes, masks, materials, guides, constraints, random streams, time and references. Mesh triangles are valid evaluated geometry. Preserve higher-level instructions above them. Random streams derive from identity. Reordering one population must not reroll another.
- Workshop. Extend the existing discover, create, parameters, inspect and bake operations. Discovery gives editable controls, units, ranges, compatible combinations, estimated impact, and errors. Adapters return the same film text and world binding, plus a private capability manifest. Never accept source code, file paths or shell commands in artist data. Preserve the last certified output when an operation fails. Replay identical requests without duplicating revisions. Reject stale bases, prototype cycles, invalid units, ghost assets, unknown controls, orphaned references and silently ignored edits.
- Evidence. Bind trial, brief, reference lock, revision, exact film and world hashes, selected views, native module identity, device, exposure, render options, frame images, motion checks, reviewer input digest and usage. The review input must be what the artist actually saw. Preserve raw and finished output separately where a grade is used. Revalidate dependencies after reopening. Different renderers cannot silently share a qualification.
- Permissions. A model may recommend search, import, edits, renders or export. Only the host authorizes them. Reading a private image does not authorize sending it externally. Admission and cost remain with Syncore. An application session may not elevate rights by loading an archived project.
- Acceptance. Compare matched camera and light for repairs. A composition change also needs a locked alternate-view inspection. For every operator, test a valid save/reopen, invalid inputs, an interrupted operation and an unchanged neighbor. A fallback may preview only if labeled, accepted by policy and measured against the master. Required loss blocks delivery.

## 1. Native rendering access

Owner · Offline film plan, worker, stage, Mitsuba bridge, checkpoints and trace receipts. Keep the verified command-line isolation boundary.

1. Inventory installed native plugins, backend variants and pinned file identities. Distinguish discovery from successful execution. Probe a small CPU scene and an opted-in GPU scene. Reject missing plugins before accepting an operation. No silent GPU-to-CPU substitution.
2. Keep shared static shapes and immutable identical appearances in renderer-native groups. Instantiate with a per-placement transform. Material overrides, animated meshes, negative determinant, visibility and different shading or media must preserve semantics. If incompatible, split the batch or report loss. Never reuse normalized world geometry under another transform.
3. Support varying-radius native curves for stems, needles, flyaways and fibers. Author bends in local space. Check endpoints, bounds, curvature, taper, motion and shutter poses. Keep editable control points with a tessellated delivery option. Probe near, far, edge-on and under backlight. Test endpoints and self-shadowing, including the open ends of native splines.
4. Preserve thin two-sided leaf optics and spatial cutouts. Keep color data, coverage and transmission separate. Validate holes, reverse side, patterned shadow, cutout/volume interaction and clipping across scales. Transparent geometry cannot occlude mask evidence as if solid.
5. Expose truthful albedo, normals, depth, motion, coverage and object identification. Separate measured transport passes from raster estimates. Preserve numerical precision and document spaces, units and invalid pixels. Compare silhouettes against the beauty render at occlusions. A missing pass disables the corresponding operation.
6. Record unique geometry, realized copies, primitive counts, estimated and peak device memory, load and trace time, sample count, energy outliers and shader failures. Compare with an expanded control using the same camera. Prove repeated copies reduce actual geometry submission. Invalidate caches after renderer changes.

Exit · A scene with shared asymmetric objects, a distinct override, moving copy, curve and leaf shows correct primary visibility, reflections and shadows. Reopen the exact input. Damage one entry to force a selective rebuild. Show the host callback can request each verified capability.

## 2. Editable and scalable modeling

Owner · The organic authoring master, scene and assembly identities, deformation and interchange adapters.

1. Support control cages, profiles and paths with named knots, taper, branching, attribute interpolation, material zones and constraints. Keep analytic curve or patch data until the target requires discrete geometry. Provide extrude, sweep, loft, taper, bend, twist, surface project, scatter and edit-local-region operations. Model assembly and part replacement must preserve original units.
2. Add feature-preserving subdivision, boundary and crease weights, high-resolution projection, displacement, collision proxies and named protected landmarks. Maintain separate UV islands, local normals, rig weights, bind pose and deforming samples. Reject ambiguous remaps. Include signed fields and volume-to-surface conversion for erosion and soft organic forms where justified.
3. Estimate screen error over the entire move, including closest approach, reflections and shadows. Select preview and final derivatives with stable thresholds and hysteresis. Keep contact points and the silhouette. Detail changes must not swim across frames. Compare rendered overlays, silhouette error, landmark drift and UV continuity.
4. Keep prototypes independent from placements. A shared edit updates all inheritors. A local exception forks only the intended branch. Preserve material, botanical age and wind variation. Persist structure during undo, redo, application restart and transfer between agents. Export an explicit approximation report for GLB, including animation, masks, curves, instancing and shader layers.

Exit · Reopen a branched specimen, a flower and a groom. Edit one guide and one shared surface, perform a local override and compare unrelated hashes and all shutter positions. Roll back each edit independently. A changed winding, zero radius, detached root or lost skin binding must not commit.

## 3. Procedural ecosystems

Owner · Reusable fields, population and growth tools in modeling/nature, connected to film builders and Workshop.

1. Establish terrain in physical units. Generate signed distance to water, slope, aspect, elevation, shade, drainage, fertility, substrate, disturbance, shelter and wind fields. Use stable IDs and reproducible sampling. Support authored masks and exclusions. Expose field ranges, histograms and placement rejection reasons.
2. Define species as growth rules, life stages, resource preferences and competition distances. Use stratified candidate placement with local spacing and clustering. Place canopy, younger trees, shrubs, fallen wood, grasses, flowers, litter, scree and sediment separately. Cover zones continuously without paving the land. Respect exposed ridges and wet boundaries.
3. Give specimens irregular trunks, root flares, branch whorls, dead limbs, asymmetry, drooping sprays and light-sensitive foliage. Preserve the intended species and climate. Propagate shared gusts through trunk, branch and tip with delayed bending. Keep roots fixed, prevent rigid synchronized movement and measure screen-space popping.
4. Compose from the intended cameras. Inspect foreground, middle and background densities, gaps, repetition, ground visibility, silhouette, focal clearance and parallax. Allow localized secondary populations in actual world coordinates. Do not fill a deliberate clearing or use camera-facing tricks that collapse on another view.
5. Reuse these rules for erosion, terraces, coastal fracture, wrack, tidal waterlines and wetness. Meadows need varying flower phenology, natural patch boundaries, bent stalks and rooted hedges. Use water depth, shore attenuation, wavelength, absorption and reflected continuity for water. Allow isolated edit of each meaningful factor.
6. Screen terrain intersections, identify floating or buried specimens, validate root transforms, waterline leaks, stable density, protected paths and contacts. Benchmark different seeds and sizes. Cache cells and instance templates, avoiding a fully expanded duplicated forest in every frame.

Exit · The same tools handle alpine woodland, a dry meadow and a rocky shoreline with no mandatory trees. Compare planted and sparse variants in matched views and relights. Test a fourth unseen biome, localized clearing, growing world boundary and wind inversion. Confirm unrelated zones remain stable.

## 4. References, models and scans

Owner · Source host, organic reference resolver, archive and GLB import, material catalog.

1. Break the brief into visual questions. Request evidence for relative size, distribution, close surface structure, light, motion and identity as applicable. Prefer supplied files, then approved libraries and rights-aware metadata lookup. Ask about recognizable identity, locality or unclear style only if necessary to resolve material ambiguity. Preserve unanswered questions and reasons for abstention.
2. Search by approved terms only. Record title, publisher, source URL or catalog ID, digest, role, attribution, grant, expiry, usage and retention. Keep inspection, model disclosure, derivative creation, distribution and training distinct. Do not grant external access from an internal file read. Reject executable content, redirections outside scope, oversized payloads, missing bytes and changed or expired evidence.
3. Offer the director reference thumbnails and measured observations with camera and uncertainty. Compare against at least two views if perspective is ambiguous. Use reference traits to guide construction. Reference images cannot stand in for rendered proof. A still cannot demonstrate motion. Clear ephemeral media on release.
4. For a licensed model, validate imported geometry, transforms, real-world scale, materials, texture channels, rig, winding, anchors and collision bounds. Use the existing GLB profile with explicit loss reports. Preserve opaque originals separately. Generate a neutral diagnostic render and derivatives. Reuse by immutable identity. No automatic scripts, paths or unknown material execution.
5. Provide local searchable asset inventory, substitutions, separate editable and display assets, attribution export and revoke-on-reopen checks. Measure one known dimension and inspect a moving light. Changing an asset invalidates the linked population and visual judgment while unrelated work survives.

Exit · Demonstrate supplied and lookup paths, a permitted model reused by two placements, a wrong-unit model, stale rights, modified image, forbidden secondary use and missing motion reference. Trace at least one concrete reference observation through a visible change.

## 5. Material, light and compositing pipeline

Owner · Authoring materials, film world bindings, native shaders, linear finishing and encoding.

1. Expose named layers for color, roughness, metallic response, normal/bump, displacement, cutouts, thin transmission, anisotropy, absorption and scattering. Support measured textures and deterministic procedural fields. Vary mapping frequency, orientation and physical extent. Keep coverage and optical density separate. Do not interpret data channels as sRGB. Test linear midtones and overbright values.
2. Use physically meaningful wear, wetness from water height and substrate, lichen, soil blending, cracks, veins and dust. Tie maps to local coordinates so texture stays on deformed surfaces. Confirm response under frontal, grazing, opposing and overcast lights. Preserve authored dry and polished surfaces and test UV seams.
3. For people, check skin scattering and pores at realistic scale, iris through cornea, lid and tear-line contact, gaze convergence, flyaway hair, fabric structure and motion at joints. Measure grip, wrist, ankle, elbow and foot contacts over motion. Do not promote a flattering still with broken performance. Include multiple adult identities.
4. Add sun size and direction, image-based lighting from approved linear maps, sky, bounced light, aerial perspective, depth fog, focus, shutter and controlled highlight roll-off. Rotate the environment without swimming geometry. Show a neutral version, clean material view and final grade. Keep occlusion, shadow and volumetric transport distinct.
5. Composite with explicit linear-space operations, film-bound grade, exposure, white balance, local masks, curves, saturation, contrast, bloom and display transform. Save unclipped source data and settings independently. Check edge leakage at occlusions and prevent double fog or double gamma. Show before/after pixels and cost without retracing unchanged geometry when possible.
6. Measure water noise away from boundaries and on moving highlights at matched samples. Use temporal comparisons on valid correspondences. Guard texture contrast, glints, silhouette coverage and noise across shots. Review the encoded image, avoiding clipping and excessive compression.

Exit · Render calibrated swatches, a moving outdoor camera and two portrait lights. Reopen the grade. Confirm independent finish changes preserve shape, identity, motion and protected color. Check frame-to-frame stability at delivery resolution. A grade alone cannot repair a structural failure.

## 6. Syncore orchestration and creative direction

Owner · Syncore film director and official SDK runtime, Foundry Workshop, organic review and trace. Integrate at the registered source consumer identified in Syncore's FOUNDRY_FILM ledger. A source trial does not qualify the installed app. Keep normal Studio, generic task and alternate provider behavior intact.

| Ordered decision | Required evidence | If inadequate |
| --- | --- | --- |
| Resolve the intended subject, style, action and invariants | Original ask, constraints, open questions and purpose | Ask for consequential missing context |
| Reference study | Approved images or explicit gaps and uncertainty | Request permitted context or label a study |
| Tool readiness | Current discovery, grant, limits and actual capabilities | Identify missing tools before guessing |
| Block and stage | Camera, units, rough coverage, depth and protected subjects | Adjust framing, scale or composition |
| Build assets | Isolated silhouette, physical dimensions, appearance and motion | Repair the specimen before mass placement |
| Populate and animate | Placement, growth, occlusion, contact and continuity | Correct the smallest affected population |
| Material and light study | Close surface, alternate lighting and environment response | Fix underlying optics first |
| Render and composite | Raw and graded image evidence and technical checks | Reuse unchanged passes, revise the affected step |
| Independent assessment | Blinded observations and answer per criterion on exact take | Abstain when viewing evidence is missing |
| Refine | Defect, expected visual delta, target, measured result, retained best | Switch strategy when a different cause is indicated |
| Deliver and reopen | Editable archive, assets, frame and video receipts, saved verdict | Preserve failures, withhold unproved claims |

Store decisions and unresolved obligations using the authoritative host. Use existing SDK admission and usage receipts. Check the original brief and exclusions before every request and on handoff. Never expose the workspace, credentials or arbitrary commands to an author. Model output is untrusted proposed data. Validate structured operations against the discovered schema, ensure concrete changes, and reject edits to protected identities. Preserve an append-only event before a provider call and receipt afterward. Fail closed on ambiguous completion. Reconcile a pending attempt before another call. On reopen, recheck scope and hashes before resuming the first unfinished step. An offline verification cannot spend.

Dynamic effort may change technique, camera, detail, evaluation cost or number of proposals within authorization. No hardcoded artistic pass count. If repeated evidence identifies an unsupported operation, return it to the owning workstream and retain the best candidate. Distinguish exhausted resources, insufficient context and technical limitations. The generator cannot sign its own artistic verdict. No single score overrides failed requirements.

## Trial matrix and qualification

Freeze prompts without implementation hints before generation. Keep the same brief and matched comparison views for revisions. Treat tuned examples as development controls. Never count them as fresh holdouts.

| Control | Brief | Close and adversarial inspection |
| --- | --- | --- |
| Forest | A mature alpine forest around a cold mountain lake in low morning sun. A still pocket of water reflects the peaks. | Exposed soil, canopy distribution, branch silhouettes, glints, close shore and flight past a trunk |
| Meadow | Wind crosses an old fenced meadow of red poppies and pale flowers in warm late light. | Plant repetition, fence join, true root contact, crossing wind and backlit petals |
| Coast | Low tide among weathered volcanic sea stacks. Reflective channels run between broken rocks under a marine sky. | Wet edge, rock fracture, erosion, water continuity and side light |
| Adult portrait | A candid quiet expression from a clothed adult turning toward a window. Preserve identity as the gaze settles. | Hairline, cheek, lid, catchlight and opposite view on both identities |
| Adult performance | A clothed adult lifts an object, steps sideways and sets it on a second support. | Grip, load, step, contact, independent limbs and follow-through |

1. Rehearse headless discovery, permission denial, replay, invalid operations, corrupted pixels and renderer rejection. Verify scope and model availability from the actual session. Lock input hashes and write outside both product trees.
2. Start with inexpensive real previews. Give the model its own exact pixels and controls. Record author choices, observed defects, predicted change, outcome, total tokens, elapsed time, interventions and failed candidates. A parameter selection over an authored template is an assisted workflow. Do not call it unconstrained generation.
3. Independently review original and challenger in randomized order without prior scores. Include a seeded failure control. Check intent, structure, surfaces, light, cohesion, action, continuity and realism. Require all relevant criteria and genuine photographic plausibility. Report professional 80 and exceptional 85 bands separately. A still assessment cannot certify movement or the final clip. A failure of a required criterion blocks promotion even at a high score.
4. Keep matched diagnostic frames at 896 × 504 and the original cadence. For final qualification, inspect native 1080p 24 fps or requested delivery, full motion at normal speed, difficult crops, a relight and a second view. Preserve editable and delivered hashes. Derive decoded frame counts, image deltas, timing and drift. Run two previously unseen environments and two different adult performances twice with independent seeds and an unseen mixed interaction. Retire any tuned holdout.
5. Repeat at the owner of each failed requirement. Verify previous gains after every correction. Track memory, cache hits, geometry expansion, elapsed time, image quality and usage per accepted second. Stop only for a real unresolved dependency, exhausted authorization or an independently supported pass. Log what remains blocked without replacing the previous best.

## Release and recovery

Run the source build and serial tests, native CPU and GPU comparisons, Workshop integration, Syncore assembled paths, package content and documentation checks. Smoke both legacy and new productions after restart. For installed qualification, pin the exact renderer and adapter, package the candidate, verify in the signed-in app with a new and resumed run, and verify revocation. No automatic publication. The private source tools remain outside the public bundle until licensing, portability, storage and host review are complete.

Roll back by disabling the optional host entry, restoring the retained revision and prior film/world binding, and reopening with the matching native build. Never overwrite original masters, approvals or previous judgments. Keep old texture and source paths immutable and invalidate only derived caches with changed dependencies.



## Field record · 20 December

The following records development trials. They do not waive any gates above.

| Boundary | Demonstrated | Remaining proof |
| --- | --- | --- |
| Transport | Pinned CUDA and scalar paths. Four tapered curve examples, tested thin leaves, cutout checks, checkpoint recovery, homogeneous diagnostic first-hit depth. Dense stands can combine shared shapes with streamed batches. | Native multichannel AOV, full volume and cutout depth, portable films on more GPUs. PFM did not carry multichannel output. EXR did not finish in the diagnostic window. |
| Geometry | Editable recipe, near and far populations, shared and individual prototype changes, curves, oriented placement and replay. Independent storage and traversal checks prevent one repeated mesh being charged as many permanent copies. | General artist topology, arbitrary organic sculpting and robust policy for close detail transitions. |
| Ecosystems | Mixed conifers and understory, rocks and cushions, folded flowers, blades and shoreline interaction. Geometry, material and local wind controls are discoverable. | Ecological fidelity, independent rules for new biomes, high-frequency and long-range variation, more natural geological erosion. |
| Sources | Local catalog, measured GLB dimensions, loss checks, immutable ID placement, deduplication, rights and expiry. Supplied and authorized lookup hooks from the earlier source host remain available. | Live trials did not authorize external photos. No public web asset fetch in the director, calibrated scan library, automatic branch remeshing or human reference matching. |
| Look | Saved unfiltered and filtered radiance, neutral and graded output, hash-checked redisplay, physically sized scene, softbox flag, wetness, scattering and optical detail controls. | Motion-stable fine edges, physically verified material matching, regional color pipelines, volumetric hair, cloth and tendons. |
| Direction | Live SDK author and new blind reviewer turns, host-side editable controls, usage and evidence receipts. Developer CLI, resumed local baseline and offline failure tests. | Live tests used a source caller and manually coordinated releases of new capabilities. No installed UI, unattended production certification, independent human panel or cross-model agreement. |

### Repeatability

Seventeen proposals were compared against retained inputs for the same six briefs. Eight revisions were preferred. Two carry proposals changed the action duration, keeping frame index 14 but changing the action. Exclude both comparisons. A new guard rejects mismatched normalized times on timed pairs. The later carry shots used 14 of 31 frames on both sides. Sampling and light varied among proposals. These are creative comparisons, not isolated operator benchmarks. No comparison established photographic quality. No new full-speed qualification followed from the still votes.

The second forest exceeded the browser-style per-process allowance at both lower and higher sampling in the pinned host. An independent 256-sample render finished. Hybrid grouping forecast 110.37 MB of mesh payload instead of 195.76 MB for the same 3,179,361 evaluated triangles. A new pinned host test with an explicitly admitted larger share of the same aggregate budget completed. Measure both process and aggregate use before wider rollout. The third forest again improved relative preference. Angular foliage and mountain surfaces remained visible. The second coast archive has two collapsed wet-rock triangles. Keep the older bytes only for retrospective inspection. The current cleaned recipe has a different digest.

### Next dependency gates

1. Hold exposure, output size and framing. Compare procedural assets against one explicitly licensed, measured specimen in the same light. Resolve at least one close, medium and distant view. Measure projection error, texture scale and repetition. If a stronger asset is decisive, expand the library and asset authoring path before requesting more scalar edits.
2. Reconcile primary-ray atmospheric coverage with fine branches, optical transmission, lens and shutter. Native transparent and volume measurements must be validated before displacing the existing raster path. Compare the linear source, filtered result and final frame for edge loss and color spikes.
3. Separate geometric contact from visible supporting force. Obtain a calibrated, authorized anatomical reference or manually authored anatomical master for proportional review. Add deformable pads, muscle and fabric tension. Require an unoccluded thumb view and a side view of the loaded torso throughout the lift.
4. Run an unattended fresh brief against the measured capabilities and require all missing obligations to survive app restart. Hold final approval for a human blind screening and a new held-out subject. A scope requiring reference material must fail explicitly when none can be licensed or supplied.
