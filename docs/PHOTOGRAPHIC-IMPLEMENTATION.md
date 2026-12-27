# From procedural studies to photographic scenes

Implementation runbook · 21 December 2026 · In progress · Foundry source checkout

Use this document to assign work. [Photographic production](PHOTOGRAPHIC-PRODUCTION.md) describes the earlier implementation and experiments. [Workshop](WORKSHOP.md), [ecology](ECOLOGY.md), the source-only organic review guide in `tools/organic/README.md` and [licensing](LICENSING.md) explain the existing interfaces. Paths below start at the repository root. Commands use PowerShell. Proposed fields, test files and capabilities are work to implement. Never advertise them as available before discovery and verification succeed.

## Start here

For ongoing digital human work, use the [Foundry Humans assignments and checkpoint log](HUMANS.md). The environment and shared qualification obligations below remain in effect.

**Original first assignment P0.** Prove that a proposal outside the six supported material fields can reach a saved, reviewable candidate without changing the retained original. Use one measured specimen on a small patch. Begin with a failing test. Do not start with four full renders.

**Outcome.** An artist can request an unfamiliar environment or clothed adult performance, inspect what the engine can build, change one weak feature, and reopen the result with the same source, decisions, provenance and motion. Visual qualification requires fresh evidence from the exported result. Preserve deliberately stylized work.

### What prompted this work

The December 20 trials used authored scenes and separate author and reviewer turns from the same model family. Eight proposals were preferred in 15 aligned comparisons. Two more differed in action timing. Zero established photographic quality. The forest improved three times and still showed geometric crowns. Across 258 sampled poses the carry rig passed its contact checks, yet a viewer could not see convincing grip pressure or weight transfer. These facts determine the first experiments. They are neither universal thresholds nor training labels.

| Assignment | Deliverable | Depends on | First observable proof |
|---|---|---|---|
| P0 | One reversible, typed non-material correction | Existing source | Change one placement, replay, reject stale evidence, restore |
| P1 | Measured assets and scan ingestion | P0 contracts | One authorized specimen under a second light at three distances |
| P2 | Biological growth and terrain relationships | P0 contracts | Local clearing edits one region without rerolling the rest |
| P3 | Physical surfaces and diagnostic passes | P0 contracts | A matching dry and wet patch with traceable raw and finished frames |
| P4 | Face, hand, fabric and load deformation | P0 contracts | Same skeleton and camera with visible contact deformation |
| P5 | Consumer integration, retention and recovery | Start after P0, join P1–P4 | One previously unsupported correction survives a cold restart |
| P6 | Environment qualification | P1–P3 and P5 environment path | Forest, meadow, coast and sealed holdout assessed |
| P7 | Human performance and final qualification | P4, P5 and P6 environment report | Two portraits, loaded movement and unseen performance assessed |

After P0, run P1, P2, P3 and P4 independently against small fixtures. If three workers are available, run P1–P3 while the integrator prepares P5. Start P4 on the first free worker. Finish environment trials before live human trials. A failed environment must remain failed in the combined report even if actor work succeeds.

### Assignment rules

1. Read the assigned section, its prerequisites, the current code and nearest tests. Record the starting revision and a digest of relevant local changes. Preserve unrelated work. Use an isolated private output folder per trial. No live call or new asset acquisition is necessary for the first test.
2. Name the failing behavior and the value or image that would falsify the proposed fix. Freeze that control first. Add a test through the existing entry point. Capture why it fails on the old implementation.
3. Implement the smallest complete path through editable source, evaluation, renderer, receipt and reopen. Extend the same path for the other cases in the assignment. A screenshot, exported triangle mesh or helper-only test cannot close an assignment.
4. Assign one integrator to shared files. Workers return a proposed descriptor, fixture and integration test. The integrator owns `src/index.ts`, shared types and validators, Workshop registration, review journal, package allowlist and the consuming application. Keep leaf logic with its owner. Never regenerate unrelated build output into a patch.
5. End each handoff with the record below. Include failing cases. If an input is missing, name it precisely, leave the gate open and continue independent tasks. Read retained state and receipts on restart before issuing any new operation.

```json
{
  "assignment": "P1",
  "state": "planned",
  "baseRevision": null,
  "invariant": "An unapproved derivative never enters a saved placement",
  "changedPaths": [],
  "dependencies": ["P0"],
  "reproduction": [],
  "checks": [],
  "retainedTake": null,
  "candidateTake": null,
  "evidence": [],
  "unresolved": ["A measured specimen has not been selected"],
  "nextAction": "Run the existing catalog test and freeze its output"
}
```

