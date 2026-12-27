# Foundry engine implementation runbook

20 December 2026 • Owner of editable models and execution is Foundry. Syncore is a consumer. See [Workshop](WORKSHOP.md) for the existing access model. This runbook separates a working first release of each capability from longer-term professional coverage.

## Objective and baseline

An approved artist can invent repeatable techniques, build and edit a real scene, measure what changed and recover from failure. The client can continue from an exact revision across calls, replace a failed worker and inspect actual frames. A model is independently reviewable and exportable even if the authoring worker is gone.

Baseline at local dev.10 is 142 serial Node checks, MCP with a persistent SQLite scratch workspace, a 15-operation registry, scalar CPU path tracing, WebGL stills, four brushes, single moving body collisions and cloth pose baking. The Syncore batch bridge currently starts Node and reconstructs every snapshot on every invocation. An installed live artist has not qualified the bridge. Treat compatibility, creative range, visual quality, latency and authority as separate requirements. Record failures before claiming improvement.

## Integration contract and order of work

1. Freeze Studio v1 identifiers, millimetres, axes, joint periods, material order, deterministic recipe and scene fingerprints and export semantics. Existing examples must compile unchanged. A new shape must round-trip through Studio and GLB, old readers must refuse unknown instructions. No rewriting saved assets. Preserve baseline guides and checksums until consumer upgrades are deliberate.
2. Start S (Creative SDK) and R (runtime) immediately, G (geometry) independently. Start V (render) and D (dynamics) on the next free workers. V can build against an isolated frame while R is in progress. D consumes ordinary Studio sources and does not depend on V. Limit concurrent hardware tests to one. Shared integration owner handles actions, discovery, host permissions, cross-stream fixtures and release evidence.
3. Wire S and G into create/add and the actual compiler. R calls the same registry as MCP. V and D extend the existing image and simulation paths. Gate any new backend by explicit device capability. Re-run integration after branch changes. Avoid another scene format, out-of-band state or hidden permissions.
4. Deliver the first working slice of every stream below (S1/R1/G1/V1/D1) before subsequent expansive milestones. S2 and R2 unblock interactive refinement. G2 and V2 share attributes. D2 needs G2 correspondence. V3 and D3 depend on runtime scheduling and measurement. Complete each milestone only when its acceptance evidence is recorded.

## Common invariants

- Artist input is data only. No author scripts executed by JS, Python, the OS or a renderer. No paths, network, new permissions, grading, budgets or publication supplied by a recipe. Read-only remains read-only. A fresh launch requires a fresh host decision. Authorization and runtime lifetime are separate.
- Single writer per workspace, compare-and-swap base, request-key replay and verified source/scene history. Do expensive work on a copy. Validate geometry, material references, identity, animation and output budgets before publishing a revision. On partial failure restore the exact predecessor including the cached head. Never automatically repeat a provider turn on lost confirmation.
- Host owns the dispatch table, renderer configuration, cache directories and lifetimes. Advertise only installed capabilities. Fail explicitly on unavailable devices. Distinguish interactive preview, physics experiment, artist trace and independent review evidence. Bind all captures to the requested revision, GLB, parameters and actual backend. Artist previews cannot promote a model.
- Keep reusable Studio output, not just code or baked pixels. Operation reports must be bounded. Inspect affected identities, sibling geometry, motion tracks and materials after modification. Disallow hidden global transformations. No environment-specific tuning, benchmark-specific primitives or lowered review gates.

## S • Creative SDK, priority 1

**S1.** Implement a declarative expression interpreter with named scalar parameters, indexed iteration, arithmetic, functions and data templates for generated parts. Support nested repetition and computed coordinates, IDs and shapes. Expand to standard recipes, usable on a fresh draft and as additions. Reject unknown syntax, prototype keys, cyclic or deep data, nonfinite arithmetic, duplicate names and excessive evaluation/output before allocation. Expose a runnable example through discovery. Test deterministic variation, hostile inputs, compiler rejection, retry, undo and GLB. The SDK owns expression evaluation, never revision writes.

**S2.** Persist versioned program definitions and parameter bindings in the authoring archive beside ordinary recipes. Track output IDs and dependent manual edits. Re-evaluate only changed branches, preview the diff, retain unchanged edits or stop on ambiguous rebinding. Expose measurement queries on selected components and bounded reusable functions. Prove a changed parameter preserves unaffected materials, manual siblings and animated tracks through reopen. Keep plain Studio export usable without the interpreter.

**S3.** Compose a typed node graph with reusable subgraphs, deterministic seeded variation, curves, spatial fields and geometry queries. Validate cycles, cardinality, units, diagnostics and per-program cost. Compare independent authors on unfamiliar briefs. A new technique counts only when constructed through general operations without editing engine code.

## R • Persistent runtime, priority 1

**R1.** Keep a private host session and its renderer alive across multiple batches. Share the same registry, one-shot compatibility and pure response shape. Reuse verified identical history and append only missing snapshots. Validate divergent branches without cross-workspace data. Keep the caller journal authoritative, roll back a rejected batch, evict invalid caches and close children on EOF. Prove reuse using a PID plus counters, cold/warm output equality, stale or divergent history, late failure, resume and read-only denial. No public listener.

