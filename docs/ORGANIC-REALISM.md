# Lifelike environments and characters

**Implementation runbook · 20 December 2026 · Development after R10**

[Start the first change](#first-implementation-change) · [Run the baseline](#9-operator-checklist) · [Check dependencies](#2-ownership-and-dependencies) · [Review a candidate](#review-photography-and-motion-independently) · [Record a decision](#record-one-decision-per-take)

A director should be able to describe a place, a person and an action, get an editable scene, and change the weather or performance without rebuilding it. When the brief calls for photographic realism, the shot must remain convincing in motion, in a close crop and under a second light. A deliberately illustrated brief keeps its own art direction.

**Start with one wet shoreline in motion.** Use it to prove that the same rock keeps its shape, surface detail, waterline and reflections as the camera approaches. Qualify a different environment before advancing to a portrait. Qualify the portrait before a full-body performance. Finish with a person interacting with the environment on a fresh brief.

Use the [existing film runbook](PRODUCTION.md) for direction and delivery, [offline tracing](REALISM.md) for reproduction and [verification status](STATUS.md) for recorded results. The [implementation record](#local-implementation-and-evidence) tracks R11–R20 against the exit tests below. They extend those workflows. A checked technical gate cannot award an artistic pass.

| If the problem is… | Start here |
| --- | --- |
| Unclear art direction, mismatched references or an unfair comparison | [R11 · Brief and controls](#3-r11--set-a-reference-standard) |
| Plastic materials, unstable detail or a lost edit | [R12–R13 · Shared foundation](#4-r12r13--build-the-shared-foundation) |
| Artificial terrain, plants, water or atmosphere | [R14–R15 · Environments](#5-r14r15--environments-first) |
| A doll-like face, sculpted hair or mechanical movement | [R16–R18 · People](#6-r16r18--people-and-performance) |
| A required human rescue, repeated attempts or expensive rerenders | [R19 · Direction and cost](#7-r19--agent-access-refinement-and-resource-use) |
| One good example and uncertain repeatability | [R20 · Qualification](#8-r20--prove-that-it-generalizes) |

## Local implementation and evidence

The following slices work in the source checkout. Technical evidence and artistic acceptance are separate. These development examples have been viewed and tuned. They cannot serve as unseen qualification cases.

| Phase | Available now | Still needs evidence or engineering |
| --- | --- | --- |
| R11 | The host can supply, search and request approved reference media by purpose, retain provenance and report missing categories. | The lake study has scale and surface photographs. It lacks a motion reference and an independent frozen trial. |
| R12 | `modeling/organic/master.mjs` retains a production and edit history. It splits paired UV edges, moves a protected patch across deformations, replays on reopen and derives three mesh densities. | Linear subdivision only. Automatic shot selection, crease treatment, projection and safe rig remapping remain open. A rest GLB cannot replace the animated source. |
| R13 | UV pigment, relief, roughness and optical roles are bound to the film. Face frames carry smooth and hard normals through deformation. A numeric swatch tests both charts. | No measured material calibration, general tangent-space interchange or full temporal aliasing qualification. |
| R14–15 | The lake, tide pools and meadow use seeded geometry in metres. Wind moves connected parts. Refractive water has absorption, depth-dependent waves and a separate primary mask for noise reduction. | Branches still read as triangles, rock facets remain at close range, and some flowers repeat. The sky and surface motion are approximations. |
| R16–17 | Two clothed adult portraits share facial controls, coordinated lids, corneas and gaze, skin, groom and textile channels. | Eyes and expression still look designed. Vertex clearance is weaker than continuous collision detection. No speech or full strand or cloth simulation. |
| R18 | A full-body transfer has authored supports, a moving deck, a grip and a release. The checks measure sampled contact, drift and selected triangle intersections. | Arbitrary terrain, object grasps, sitting and a mixed outdoor performance remain open. |
| R19 | A local [Workshop adapter](WORKSHOP.md) offers revision-bound edits. The native film tracer can reuse verified frames in a project-private checkpoint directory. | No default MCP exposure, installed app or live model qualification. Cache identity is conservative across film edits. |
| R20 | The host can compare takes, request blind playback, test a seeded negative, retain review history and reject insufficient evidence. | The automated reviewer tests use fixtures. The independent visual checks here used stills. No held-out repeats, real-time blind playback panel, delivery-resolution trial or photographic pass. |

### Reproduce the local checks

Run from the repository root after building TypeScript. Use a new output prefix and a trusted project-private working directory. The examples also accept a JSON object of controls. Use `environment`, `coast` and `meadow` before `humanoid` and `performance`.

```powershell
node examples/realism/save.mjs environment ../inlet
node examples/realism/save.mjs environment ../shore '{"view":"bank"}'
node examples/realism/save.mjs patch ../swatch
node --test --test-concurrency=1 test/organic-*.test.mjs test/realism-*.test.mjs
& $env:FOUNDRY_TRACE_PYTHON -I -B tools/offline/check-organic.py
& $env:FOUNDRY_TRACE_PYTHON -I -B tools/offline/film.py ../inlet.film.json ../frames --world ../inlet.world.json --width 896 --steps 1 --samples 128 --denoise --cuda --checkpoints ../study-cache
python tools/offline/film-encode.py ../inlet.film.json ../frames ../video --world ../inlet.world.json
node tools/organic/review.mjs inspect ../inlet.film.json ../inlet.world.json ../frames ../video
```

Use the pinned native interpreter and the encoder prerequisites in [Offline realism](REALISM.md). CUDA is optional. Reopen with a new output directory and the same checkpoint path. The tracer checks film, evaluated geometry and camera, frame, world, device, runtime, renderer code, requested quality, mask and depth. It still plans the shot and probes the device. Only complete entries with matching PNG and log hashes skip tracing. This cache assumes trusted local storage. Do not share it across projects. The source checkout's `tools/organic/README.md` explains review, scope, rights and rollback.

## 1. Diagnose before building

The two retained source trials used programmatically authored examples, a local RTX 3080 and a 24-frame cut at 12 fps, 896 × 504. Both encoded and decoded correctly. The 720p presentation images were separate renders. Neither trial demonstrated prompt-to-film autonomy or independent artistic acceptance.

| Observed in the saved productions | Hypothesis to test | First controlled change |
| --- | --- | --- |
| The inlet contains 297,252 triangles in 13 meshes. No mesh has UVs and no material carries a color texture. Large faces and repeated tree profiles remain visible. | Geometry density is concentrated in the wrong places. Material variation is missing inside surfaces. | Hold the camera and light fixed. Compare improved silhouette alone, material maps alone and both together on the same bank. |
| The only scene track translates one rippled water mesh. The water has metallic 0.4. Haze uses center-frame depth. | Reflections look plausible in one frame but the entire pattern slides. The shoreline lacks a response to depth. | Lock the camera. Compare still water, current translation and changing wave phase with fixed banks. Track a reflection and a submerged stone. |
| The portrait has 124,180 triangles in 24 meshes. It also has zero UV-bound meshes and zero color maps. One material carries the face scattering length. | Skin, lips and hair read as uniform surfaces. A more expensive integrator cannot supply missing facial structure. | Separate neutral clay, pigmentation, roughness, relief and scattering tests at the same exposure. |
| The eye has a modeled white glint. Head rotation and bust translation accompany four samples each for the upper lid, lower lid and lashes. | Highlights stay attached to the iris. The eyes, cheeks and mouth give few cues of attention or intent. | Hold the head still and move one softbox. Then hold the light still and change gaze, blink and expression. |
| Deformed positions replace mesh data and the offline converter removes rest normals. The bridge can select flat faces. The baked film loses rig authoring controls. | A good rest pose can turn faceted in motion or become expensive to repair. | Compare rest and deformed shading on a smooth bent patch, inspect the normal pass, reopen the editable rig and change a single control. |

Absence of UVs alone is not a failure. A spatially anchored procedural material can also pass. Each hypothesis above remains open until a controlled comparison supports it.

### Locate the cause of a weak shot

1. Inspect the silhouette and a neutral diffuse render from the delivery view and an oblique view. Problems that survive both belong to shape, pose or staging.
2. Keep the pose and camera fixed. Move a single light across the subject. A highlight that follows painted color, a fixed eye glint or a broken seam belongs to material or shading.
3. Freeze motion and relight under diffuse and grazing light. Compare noisy linear output with the filtered delivery. If only the filtered result looks waxy, repair reconstruction before adding detail.
4. Lock the camera and play motion alone. Then move the camera across a static scene. Separate deformation, contact and timing faults from level-of-detail changes or unstable sampling.
5. Compare the preview, traced source frames and decoded movie at the same times. If only the movie fails, investigate encoding, color or cadence. Retain the original geometry.
6. If a valid reference or a necessary control is missing, record exactly which one. Do not repeatedly regenerate the same shot while the failure remains unobservable.

## 2. Ownership and dependencies

| Package | Owner | Starts after | Exit artifact |
| --- | --- | --- | --- |
| R11 · Brief and controls | Direction and QA | Now | Locked references, film, test shots, negative controls and review plan |
| R12 · Editable organic assets | Scene and geometry | R11 | Versioned source, durable IDs and verified bake report |
| R13 · Material and light fidelity | Rendering | R11, integrate with R12 | Relightable patches and renderer parity report |
| R14 · Natural terrain and vegetation | World modeling | R12 | Editable terrain, grounded plants and stable camera travel |
| R15 · Water, weather and environment review | Simulation and lighting | R13 and R14 | Accepted shoreline and independently directed second environment |
| R16 · Facial structure, eyes and skin | Character modeling | R15 | Editable, independently reviewed adult portrait |
| R17 · Groom, clothing and expression | Character animation | R16 | Close-up performance surviving a head turn and relight |
| R18 · Full-body movement and contact | Rigging and dynamics | R17 | Clothed actor performing a grounded interaction |
| R19 · Agent access and production cost | Workshop and host | Interface design after R11, implement alongside each capability | Discoverable scoped edits, repeatable refinement and restart evidence |
| R20 · Generalization and release | Independent QA | R15–R19 | Unseen mixed shots, measured cost, decision and rollback record |

R12 and R13 can proceed in parallel against a shared patch fixture. R14 can use a temporary neutral shader. Do not certify environment quality until the integrated R15 test. Give one owner responsibility for the scene schema and one for the renderer bridge. Land one reversible operation and its tests per change. Use the existing P9 queue and P10 release workstreams when available. Track a missing dependency explicitly.

## 3. R11 · Set a reference standard

### Inputs to resolve once

| Question | What the director must retain |
| --- | --- |
| What should the viewer believe they are watching? | Intended style, place, season, time, action, emotion and the most important moment |
| Which details must survive? | Identity, scale, recognizable shapes, palette, permitted changes, prohibited shortcuts and protected components |
| What will the camera reveal? | Shot list, closest framing, screen size, lens, focus, movement, frame rate and delivery resolution |
| What should move and why? | Forces, support and contact, gaze target, performance timing and intended stillness |
| What can be used? | Original, supplied or permitted reference material, source and reuse terms, provenance of scans and textures, asset retention and export permissions |
| What makes a draft worth keeping? | Required visible outcomes, comparison references, tolerated compromises, resource authority and stop conditions |

Read the brief and recorded decisions first. Ask only about consequential unresolved choices. For a low-risk omission, propose a reversible default, record it and keep the decision distinct from verification. A request for lifelike output does not imply permission to copy a person's identity or redistribute an asset.

For each subject collect a permitted photographic reference for overall scale and light, a close view for surface response and a motion reference for timing. Record camera assumptions, rights and uncertainty. Keep reference media outside the package unless independently cleared for distribution. If no suitable reference exists, technical development can proceed. Mark photographic comparison pending.

### Freeze the baseline

Use a fresh local workspace for every new take. Retain the original film, world, editable sources, settings, native logs, images, MP4 and checksums. A regenerated example from changed source is a new take. Never overwrite the two historical controls.

| Control | Exact film SHA-256 | Render time on trial host | Review targets |
| --- | --- | --- | --- |
| Alpine | `8814567d613f80241693489d00ca75412babd7f03c8bc117d37429d1818a7067` | 112.77 s | Frames 0, 11, 23, snow line, near water, left rocks and distant trees |
| Amber | `e33b20167cd8f214aee925d05f5109d003ffbbe17ec181a873fed0adb28673bf` | 195.97 s | Frames 0, 10, 11, 12, 23, both eyes, scalp, chin and neckline |

These timings cover trace jobs, not authoring, model calls or encoding. The two films have different sample costs. Compare each against its own settings. Record world and renderer digests separately because a film can be relit without changing its bytes.

The initial review set should include the frozen control, an intentionally defective example and a permitted real reference. Mix their order. Reviewers must recognize a seeded failure such as a floating rock or stationary catchlight before their review can qualify the corresponding capability.

## 4. R12–R13 · Build the shared foundation

### R12 · Keep forms editable through delivery

**Touchpoints** — `src/types.ts`, `src/scene.ts`, `src/archive.ts`, `src/assembly.ts`, `src/geometry*.ts`, `src/rig.ts`, `src/production.ts`, GLB adapters, Workshop sessions and the Playground.

1. Retain a versioned authoring master above the baked film. Preserve units, stable component and surface IDs, rest topology, transforms, bind pose, landmark coordinates, seam groups, procedural parameters, seeds, guide curves, shape deltas and dependencies. Reuse existing archive and assembly identities. A mesh index is not a durable ID.
2. Record each asset's origin and restrictions. Accept procedural, hand-edited and approved imported assets through the same validated interface. Convert to metres and Y up once. Measure a known dimension after conversion. Keep untrusted paths, scripts and executable shader code out of scene data.
3. Add subdivision with boundary and crease controls, local remeshing, projection back to the high-resolution surface, and feature masks. Separate overall proportions, medium forms and fine relief. Preserve landmarks and edit history. Remap skin weights, UV seams and guides, or reject that operation with affected IDs.
4. Derive proxy, working and final meshes from the same master. Choose detail from projected feature size and closest shot. Use stable instance IDs and transition hysteresis. Do not reroll placement on camera changes. Protect silhouettes, eyes, fingers, wet edges and contact zones when simplifying.
5. Save a bake manifest mapping source revision, components and generated channels to each derivative. List approximations or lost controls. Preserve older films and GLB delivery. Reject unsupported required channels explicitly before export.

**Exit test.** Split a seam, reshape one protected-border patch, undo, redo, save, restart and re-bake. Compare unchanged component digests, landmark drift in millimetres and screen pixels, material IDs and deformation at intermediate times. Force an ambiguous remap and confirm the previous master is untouched. Move the camera across a detail change twice and check for outline jumps.

### R13 · Make materials survive light and motion

**Touchpoints** — `src/material-layers.ts`, `src/paint.ts`, `viewer/three.mjs`, `viewer/cinema.mjs`, `src/passes.ts` and `tools/offline/{film-plan.mjs,film.py,stage.py,bridge.py,daylight.py}`.

1. Define typed base color, roughness, tangent normal, height, displacement and optical channels with units, scale, color space, filtering and wrap rules. Support UV and object-space mappings. Preserve scalar defaults. Decode color once, keep data channels linear and validate map sizes and hashes before allocation.
2. Recompute normals and tangent frames from deformed positions while respecting hard edges, mirrored transforms and UV seams. Compare against a smooth analytic patch at rest, mid-bend and recovery. Test that pores, grain and cloth weave do not slide during deformation.
3. Bind profiles for stone, leaf, water, skin, eye, hair and cloth to surface IDs. Inspect each with a common diffuse sphere, reflective sphere and color chart under controlled lights. Save the resolved shader parameters. The preview may approximate an effect when clearly labeled. A promised final effect cannot silently fall back.
4. Add physical exposure controls, calibrated light intensity, white balance and highlight recovery. Retain a linear frame or targeted linear crops before filtering. Compare raw, denoised and encoded output. Test dark surfaces, glancing angles, wet highlights and high-contrast edges. Track clipping and temporal noise separately from detail.
5. Align preview, reference passes and final tracing at identical frame times, shutter intervals, film gates and crop. Compare projected landmarks and silhouettes, accounting for lens blur and disocclusion. Test zero aperture and closed shutter first. Confirm a path-traced moving reflection using an off-camera object.

**Exit test.** Rotate the light on one wet rock and one deforming fabric patch. The surface pattern must stay attached while the reflection moves. Check at native resolution with lighting effects both enabled and disabled. Reject stale maps, an inverted tangent basis, hidden missing texture and false renderer receipts. An image difference alone establishes only that an input changed the output.

## 5. R14–R15 · Environments first

### R14 · Landforms, plants and surface variation

Start in `examples/realism/landscape.mjs` and `environment.mjs`. Move reusable operators into the shared geometry and modeling APIs. Keep the example as a consumer. No branch should depend on a particular scene name, species, seed or camera.

| Build | Required behavior | Adversarial shot |
| --- | --- | --- |
| Landforms | Sculpt large drainage and fracture patterns first, then erosion, talus, soil and shoreline deposits. Blend strata, slope, moisture, altitude and exposure in world units. | Raking light across a ridge, then a side move past a cliff. Reject triangular shading, texture stretching and disconnected streams. |
| Rocks and ground | Generate coherent mineral grain, fractures, worn edges, contact staining and wetness. Attach debris to the evaluated displaced surface. | Low camera beside a wet boulder. Rotate a light, lower water and check the exposed edge, support and reflection. |
| Vegetation | Generate branching structures, canopy density, leaf orientation and translucency. Vary species, age, health and growth in response to moisture, slope and light. Reuse instances with stable variation. | Travel from one nearby plant to a distant slope. Check repeated silhouettes, root contact, cross-card artifacts and level changes. |
| Motion | Use a shared time-varying wind field with local shelter, branch stiffness, lag and recovery. Apply different responses to grass, large branches and leaves. | Hold the camera, send one gust, then remove it. Roots stay fixed and nearby plants respond coherently without synchronized oscillation. |

Run positive and negative controls. Inject a repeated tree row, unsupported boulder and discontinuous terrain seam. Local checks should identify the affected instances and frame ranges. A reviewer should still judge the plausibility of the overall distribution.

### R15 · Water, weather and scene coherence

1. Replace whole-surface translation with a height or wave field evaluated at world position and time. Compute normals from the same evolving surface. Keep the bank fixed. Vary amplitude and direction with wind, depth and obstacles. Limit high frequencies using the projected pixel footprint.
2. Model a dielectric interface, transmitted light, absorption with depth, underwater geometry and wet shore transition. Preserve scene reflections. Add foam, wakes or splashes only when the brief and motion call for them. Test shallow and deep areas with identical bed material.
3. Introduce spatially varying atmospheric density and light scattering along relevant camera, shadow and reflection paths. Keep current depth haze as an explicit preview option. Verify consistent visibility of the distant ridge in air and reflection. Treat clouds, sunlight, wind and shadow direction as one weather state.
4. Render the same scene at low sun, diffuse overcast and hard midday. Separate fixed-exposure comparisons from artist-adjusted exposures. Inspect snow, foliage, dark rock and water highlights. Do not hide clipped snow by darkening every future shot.
5. Run the same operators on a second landscape with different ecology and scale. Use a fresh brief and seed with no code edits between trials. Reserve a third location for blind qualification.

**Environment gate.** Require a wide establishing view, a low moving shot, a waterline close-up, a fixed-camera gust and a second light. Review full speed and frame by frame. Confirm that surface highlights move differently from the bank, submerged geometry has continuous depth cues, shadows meet objects, and wind responses retain their cause. If only one composition works, mark that composition demonstrated and the capability open.

## 6. R16–R18 · People and performance

Use original, clothed adult subjects with permitted references. Preserve individual variation in proportion, skin tone, age, hair type and movement. Record a requested stylization as intent. Avoid fitting every character to a single idealized face.

### R16 · Head, eyes and skin

**Touchpoints** — `examples/realism/portrait-face.mjs`, `portrait-geometry.mjs`, `humanoid.mjs`, shared mesh and rig tools, offline material and lighting adapters.

- **Structure.** Build skull and jaw proportions, orbit depth, cheek and brow planes, nasal wings, lip volumes, ear folds and neck attachment before pores. Use a consistent landmark set and expression-safe edge flow. Permit controlled asymmetry and identity-specific shape edits. Approve a neutral clay turnaround at front, three-quarter, profile and from below.
- **Eyes.** Replace modeled glint geometry with light reflected by a transparent curved cornea. Separate iris depth, pupil, sclera, tear meniscus, inner corner and lashes. Rotate eyeballs around measured centers. Couple lid motion to the globe. Animate gaze toward a stable target and let the head follow. Do not force convergence on distant targets.
- **Skin.** Separate pigmentation, vascular variation, roughness, pore direction and region-specific scattering. Start with measured scale, then calibrate cheeks, nose, lips, forehead and backlit ear under neutral light. Use thickness cues where appropriate. Keep the existing homogeneous medium as a named low-cost approximation. Check source winding and deformation before volume rendering.
- **Causal tests.** Move the softbox with the head still. Remove it and check the reflected highlight disappears. Sweep gaze independently of the head. Inspect eye contact and lid closure at the motion extremes. Vary one skin property at a time, including a matched pair where only the scattering term changes. The earlier skin-role comparison changed multiple properties.

**Portrait gate.** Inspect native-resolution crops, untextured profiles and ungraded moving views for at least two distinct identities under two lights each. Check that the same identity survives profile, blink, jaw opening and side light. Require stable pores, visible lid thickness, believable gaze and no eye or tooth penetration. A flattering frontal still cannot close this gate.

### R17 · Groom, textiles and expression

**Hair and brows.** Replace solid hair masses at close range with scalp-bound guides, density and direction fields, parting, tapered fibers, fine flyaways, clump variation and occlusion. Preserve roots through shape edits. Give curls, braids, facial hair and short hair distinct controls. Couple rendered fibers to guide motion. Add longitudinal and azimuthal scattering or document the approximation. Blend to cheaper distant views without popping or losing the hairline.

**Clothing.** Define panels, seam attachments, thickness, material grain, tension, compression, fold scale and layered collision. Add woven response and fine fuzz at appropriate distances. The fabric should hang differently from a rigid shell and slide over the shoulder without passing through it. Check the underside of the chin, collar, earrings and loose hair during turns.

**Performance.** Build controls for gaze, lids, brow, cheeks, mouth corners, jaw and breathing with pose-dependent corrective shapes. Combine a deliberate look, change of focus, breath and expression into one action. Use timing from a permitted reference. Preserve intentional pauses. Avoid independent random movement on every control. Add tongue, teeth, lip seals and phoneme timing when speech is required. Coordinate audio with P8.

**Exit test.** Turn the head, look down, blink, smile slightly and return to rest. Inspect both sides and a backlit silhouette with motion blur disabled. Verify roots stay bound, strands settle, cloth recovers and the lid, lash, lip and neck surfaces remain valid between authored keys. Reopen the master, lengthen the pause and reproduce that change without replacing the face or groom.

### R18 · Full-body motion and a shared physical world

Start from [rigging](RIGGING.md), [dynamics](DYNAMICS.md) and `src/clearance.ts`. Reuse inverse kinematics, weighted skinning, shapes, contact reporting and sampled caches. Add anatomical joint frames and limits, twist distribution, muscle and soft-tissue correctives, hand and foot articulation, moving contact surfaces and collision between deforming actors and garments.

| Performance | Measure | Review |
| --- | --- | --- |
| Stand, turn and walk over uneven ground | Planted foot travel relative to support, toe and heel timing, penetration depth, body acceleration and support changes | Weight transfer, balance, stride variation, stopping and settling |
| Reach, grip, lift and place a prop | Fingertip gaps, object drift during grip, grasp and release ordering, contact normals | Anticipation, finger curl, effort, object weight and follow-through |
| Sit, look up and rise | Seat contact, cloth stretch and recovery, joint limits, hand bracing | Pelvis support, natural spine and shoulder sequencing, face and gaze continuity |
| Walk through wind beside shallow water | Relative timing of actor, cloth, hair, plant motion, reflections and disturbance at contact | One plausible world with consequences that follow the action |

Use matching timestamps for constraints and rendering. Sample centers, actual shutter times, contact boundaries and adaptive intermediate times where surfaces move rapidly. Escalate uncertain near contacts to continuous tests for the implicated pair. Distinguish intentional touching, soft compression and interpenetration. Retain support-relative witnesses, signed gaps where defined, affected components and unresolved intervals. A proxy collision pass alone cannot certify rendered mesh clearance.

**Exit test.** Demonstrate a clothed actor from head to foot and in a hand close-up. Change body proportions, retarget the same action and repeat on another surface. Preserve the earlier portrait quality, body identity and contact events after saving, restarting and re-baking. Keep full-body qualification open until these shots pass.

## 7. R19 · Agent access, refinement and resource use

### Make each capability available as it lands

Extend the existing Workshop discovery, session and director contracts in `tools/workshop/`. The proposed verbs below describe responsibilities, not commands available today. Use the same validated operations in human tools and agent calls. Keep permissions, provider selection, user decisions, metering, task recovery and acceptance with the consumer.

| Operation | Input and return | Refusal test |
| --- | --- | --- |
| Discover | Supported authoring and rendering features, backend, loss modes, example, expected cost and current permissions | A machine without the native runtime never advertises a successful native trace. |
| Inspect | Exact revision, part IDs, time interval, camera and pass. Return a crop, context view, diagnostic and linked source. | Stale frame, missing ID or inaccessible resource. |
| Propose | Named defect, scoped edit, protected IDs, expected visible effect, cost estimate and allowed fallback | Ambiguous target, edit outside scope, unsupported bake or unapproved asset. |
| Preview | Derive a candidate on a copy. Render the least costly views able to disprove the hypothesis. | Mismatched world, changed camera in a controlled comparison or incomplete sample range. |
| Keep or restore | Independent after-evidence bound to the exact candidate and regression checks against the retained best | Duplicate edit, unverified improvement, identity change, broken contact or lost requirement. |

At every phase, give the director a short outcome-only prompt without naming the tool. Inspect the recorded discovery, selected operation, actual edits and viewed frames. Repeat with an explicit tool request only as a diagnostic. If manual invocation works and discovery fails, fix the catalog, authority or orchestration before changing the renderer.

### Correction loop

1. Carry the original brief, constraints, approved references, unresolved questions and retained best through restart, context compaction and handoff. A design answer cannot close a verification item.
2. Store each finding with its criterion, severity, source revision, affected IDs, frame interval, evidence, suspected cause and expected improvement. Collapse multiple symptoms only when they share a cause.
3. Prefer local geometry and timing checks. Ask an independent reviewer about unresolved visual judgments. If the view is ambiguous, request a better angle or a diagnostic pass before changing geometry.
4. Try the smallest supported correction. Validate unchanged IDs and compare against the same frozen camera, lens, light and sample policy. If the hypothesis fails, keep the stronger version and choose a different mechanism. Do not spend another full render on an identical edit.
5. Recombine improvements only when their dependencies agree. Re-evaluate combined contacts, illumination and visual quality. Separately successful components can interact badly. Promote the combined revision only after fresh review.
6. Stop on verified acceptance, cancellation, authority exhaustion, uncertain usage, an unresolved creative decision or no remaining supported strategy. Report the best retained result, named blocker and smallest capability needed. Preserve unverified work as a draft. Fixed effort stays fixed. Adaptive effort can redistribute approved resources without changing permissions.

### Cost and restart strategy

- Start with silhouette, neutral materials and annotated depth. Compare expensive details using selected native-resolution crops. Review motion at low sample counts. Use full tracing for promoted candidates, adverse views and the final continuous shot.
- Profile preparation, USD conversion, renderer startup, rays, filtering and encoding separately. Measure peak RAM, GPU memory, temporary disk and retained evidence. Test geometry reuse and persistent trusted workers against cold-process isolation before adopting either.
- Integrate P9 range scheduling. Estimate frame, shutter, sample and geometry costs before admission. Stream bounded chunks. Key each reusable result to the evaluated source dependencies, time, camera, lights, world, solver cache, renderer code, device, denoising and sample settings. Preserve the original film digest on every receipt.
- Interrupt before and after commit, corrupt a frame, change a light and reopen. Reuse only verified unaffected work. An unchanged replay must issue no provider request. Never resubmit an uncertain request without reconciliation. A cache hit must not grant permission to access a new project.
- Report time and resources **per accepted second**, including discarded edits, failed attempts and manual interventions. Compare matched hardware, quality, shot and settings. Do not count an unaccepted draft as cheap success.

## 8. R20 · Prove that it generalizes

### Evidence required for one candidate

Use the existing production, trace, delivery and review records. Add missing links to them rather than building another scoring service. A source change invalidates affected proof. A change to the brief or rubric invalidates the corresponding acceptance decision.

| Evidence | Minimum content |
| --- | --- |
| Intent | Original brief, protected details, allowed style departures, reference provenance, approved decisions and unresolved items |
| Lineage | Master, candidate and parent digests, authoring controls, asset versions, world, cut, solver and bake losses |
| Imaging | Device identity, renderer and shader versions, lights, camera, exposure, time samples, raw and processed crops, contact sheet and delivered movie |
| Motion | Normal playback, relevant intermediate samples, disocclusion and contact witnesses, earliest failing frame and uncertainty |
| Review | Blinded order, criterion, observed defect, severity, confidence, exact evidence, disagreement and final disposition |
| Efficiency | Elapsed time, peak resources, receipt-backed usage, attempts, reuse, explicit interventions and outcome |

### Review photography and motion independently

Use these eight questions as evidence prompts for the consumer's existing criteria. Map them before seeing results and retain that mapping. They do not create an extra numeric score. Where a question is irrelevant, record why and use the brief's equivalent. Never mark an unobserved requirement as passed.

| Question | Evidence | Example of a material failure |
| --- | --- | --- |
| 1. Does the shot preserve the intended subject, style and action? | Brief alongside the full cut and prior accepted version | The edit improves lighting by replacing the character or hiding a required action. |
| 2. Do proportions, structure and scale make sense? | Clay views, profile, landmarks, scale references | A facial feature floats in profile or the distant forest reads as miniature. |
| 3. Do surfaces behave like the intended substances? | Matched relights and close crops | Painted catchlight, metallic water or welded hair highlights. |
| 4. Does light explain depth and contact? | Shadow, reflection and exposure controls | Objects float, shadows contradict the source or important snow detail is lost. |
| 5. Do the details belong together? | Wide, medium and close views with reference | Identical repeated plants, mismatched wear or equally sharp noise at every scale. |
| 6. Do movement and interactions have credible causes? | Full-speed playback, trajectory and contact evidence | Foot skating, a rigidly translating lake or a gaze that misses its target. |
| 7. Does quality hold over time and viewpoint? | Alternate camera, frame steps and decoded comparison | Sparkling textures, disappearing strands, changing identity or a cut that hides the failure. |
| 8. Does the finished shot read as the requested level of realism? | Blind comparison with references and prior draft, first at viewing size then at native resolution | Technically correct parts still read as a toy, mannequin or miniature when the brief calls for life. |

A defect blocks when it materially contradicts the brief, breaks physical continuity or invalidates required evidence. A preference for a different hairstyle, lens or palette is optional unless the brief makes it essential. Record the most revealing frame and the expected remedy. An unobservable detail requires new evidence. A second opinion is justified by ambiguity or disagreement, not by disliking a verdict.

For a numeric consumer using the prior professional and exceptional bands, retain **80/100 professional** and **85/100 exceptional** with all eight applicable criteria passing and no unresolved required defects. An explicit higher target wins. A high aggregate cannot excuse a failed criterion. A numeric score alone cannot establish photographic realism. Report mechanical verification, perceptual verdict and autonomous completion separately.

### Trial matrix and release decision

Proposed starting coverage, subject to approved resources. Freeze it before the trial. These are qualification cases, not permanent generation limits.

1. **Development controls.** Replay the retained lake and portrait. Change one variable per comparison. Require a defect ledger showing what became better, what stayed unchanged and what regressed.
2. **Unseen environments.** Have an independent author hold back two briefs with different climate, scale and foreground materials. Include one without water or mountains. Include camera motion, a change of light and an interaction with weather.
3. **Unseen adults.** Use two distinct subjects and performances with different hair, skin, lighting and clothing. Include a close face and an uninterrupted full-body action with hands and feet visible.
4. **Mixed shot.** A person navigates unfamiliar ground, interacts with an object, then reacts to a change in their surroundings. Require a visible cause and response across actor and environment.
5. **Repeatability.** Run each held-out brief twice with independent seeds and no technique hints. Record first attempt and final outcome for every run. Report failures, abstentions and range of results. A human rescue becomes an assisted run. After tuning against a failure, retain it as a regression and replace it in the holdout set.
6. **Delivery review.** Start at the matched 896 × 504, 12 fps baseline for cost comparisons. For qualification use the requested delivery settings. When unspecified, propose a continuous 1080p shot at 24 fps long enough to show anticipation, action and recovery. Do not upscale the baseline or repeat frames to manufacture evidence.
7. **Independent review.** Randomize candidate order. Hide model, version, cost, previous scores and intended winner. Review once at normal speed before revealing crops. Require time-coded observations. Provide alternate angles on request. Escalate a disputed material defect to a separate reviewer or authorized human. Keep the original verdict.
8. **Release.** Report each case separately. For an autonomous claim, every declared case must meet its agreed target without corrective user prompts. Record the actual pass fraction and sample count. Test the selected host build, fresh installation, old-project migration, rollback, permission boundaries, offline reopen and [distribution](LICENSING.md) separately. A local source pass authorizes no publication.

### Record one decision per take

```text
Brief and approved style
Required action and protected details
Reference IDs and rights
Base → candidate → retained revision
Input, world, cut and renderer digests
Question being tested and one controlled change
Views, times, receipt IDs and output paths
Observed before / after / unchanged / worse
Physical checks and uncertainty
Independent verdict and unresolved criteria
Cost, elapsed time and interventions
Decision — keep / revert / inspect further / blocked
Next owner, smallest next test and rollback point
```

## 9. Operator checklist

### Today’s executable baseline

From the Foundry source root, use the installed project dependencies and the pinned offline interpreter described in [offline setup](OFFLINE.md). The following checks are local. They do not invoke an agent. Run the native probe only when that interpreter and host Playwright are available.

```powershell
npm.cmd run build
if ($LASTEXITCODE) { throw 'Build failed' }
node --test --test-concurrency=1 test/realism-film.test.mjs test/realism-environment.test.mjs test/realism-humanoid.test.mjs test/rig.test.mjs test/dynamics.test.mjs
if ($LASTEXITCODE) { throw 'Baseline failed' }
python -B tools/offline/daylight.py
if ($LASTEXITCODE) { throw 'Lighting controls failed' }
python -B tools/offline/check-film.py $trace
if ($LASTEXITCODE) { throw 'Native mirror or evidence test failed' }
```

Use the [trace and encode sequence](REALISM.md#reproduce-from-the-source-tree) for fresh output. Start with a single frame. Preserve controls, use a separate destination and compare the resulting digests. Before a wider run, estimate expense from measured elapsed time including conversion and rendering. If interrupted, preserve evidence, verify completed outputs and identify the last safe checkpoint. Current incomplete temporary ranges cannot be assumed resumable.

### First implementation change

- [ ] Save an immutable view of the wet left bank, a diffuse control and a grazing-light control. Record film and world digests, part IDs, target crop and exact frames. Include one held-back angle.
- [ ] Add a minimal editable patch that bends across a UV seam. Give it a stable surface ID and a known normal field. Prove the current failure before changing conversion.
- [ ] Recompute the deformed shading frame with seam and crease awareness. Bind roughness and relief at physical scale. Keep the old material path readable. Check preview, trace and reopening.
- [ ] Check a changed map, moved light, stale binding, reflected transform and a deliberately flat-shaded negative control. Require surface detail to stay attached and the highlight to move. Inspect the held-back angle.
- [ ] Apply the same change to an unrelated fabric sample using data alone. If a special case for the lake is required, return to the shared interface.
- [ ] Record the independent comparison and resource delta. Keep the old master until the new patch clears its gates. Then proceed to the wider environment.

### Rollback and completion

Keep new authoring and tracing paths opt-in while unqualified. On migration, write a new version beside the original, verify the preserved source and re-open both. On regression restore the prior accepted pointer and compatible reader, preserve the disputed candidate and failure evidence, and invalidate its dependent deliverables. Never downgrade a requested final render without surfacing the loss.

Track each package as **planned**, **implemented**, **locally verified**, **artistically accepted**, **host qualified** or **released** with evidence and date. Update the [status ledger](STATUS.md) at each transition. End a work package only when the next owner can reproduce its exit test and explain its known limitations.