Use this as a handoff summary in the existing change ledger. Store private proofs separately by digest. Track implementation, offline tests, native render, live authoring, installed use and visual acceptance independently. Never infer a later state from an earlier one.

## P0 · Freeze the contract and prove one correction

**Read first.** `tools/organic/direct.mjs` resolves a host configuration, `tools/organic/library.mjs` stages static placements and `tools/workshop/organic.mjs` owns builders. `tools/organic/session.mjs` currently restricts proposed edits to named material fields on a unique owner. `tools/organic/evidence.mjs` checks outputs. `tools/organic/blind.mjs` evaluates judgments. Keep old material records readable. Preserve the existing plan lock and negative control.

1. Reuse the generated GLB fixture in `test/organic-library.test.mjs`. Place the same measured specimen twice, protect the second instance and freeze the scene, film, world, parent transforms and reference grants. This fixture verifies plumbing only.
2. Add `test/photographic-correction.test.mjs`. Request a translation of the first instance along its allowed ground axis. At present the material-only path should reject it. Verify the refusal and an unchanged retained take. Include a second case where both instances share a material and neither may be silently recolored.
3. Define a versioned edit union in the existing proposal path. Decode legacy records without rewriting them. Add one explicit placement variant. Bind to the exact base take, revision, source and catalog locks, stable target ID, operation, expected old value and affected dependencies. Resolve IDs against the frozen source. Reject unknown properties, stale values, out-of-bounds coordinates, non-finite numbers, protected ancestors, ambiguous IDs and unexpected shared effects.
4. Keep placement authority with the host. It validates the operation against the approved catalog, creates a candidate configuration and rediscovers its identity. A changed placement can change the stage lock. Never reuse the old identity against that configuration. Keep the comparison brief and reference permissions fixed. A changed brief or new rights scope requires a separate plan.
5. Copy on write. Save an immutable candidate beside the retained source. Bake it using the same Workshop path. Compute the observed change set and reject unrelated mutations. Confirm both nodes still share their unchanged prototype and only the expected world transform moved. Include source-to-image ID mapping or a verified projection on the patch so the reviewer can locate the change.
6. Extend the existing reviewed operation key to cover all outcome-changing inputs. Replaying an identical completed operation returns its saved candidate and consumes no new call. A conflicting replay fails. A crash after submission with uncertain usage must reconcile before retry. Concurrent proposals compare against the retained revision at promotion.
7. Freeze a distinct, deliberately damaged comparison under matched presentation. Run the existing review path with injected observations first. Demonstrate rejection, retention, an accepted controlled case, cold reopen and restoration. Inject a stale frame, tampered result, wrong target, changed protected item and missing usage separately. Keep the old material path green. Controlled acceptance proves the transaction only.

**Contract to extend.** The following is a proposed edit payload inside the existing trusted operation. The host binds the evidence, permissions and source separately. Do not treat the example values as scene defaults.

```json
{
  "version": 1,
  "kind": "placement.translation",
  "targetId": "card0",
  "space": "parent",
  "units": "m",
  "expected": [-1, 0, 0],
  "value": [-0.8, 0, 0]
}
```

Use distinct variants for later edits to a prototype, region, surface or deformation driver. Each declares its input units, supported bounds, dependencies, estimated work, protected targets, editable scope and exact observable effect. Discover capabilities from the current backend. An unavailable operation returns a reason and possible alternatives. Never forward executable expressions, paths, permissions or arbitrary configuration patches from a creative model.

**Exit.** A fresh process reads the same retained and candidate IDs, a duplicate request makes zero extra paid calls, an old material-only fixture reopens and a missing critical artifact prevents promotion. Publish the typed interface and a passing fixture to all workers.

## P1 · Measured models, scans and reference observations

**Owner.** Extend `tools/organic/library.mjs`, `references.mjs` in the same directory and the existing GLB import boundary. Coordinate placement changes with the P0 integrator. Read [GLB interchange](GLB.md) before altering any profile.

**Question.** Does a better specimen fix the defect with placement, light and camera held constant? Begin with a known-size stone or bark sample. Use a synthetic wedge with one asymmetric landmark and a known dimension for automation. Obtain an authorized real specimen for visual qualification. A generated wedge cannot qualify scan quality.