**R2.** Integrate the host into the consumer with a bounded private lifetime per grant, isolated scratch space, idle expiry, explicit close and resource limits. Bind the launch to a trusted manifest and account/project/station/run. Revoke on owner change, pause, quit or runtime mismatch. Authenticate returned revision/digest. Rehydrate only acknowledged state after a crash. Record warm start, edit and render times separately, working set, child cleanup and zero duplicate charges. Keep one-shot execution available for rollback.

**R3.** Move from snapshot reuse to dirty-part compilation and incremental viewport updates. Derive dependencies for shared materials, shrinkwrap, skeletons and lights. Compare cached output with full recomputation across random edits and undo, including an edit to a dependency. Schedule GPU work with memory admission, cancellation, progress and idle eviction. Require reproducible cold/warm p50 and p95 on the same host before publishing speed claims.

## G • Geometry and sculpting

**G1.** Allow an explicit indexed mesh under the same Studio compiler, plus selected face extrusion or inset. Keep vertex and face selections stable for a valid edit. Reject open, inconsistent, nonmanifold and degenerate data or unsupported selections. Test a nonprimitive authored mesh, local edit, unchanged other component, material/rig identity, normal direction, receipts and GLB. Use existing complexity accounting.

**G2.** Add edge loops, bevel, bridge, dissolve and welded selections with topology maps. Publish UV seams and per-corner attribute transfer. Exercise cuts through holes, inverted faces, mirrored seams, disconnected islands and selection loss. Reject rather than guessing when an edit loses mapping.

**G3.** Adaptive sculpt density, masks, remeshing with detail reprojection and multiresolution history. Measure surface distance, volume, seam and paint drift against the source. Profile dense strokes and prove undo after remeshing. Require repeatable close-ups and a moving articulated surface before claiming production sculpt depth.

## V • Rendering

**V1.** Give the artist a real accelerated path-trace option where available. Probe the installed runtime and require verified GPU execution, device-specific receipts and a distinct cache. Keep scalar CPU deterministic and WebGL interactive. If the installed backend is unavailable, report the failing probe and ship a tested independent GPU path or additional lighting control with explicit limits. A frame must come from the actual model and react to a controlled edit. No silent CPU fallback.

**V2.** Add area lights, environment illumination, color management and independent lighting rigs. Extend material authoring into a typed shader graph with texture coordinates and displacement, bound images supplied by the host. Establish reference spheres, emissive, transparent and layered fixtures. Check energy, highlights, exposure, UV recovery and agreement across interactive, trace and export paths. Record unsupported GLB features.

**V3.** Reuse GPU scene uploads, progressive sampling and denoising with render cancellation. Record time to first frame, converged cost, GPU memory, two-scene contention, device loss and cache isolation. Verify CPU and GPU consistency using toleranced radiometric tests rather than equal pixel hashes. Never mix backend evidence silently.

## D • Dynamics

**D1.** Extend the existing pose sampler with rotational dynamics and/or interacting rigid bodies. Provide deterministic gravity, contacts and angular response with explicit supported shapes, stable resume and an editable pose. Test free motion, collisions, resting or damping behavior, reproducibility, unaffected identities and a real GLB. Reject unsupported combinations. Document exact solver limits.

**D2.** Articulate a hierarchy with bones, weights, inverse kinematics, limits and deformation. Process cloth self-contact and moving colliders. Verify convergence, nonpenetration, pin constraints and skin deformation across keyframes. Test export/reimport at independent times and mark any lossy bake.

**D3.** Deterministic emitter, particle collision, instanced strand and fur rendering, followed by volume support. Guard memory by predicted count and temporal sampling. Test scrub order independence, bounds and separated material assignments. Publish explicit export coverage for each type of motion. A single baked pose is never animation evidence.

## Verification and release

- Run focused unit checks in independent files, then one clean TypeScript build and serial Node tests. Exercise the actual MCP client and private batch adapter including a cold start, repeated warm edits and rejected changes. Use the installed optional render interpreters only for isolated diagnostic renders. Capture original files and environment identity without credentials. Verify dry package inventory and retain existing license notices. New optional dependencies require license and redistribution review before distribution.
- Cross-stream fixture should parameterize an unfamiliar object, include editable geometry and motion, change one component, render it, undo and export the retained model. Compare stored fingerprints, scene and GLB identities, unselected material and animation. Include an independent second subject, not named special cases.
- Consumer qualification requires new reviewed pins, an approved installed native workflow, visual permissions, provider accounting, renderer evidence and stop/reopen. Compare the same briefs and budgets with baseline. Require independent reviews at the existing thresholds, 8/8 and 85/100 on both for exceptional claims. Report wall time and RAM separately from quality.
- Rollback by closing the new worker, keeping the acknowledged journal and disabling optional adapters. Never run a newly downloaded dependency, install into the Sandbox or publish as part of a source test. Keep the last compatible reader for new mesh types. No release if a cold replay differs, the selected device cannot be proven or an unapproved write succeeds.