1. Separate observation, model import and derivative creation. Accept project-approved local catalog IDs. Keep the trusted host responsible for paths, origin, creator, original-byte digest, usage receipt, expiry, attribution and permitted operations. Resolve required roles through `resolveReferences`. A surface image can inform a material without granting permission to ship it. Add tests for scope change, expiration after discovery, revoked disclosure, altered bytes, redirects outside approved scope and asset size limits. Remote lookup stays unavailable unless an approved host actually supplies it.
2. For an existing scan, preserve immutable input and record capture scale, axes, coverage, known distances and uncertainty. For source photographs, add an optional isolated reconstruction adapter only after the import path works. It must report camera calibration, registration residuals, withheld views, masks and holes. Use a scale marker independent of the reconstruction. Without a qualified adapter, ingest a measured model or explicitly report reconstruction unavailable.
3. Validate transformed bounds in metres, units, winding, normals, tangents, UV islands, non-finite values, invalid indices, duplicate faces and zero-area triangles. Stage the existing lossless static subset first. If a texture or rig would be lost, report the unsupported feature and preserve the source. Never silently turn a textured scan into a flat object.
4. Build versioned derivatives from the master. Record the repair mask for filled holes, separate baked light from reflectance where justified, preserve fine silhouettes and contact anchors. Generate near, middle and distant representations by projected error. Store the conversion settings and source digest. Changing a derivative must never edit the captured master.
5. Measure one withheld landmark and dimensions after placement and cold reopen. Record signed errors in metres and projected pixels against the manifest tolerance and calibration uncertainty. Evaluate three view distances with the same optics and a second illumination. Compare visible surface response, silhouette and contact. Check a moving camera across each representation change.
6. Place the same asset twice. Change just one placement, then make a separately approved prototype edit. Verify fan-out only on the intended instance set. Revoke permission, reopen and attempt re-bake and export. Block restricted reuse, retain the audit history and identify which placement needs replacement.

**Deliver.** A private specimen manifest, loss report, permitted derivative list, source-to-placement mapping, neutral and relit frames and attribution preview. Add `test/photographic-specimen.test.mjs`. Test denied derivation and known wrong scale before any costly render. Missing rights or calibration leave real-specimen qualification open.

## P2 · Living populations, geology and terrain

**Owner.** Extend `modeling/nature/stand.mjs`, `terrain.mjs`, `motion.mjs`, `meadow.mjs`, `moss.mjs`, `surfaces.mjs` and `shore-check.mjs`. Keep the lake, meadow and coast examples as callers. Use `modeling/organic/master.mjs` where persistent authoring is needed.

**Question.** Can the same rules generate a dense stand, an open meadow and a treeless shore without naming a benchmark? Build a tiny sloped tile crossing one moisture boundary. Include a planted specimen, a naturally recruited one, uncovered ground, a protected path and a neighboring tile.

1. Expose inspectable fields for elevation, slope, aspect, sunlight, drainage, soil depth, wind exposure, disturbance and inundation. Record units, local coordinate transforms and dependencies. Derive humidity or habitat suitability only when inputs justify it. Make authored masks overrideable and explicit. Show each field as a diagnostic map on request.
2. Implement seeded recruitment, establishment, competition, age, mortality and succession. Use stable spatial IDs and independent random streams for species, topology, surface and motion. Separate suitability from density. Bound collision checks by local neighborhoods. Use a border region large enough for the widest competitor. Compare neighboring tiles built alone, in reverse order and together.
3. Build an editable branch hierarchy with growth direction, gravity, taper, light competition, age scars and loss. Attach twigs, needles, leaves and seed heads to the parent frame. Sample growth stage and damage coherently within a plant. Distant crowns need continuous coverage as fine detail disappears. Measure projected crown area, silhouette continuity and repeated profiles through a camera move.
4. Root understory, fallen wood, litter, mineral fragments and moss to the evaluated surface. Derive the ground layer from available light and substrate. Test high- and low-canopy cases. Preserve deliberate clearings. In a meadow, vary bloom stage, leaf curl, clump size and stem stiffness. Freeze wind to separate geometry repetition from synchronized motion.
5. Reuse terrain fields for drainage, sediment, erosion, exposed strata, fractures and shore deposits. Tie wet bands and rock contact to the same water surface used in shading. Do not force a plant layer on bare rock. Reject collapsed faces before export and after displacement. A repaired mesh gets a new digest. Keep the archived coastal failure unmodified.
6. Preserve the editable growth hierarchy above evaluated triangles. Choose geometry, curves and shared instances according to actual backend support. Measure resident prototypes, evaluated instances, peak memory, trace time and cache reuse separately. Protect against sudden expansion when a backend cannot share geometry. Do not lower density silently to fit a budget.
7. Edit a clearing, expand the world, change one season and reverse wind. Verify unaffected cells outside the declared influence region by stable ID and local transform. In motion, roots stay attached, branches bend relative to their parents and distant detail has no popping. An empty or arid region is a valid output.

**Deliver.** A tile and border fixture, growth graph, population statistics, protected-region diff, close and wide views, wind clip and performance comparison. Add `test/photographic-habitat.test.mjs`. Compare real observations of size distribution, spacing, canopy openings and shape variation where available. Never optimize for a universal tree count.

## P3 · Surface response, light and diagnostic images

**Owner.** Start at `src/material-layers.ts`, `src/passes.ts`, `src/finish.ts`, `tools/offline/film-plan.mjs`, `surfaces.py`, `daylight.py`, `native-depth.py` and `grade.py` in the offline directory. Integrate through the native worker and matching display path. Coordinate any schema revision with the integrator.

**Question.** Is an artifact present in geometry, light transport, sampling or finishing? Start with the `patch` builder. Use an asymmetric UV marker, a neutral surface, folded cloth, one thin cutout, a wet boundary and a grazing light.

1. Declare texture purpose, color space, physical repeat size, channel packing, tangent convention and coverage. Decode reflectance once. Keep roughness, masks, normal and displacement data linear. Validate orientation with an asymmetric normal pattern. Check seams, mirrored UVs, nonuniform transforms and bent surfaces. Preserve appearance on reopen.
2. Map dry and wet substrate response, roughness variation, layered specular, micro-normal and displacement to measurable controls. Separate leaf coverage from thin transmission. Use thickness and absorption for water where supported. Carry the same water height and velocity into shoreline contact, reflection, refraction and wetness. Preserve scale when the camera moves.
3. Probe native outputs individually using a tiny known scene. Required diagnostics include scene-linear beauty, albedo, world normal, depth and stable object or material ID. Add motion vectors and volume coverage as their own capabilities. Record channel type, units, coordinate space, sample time, filtering and invalid-pixel convention. Do not pass an opaque first-hit diagnostic off as transparent coverage. The prior multichannel output attempt remains unqualified.
4. Validate camera rays against known plane distances, a cutout with a background object, thin twigs and fog. If a channel is unavailable, retain the verified existing diagnostic with its scope labeled. Keep unsupported claims open. Reject channel reorder, wrong dimensions, stale camera, truncated files and non-finite radiance.
5. Separate raw light transport, denoising, exposure, color transform and final grade. Save linked images at each boundary. For sparkle, repeat the same view with independent sampling seeds and a higher-sample reference. Track outliers in the affected mask and detail loss along a known fine edge. Check the time sequence for boiling texture. Blurring a glint or removing a silhouette fails.
6. Compare diffuse, grazing, backlit and overcast cases. Require the effect to follow the moving light and remain anchored to deformed geometry. Compare native and display previews and describe visible approximations before using the preview for approval. A grade change must leave the underlying film and scene geometry intact.

**Deliver.** A channel capability table, raw and final swatches, error masks, short moving-light sequence, provenance and resource log. Add `test/photographic-optics.test.mjs` and a native probe where needed. A passing synthetic texture test does not establish an available native rendering pass.

## P4 · Faces, skin, clothing and carrying weight

**Owner.** Extend `modeling/character/` for identity and facial response, `modeling/performance/` for motion and contact, `src/rig.ts` for common binding and `src/motion-check.ts` for shared diagnostics. Use the existing portrait and performance builders. Keep the two subjects synthetic, clothed adults. Use approved anatomical studies or an independently authored master for visual calibration.

1. Freeze neutral landmarks and identity separately from pose, expression and camera. Represent eyelid rims, tear line, corneal surface, jaw, lips and cheek volume as linked structures. Drive both eyes toward a shared target. Make lid shape follow gaze, continuous through blink closure and reopening. At frontal, three-quarter and profile views test gaps, intersections, unstable reflections and changes to unrelated identity landmarks.
2. Attach skin detail and groom roots in persistent surface coordinates. Vary pore scale, skin response, strand grouping, hairline and flyaways by region. Under a moving light, inspect specular response and shadow continuity at the eye, lip and hairline. Preserve the two identities across expressions. A single flattering view cannot close this case.
3. Define the motion events before changing the pose. Use approach, initial contact, opposed grip, transfer from support, lift, carry, set-down and release. Freeze prop dimensions, contacts, handedness, mass assumptions and timebase. Compare empty and loaded versions at matched events, then test another grip width. Preserve intent when easing changes.
4. Solve reach and foot support first. Drive pelvis, torso, shoulder and wrist response from the load and support phase. Record contact points, separation, penetration, prop trajectory, planted foot slip and body-plus-load balance. Treat a projected center of mass as a static diagnostic only. During acceleration account for motion and support forces or explicitly describe the result as kinematic.
5. Add local deformation for finger pads, opposing thumb and palm near verified contacts. Release smoothly when support ends. Preserve volume, nails, joint range and surface continuity. Test tangential sliding, reversed normals, a false grip held near the prop, early release and interpenetration between keys. Never label an artist-authored pressure proxy as measured force.
6. Couple fabric tension to the loaded shoulder, elbow, hip and knee. Resolve body and prop contact, secondary movement and recovery. Test the same pose with tension disabled, then compare the two clips. Cloth must not hide a failed grip. Use dedicated opposing-thumb and side views plus an uninterrupted full-body view.
7. Evaluate keyframes, event boundaries and adaptive intermediate samples near fast movement. Decode the delivered clip at normal speed, then review slow motion and close views. A pose checker can certify contact within its tolerance. Only the visual evidence can establish whether a viewer perceives effort.

**Deliver.** Add `test/photographic-load.test.mjs` and paired facial fixtures. Include landmark tracks, hand and cloth diagnostics, the empty and loaded clips and an identity-preservation report. Reject a case with perfect contact but visually unchanged loading as incomplete.

## P5 · Make every change reachable and recoverable

**Owner.** One integrator. Use `tools/workshop/organic.mjs`, `tools/organic/direct.mjs`, `host.mjs`, `session.mjs`, `evidence.mjs` and `blind.mjs` in the organic adapter. Keep credentials, account admission, spending decisions and actual model calls in the consumer. The Foundry package remains independent of a provider.

### Connect each operator

1. Register the descriptor and schema once. Include target kinds, defaults, units, range, dependency conditions, likely effect, protected scope, backend support and cost estimate. Expose current discovery to the model. Reject unsupported combinations before authoring. Verify disabling a backend also removes or marks its dependent operations.
2. Make the consumer discover, propose, validate, author on a copy, bake, render, inspect, review and reopen in that order. Attach a trace from brief requirement to source parameter, evaluated object, rendered evidence and reviewer observation. Show the user the retained take, active candidate, pending check, unresolved reason and cost. A candidate must not replace the visible approved result while awaiting evidence.
3. For Syncore, start at the active qualification ledger named by its checkout instructions. Confirm the checkout contains `foundry_organic_director.py`, `foundry_organic_production.py`, `foundry_workshop_host.py` and `scripts/direct_foundry_organic.py` before editing. Trace the developer caller to the actual installed authoring action. Document any missing bridge. Wire the same service through existing task, permission, usage and recovery mechanisms. Pin new modules and verify that an unlisted module is rejected. Never add an alternate completion loop or embed private host code in Foundry.
4. Split the creative and scientific comparisons. A creative proposal can change multiple factors if the brief allows them. Causal proof requires one isolated change, locked camera and comparable native settings. Store both classifications. An alternate angle is a diagnostic pair under the same new angle on both sides.
5. Preserve strict `matched` behavior for ordinary edits. It currently hashes complete clips and world controls. For edits whose purpose is to change a clip or world field, add an explicit typed comparison scope bound before authoring. Validate a semantic diff of the changed channel, then compare all remaining fields exactly. Do not drop the timeline or world hash globally. A material correction cannot waive a camera change. A lighting correction still needs a neutral comparison.
6. Compare actual sample timestamps, event identity, normalized phase, shutter interval, frame rate, duration and cut boundaries. Feed frame 14 from a 58-frame clip against frame 14 from a 31-frame clip as a negative. Reject that pair even if the image looks similar. For intentional retiming, compare declared events and review both complete movies at normal speed. Report retiming separately from same-time evidence.
7. Save state transitions through the existing journal and host receipts. Test restarts before submission, after dispatch but before usage, after authoring, after render, after review and immediately before promotion. Completed steps replay from exact evidence. An uncertain dispatch waits for reconciliation. Missing or corrupted render evidence triggers only the affected authorized local work. Reject stale locks. Verify the old master survives failed writes, cancellation and concurrent reviews.
8. Retain promising partial improvements as drafts. If two drafts address distinct defects, compose their typed edits on their common base only after validating scopes and dependencies. Resolve competing edits explicitly. Re-bake, recheck interactions and obtain a fresh review of the combination. Never transfer acceptance or an aggregate score between candidates.

### Make failure actionable

| Observation | Next experiment | Disallowed shortcut |
|---|---|---|
| Crowns repeat at all distances | Replace one prototype with a measured specimen and freeze distribution | Increase fog |
| Trees look natural alone but artificial together | Inspect spacing, age clusters and canopy gaps | Regenerate every mesh |
| Noise changes with seed | Compare linear crop, sample convergence and temporal variation | Blur the whole frame |
| Same defect under every seed | Relight and inspect geometry, normals, seams and scale | Increase samples indefinitely |
| Contact passes but lift looks weightless | Compare unloaded and loaded side views and opposing thumb | Tighten the contact tolerance |
| Reviewer cannot see the defect | Supply a matched diagnostic view and retain the original wide view | Turn unobserved into a pass |
| Same diagnosis returns after an edit | Check the evaluated change and its projected extent, then switch mechanism | Resubmit unchanged images for a better score |
| Required operation missing | Return its missing capability, minimal fixture and evidence to its owner | Invent a control or mark the requirement met |

Before the next iteration, record which hypothesis changed, the expected visible result and the evidence that would refute it. A repeated operation on unchanged inputs reuses its receipt. Stop paid work on an unresolved permission, uncertain usage, exhausted admission or a demonstrated missing operation. Continue eligible local diagnostics. Resume from the last verified take after the missing dependency is addressed.

## P6 and P7 · Qualification protocol

### Freeze a trial before editing

Have someone outside the implementing workstream hold back one environment and one clothed adult action. Reveal only the creative brief to the author at evaluation. Keep reviewer instructions, negatives and expected failure modes out of the author context. Freeze target and rubric before submitting. No benchmark names, seeds, sample-specific branches or preselected techniques in shared runtime decisions.

For each row below save the control, a deliberately flawed control, candidate, exact brief, reference lock, edit, capability/version manifest, film and world digests, native settings, source-to-object mapping, rendered frames, delivery digest, observations, elapsed time, peak process and job memory, device memory when available, model identity and usage including failures. Mark unavailable counters unknown. A mesh payload estimate is not a memory measurement.

| Order | Trial | Required views and movement | Seeded defect | Evidence for advancement |
|---|---|---|---|---|
| 1 | Forest | Branch close-up, understory walk, distant ridge, backlight | Repeated crowns or floating roots | Natural variation, rooted contact, stable silhouette through distance changes |
| 2 | Meadow | Low lateral move, overhead patch, stalk close-up, gust and calm | Identical synchronized blooms | Coherent species and age variation, local wind, planted roots |
| 3 | Coastline | Wet rock close-up, cliff profile, waterline traverse, changing light | Dry wet-band or broken contact | Geology holds at multiple scales, credible reflections and stable glints |
| 4 | Unseen environment | Views dictated by its brief, including an alternate angle and motion | One withheld scene-relevant flaw | No dependency on familiar assets, climate or scene layout |
| 5 | Two portraits | Neutral, three-quarter turn, profile, blink, gaze and relight | Gapped lid or incorrect reflection | Preserved identity, natural gaze, skin and hair in motion |
| 6 | Loaded carry | Full action, side transfer, exposed thumb, release and unloaded control | Sliding grip or rigid weight transfer | Visible effort and recovery, credible contact and uninterrupted continuity |
| 7 | Unseen adult action | Independently specified camera and action beats | One withheld action flaw | No hardcoded pose, prop, duration or actor identity |

### Decide what passed

- **Technical.** Require exact take binding, successful decode, correct action timing, license and permission checks, agreed numerical tolerances and every required diagnostic. Freeze tolerances from asset measurement uncertainty, shot pixel scale and the approved motion specification before comparison. Record the value, unit, derivation and observed error. Missing calibration is unresolved.
- **Visual.** Use the existing blind slate with the retained take, candidate and seeded negative. Randomize order and withhold tool history and prior scores. Verify actual playback, requested frames and review input hashes. Inspect intent, structure, surfaces, light, cohesion, action, continuity and realism. Collect a frame, observation, confidence and actionable remedy for each required failure. The negative must be caught in the intended interval. Missing evidence, low confidence or a missed negative invalidates acceptance. Re-observe ambiguous details from a new angle.
- **Quality.** Preserve the plan target, the professional floor of 80 and exceptional band at 85. For a photographic claim all eight criteria must be resolved under the existing verdict policy, the realism criterion must explicitly pass and the reviewer must affirm photographic plausibility in motion. Keep optional suggestions separate. Record a preference without upgrading it to acceptance. Require a blind human screening for the final photographic claim. Report same-family model reviews as such.
- **Integration.** Run one fresh request from the installed consumer without a technique hint or manual source substitution. Observe discovery, scope approval, render, diagnosis, revision, final export and cold reopen. Revoke a grant and replay a completed task offline. Verify unchanged output, no extra charge and truthful refusal of restricted new use. Report developer-only success separately. A manual engineering intervention starts a new run.
- **Regression.** Compare the retained original and latest result under the original presentation and an alternate one. Keep every fixed defect closed. Check earlier held-out cases, a stylized scene, a small CPU fixture and the dense GPU case. Record actual limits and unsupported devices. An unresolved case remains open with its next experiment. Never average a failed row away.

## Commands and handoff

Run from the Foundry source root. Use the repository's Node version and pinned dependencies. On a clean checkout use `npm ci --ignore-scripts` first. Do not replace dependencies under another running worker. Build once after TypeScript changes. Use a single worker for the native GPU. Use the existing pinned Python environment described in [offline rendering](OFFLINE.md). Missing native dependencies mean native testing is still open.

```powershell
node --version
npm run build
if ($LASTEXITCODE) { throw "Build failed" }
```

Each line below is an existing test group. Run the group for the assignment plus the new negative and replay tests created there. Check each exit code and inspect skips. The default groups do not certify live model use or photographic quality.

```powershell
# P0 and P5
node --test --test-concurrency=1 test/organic-review.test.mjs test/organic-workshop.test.mjs test/organic-master.test.mjs
# P1
node --test --test-concurrency=1 test/organic-library.test.mjs test/glb.test.mjs test/assembly.test.mjs
# P2
node --test --test-concurrency=1 test/photographic-nature.test.mjs test/photographic-meadow.test.mjs test/organic-meadow.test.mjs
# P3
node --test --test-concurrency=1 test/organic-surfaces.test.mjs test/photographic-grade.test.mjs test/passes.test.mjs
# P4
node --test --test-concurrency=1 test/photographic-portrait.test.mjs test/photographic-performance.test.mjs test/organic-performance.test.mjs
```

For a complete source regression after the new tests exist, use the reviewed native environment and `node --test --test-concurrency=1 "test/*.test.mjs"` after building. Verify all new tests were discovered. Follow the consumer's own change-assurance workflow for host tests and installed qualification. Check package contents against the reviewed list before any distribution. Do not include trial assets, private receipts, runtime caches or credentials.

### Verified starting point

On 21 December 2026 the TypeScript build succeeded on Node 24.18.0. The five baseline groups above passed 16, 15, 14, 9 and 9 tests respectively, 63 total with no skips. Treat these as a record of the existing checkout. Re-run the affected groups after each change. See the execution record below for subsequent changes.

### Original P0 assignment (completed as a source fixture)

> Implement P0 only. Read the organic library test and inspect the proposal validator before editing. Capture the failing case for a measured two-instance placement. Add a typed edit through the existing candidate and review path, preserve both master and legacy material behavior, verify exact changes, rejection, stale replay, cold reopen and restoration. Run the P0 and P1 command groups and the new focused test. Use synthetic local assets and injected judgments. Return the handoff record with exact evidence, remaining gaps and the contracts P1–P4 may use. Leave visual acceptance pending.

## Execution record · 21 December 2026

The current checkout has the following capabilities. Keep the original acceptance requirements above. Passing a local fixture establishes only the path that fixture exercised.

| Phase | Exercised in source | Open qualification |
|---|---|---|
| P0 | A scoped placement translation on one of two measured instances, same source and sibling checks, stale input rejection, restoration and cold replay through the journal. A separate motion translation binds a single existing key, clip, parent space, metres and sample time. See `tools/organic/correction.mjs` and `test/photographic-correction.test.mjs`. | No general retiming, topology edits or automatic freedom to replace arbitrary sources. |
| P1 | Measured catalog, rights checks, mapping and loss reporting. See `tools/organic/SPECIMENS.md`. A private diagnostic used a real stone scan, three distances and two light directions. The original survived the diagnostic copy's face-normal correction. | Independent scale calibration and full texture fidelity. The diagnostic omitted normal and packed maps and two-sided declarations. No scan was sent for model review. |
| P2 | Site-dependent cohorts, maturation, branch hierarchies, moss, bloom stages, terrain strata and erosion. Workshop exposes branch, petal, alpine and shore controls. Locality and topology tests run in the photographic habitat, alpine, petal and seawear groups. | Repeated profiles, angular branch tips and flower silhouettes, insufficient ground variation. Long-range ecology and stable close-to-distant transitions remain open. |
| P3 | Wet-film masks, stone variation, wind shelter, cloud banks and studio window. CPU opaque swatch verified scene-linear RGB, albedo, normal, distance and shape ID at 128 × 72. Changing wetness changed light and albedo while the other three stayed fixed. | Transparent, moving and volumetric coverage still need separate validation. Existing water/depth masks reject cutout coverage. Maintain that rejection until both paths agree. |
| P4 | Eye, skin, hair, garment and load controls. The exact reviewed lift was rebuilt with matching film and world hashes. 255 sampled poses had no configured contact violations. An unloaded comparison showed shoulder and pelvis displacement with zero prop and foot drift. | Kinematic deformation only. Load, lid contact, coherent gaze, cloth and skin require review in moving close-ups. Sampled clearance cannot certify continuous motion. |
| P5 | Host discovery and permission checks, controlled non-material candidates, exact sample evidence where available, and replay through the developer consumer. Saved authoring proposals survived a resource failure and an invalid lighting handoff. | Installed action, full interruption matrix, post-restart export and combined live corrections remain open. Early archived controls lack the new detailed clock. |
| P6–P7 | Paired still experiments on known scenes, recorded below. | No photographic pass, held-out subjects, complete motion review, seeded negative screening, or human sign-off in these trials. |

### Paired trials

The developer consumer used the signed-in SDK for controls and a separate same-model blind comparison. A local pinned worker rendered on an RTX 3080. Changes between rounds included engineering interventions. The tests used existing briefs and a fixed frame and clip length per pair. Cameras were constrained by controls, but several scene factors could change together. These comparisons establish preferences only.

| Subject | Revisions retained / tried | Remaining defect |
|---|---:|---|
| Mountain lake | 2 / 3 | Sharper reflections, visible sheets of needles and repeated trees |
| Meadow | 0 / 2 | Geometric grass, flowers and sky |
| Coast | 2 / 2 | Repeated rock forms and smooth water |
| Portrait A | 0 / 3 | Unfocused eyes, uniform hair, neck and shoulder shape |
| Portrait B | 1 / 2 | Eye contact, hair and proportion |
| Carry | 1 / 2 | Grip pressure and visible weight transfer |

No pair showed photographic plausibility. A saved receipt audit matched 28 unique SDK exchanges to their exact reference or comparison image, 14 source revisions, review order, chosen result and reported usage. Keep private evidence outside the package. Early attempts to bake a large forest and to forward a lighting setting into character controls failed. Intermediate tree meshes were reduced while preserving placement, and room lighting now remains in the world. Replaying each stored proposal avoided another authoring call.

### Next experiments in dependency order

1. Resolve the incompatibility between fine foliage coverage and water masks. Exercise a coarse opaque branch, a sparse branch and a reflected branch against the same strip of water. Measure silhouette and reflection holes at two distances through a camera move. Use the same evaluated coverage for visibility, transmission and depth. Retain the opaque control. Reject a change that clears foliage in the beauty image while leaving solid silhouettes in the mask. Only after this test passes, expose and test fine coverage with the existing forest controls.
2. Run an isolated asset replacement on the meadow and a relief-profile change on the coast. Keep the camera, weather, grading and sampler fixed in both comparisons. Require the effect in the affected pixels before requesting another model verdict.
3. Test a matched expression under two lights, watching both eyelids and the actual corneal reflection through a glance. Compare the brow, jaw, neck and shoulder profile against an authorized independent reference. Reject identity drift. Increasing room illumination alone lost the comparison.
4. Use `modeling/performance/projected.mjs` for a matched loaded and unloaded shot. Input each scene, sampled pose, timeMs and the corresponding film-plan camera. Compare identical node IDs. The reported maximum is a displacement in projection before occlusion. A clipped pair returns no measurement. For the reviewed frame 14 at 896 × 504, pad and thumb movement peaked at 0.15 and 0.33 pixels. The same action projected through the hand camera gave 0.84 and 1.55 pixels, palm 7.54 pixels. Render both angles and check visibility before attributing a failure to grip mechanics. Preserve the wide camera and assess shoulder, elbow, balance and follow-through at speed.
5. Once individual defects are resolved, repeat the original P6 and P7 protocol. Supply an independent holdout and negative to each category. Keep the installed consumer gate and blind human motion review mandatory.

Run `node --test --test-concurrency=1 "test/photographic-*.test.mjs" test/organic-workshop.test.mjs` with the reviewed trace environment. Run the daylight module's self-check separately. Confirm zero skips and review every diagnostic. Do not substitute a passing synthetic sensor test for viewable animation.

### Additional portrait diagnostic

Increasing the same portrait from 64 to 256 samples per pixel reduced grain but left the shape of the lips and gaze synthetic. Added opt-in `vermilion` (local lip contour, volume, color and reflectivity) and `complexion` (regional warmth and reduced high-frequency variation) to the humanoid builder. Both preserve old defaults. Reopened both identities, checked finite expression poses, unchanged facial landmarks and independent material changes. All 16 focused checks passed. A separate same-model blind comparison at 256 samples preferred the revised lips but described the improvement as small. This diagnostic used developer-selected settings. It does not count toward the 14 model-authored trials. Neither image passed. Focus next on eyelid closure, corneal contact and gaze in motion, then hair grouping and garment fold response.
