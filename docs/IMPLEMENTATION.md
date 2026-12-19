# Implementation runbook

Continue with [Studio milestones M through R](STUDIO.md).

## Product contract

A user can ask for a scene, select a component, change its finish or motion, save, reopen in another client and inspect the same result. Changes to a pivot must not rewrite unrelated geometry. A renderer may change presentation, but must report any authored property it cannot preserve. Target users are tool developers, desktop applications and interactive editors. Syncore is the first intended client.

The public project owns the scene format, edits, time sampling, adapters, diagnostics and test fixtures. The client owns user identity, prompts, private project bindings, permissions, orchestration, spending, persistence and acceptance policy. A renderer gets geometry, appearance, pose and camera inputs. It never needs a conversation, project directory, model credential or review verdict.

```text
Client (Syncore or another host)
   | capabilities, scene revision, proposed transaction, time
   v
Public scene library ----> deterministic pose ----> interactive preview
   |                              |
   |                              +--------------> offline render adapter
   +----> source recipe and portable snapshot ----> interchange adapters
   <---- diagnostics, loss report, artifact hashes, measurements
```

### Operating rules

1. Begin with the last accepted immutable snapshot and any editable source recipe. Record the exact input digest, version, tool build, options and target capabilities. Use separate work directories per job.
2. Negotiate features before execution. An unsupported mandatory capability fails clearly. Allow an explicitly identified diagnostic preview only when the caller chooses it. Never label a static scene as animated.
3. Validate the whole proposed revision before publishing a change. A stale base causes a conflict. Reapply deliberately against the latest snapshot. Retain the old snapshot until the host commits by compare-and-swap.
4. Keep a replaceable implementation per capability. Each stage consumes public data contracts. Engine-specific scripts, private host code, benchmark records, provider tokens and upstream executables stay outside this repository.
5. For each milestone, record the command, revision, fixture, expected observations, actual results and remaining gaps. An offline fixture proves behavior in its test boundary. Installed claims require installed evidence. The host owns any artistic grade.
6. A regression blocks promotion of the affected capability. Retain a working fallback and versioned files. Never repair by deleting authored details or weakening a required check.

## Execution order

A and B are the initial code slice. C and D follow the v1 contracts and can proceed independently. E depends on C. F requires B and C. G starts with the licence investigation immediately, with binary work gated by that investigation. H starts with the A/B consumer example and finishes with D, E and F. I gates public packages and any bundled engines.

### A · Editable scene and revision safety

**Owner** — Scene format maintainers. **Input** — A portable JSON scene with explicit IDs and metres, right-handed Y up.

- Implement typed nodes, shared indexed triangle meshes, optional vertex normals and UVs, material bindings and transform groups. Keep identity independent of names, order, color or material values. Preserve declared order in the v1 document.
- Validate references, hierarchy, finite values, unit rotations, key times, array lengths and index bounds. Reject unrecognized versions and fields. Avoid path evaluation or embedded code.
- Serialize deterministically for this JS implementation. Hash canonical UTF-8 bytes with SHA-256. Accept a batch of ID-addressed additions, replacements and removals with an expected digest. Validate after all operations. Return the next digest and a new document.
- Test a shared mesh, two nearly identical finishes, one selected edit, adding children before parents, invalid final references, stale edits, invalid JSON and reopen. Verify no mutation after rejected edits.

**Exit** — A new client can reopen the edited scene and recover all IDs. A repeated state-changing request against the old base fails. The host can roll back by restoring the old document. Durable transaction identity and concurrent persistence are H responsibilities.

### B · Time and motion

**Owner** — Animation maintainers. **Input** — A validated snapshot and a named clip or rest pose.

- Provide one-shot and reusable samplers. Use caller-supplied milliseconds. Evaluate step and linear tracks, shortest-path quaternion interpolation, partial channels, pivots and parent transforms. Define time before the first and after the last key. Preserve the bind pose when no clip is selected.
- Sample shuffled parent order, nested transforms and an off-center pivot. Verify non-loop clamping, negative-time wrapping, exact boundaries and no drift after arbitrary seeks. Reject duplicate channels, missing targets and nonfinite times.
- Prove the shared path with a fresh procedural example. Attach a counterweight under a moving parent. Compare its world-space position at opposite extremes and verify that the support stays still. Change the material and reopen. Recheck the same motion. A diagram is useful for debugging, but is not proof of physically correct movement.

**Exit** — Independent clients obtain the same pose within tolerance at the same time, even after unrelated edits. Recompile against a new revision. Revert to the preceding clip or rest pose on failure.

### C · Interchange, source retention and loss accounting

The [implemented profile and recovery procedure](GLB.md) defines supported features. See [verification status](STATUS.md) for the current scope.

**Owner** — Format adapters. **Input** — Versioned scene plus original recipe bytes, each addressed by hash.

- Define a manifest for original source, engine version, scene snapshot, persistent identity map and derived outputs. Keep source recipes even when runtime geometry is simplified. An imported scene must not silently claim editability in an unavailable source engine.
- Start with GLB 2.0. Validate chunk ranges, accessor bounds, transforms, handedness, units, normals, UV orientation, linear color, material factors and time units. Forbid external resource resolution by default. Preserve shared geometry and distinguish grouped parts from combined meshes.
- Add import and export reports listing unsupported extensions and losses by field and part. Reject required skins, texture maps, animation curves or extensions until supported. Treat alternate representations as derived artifacts.
- Round-trip a colored assembly, a mirrored asymmetric model and a moving joint. Compare material values, triangle winding, pivots, bounds and poses at keys and between keys. Include malformed buffer and missing-texture cases. Reopen in an independent viewer.

**Exit** — Both an independent validator and semantic comparisons pass. A lossy file cannot replace the master. Roll back by re-exporting from the previous manifest.

### D · Realtime inspection

See the [viewport adapter](VIEWER.md) and [local qualification results](STATUS.md). Consumer hardware budgets remain open.

**Owner** — Viewer maintainers. **Input** — A revision, pose and separate viewport preferences.

- Add a replaceable viewer, initially targeting Three.js. Map stable part IDs to drawables and back. Reuse geometry across instances. Keep camera, selection, lights, exposure and playback local to a view. Preserve the camera when a scene revision changes.
- Provide orbit, pan, focus, keyboard selection, playback, seek, pause and reduced motion. Keep controls usable on narrow windows and with enlarged text. Dispose resources on replacement and recover after context loss.
- Profile latency, draw calls, memory and frame times on disclosed hardware. Record p50 and p95 for representative idle, moving and dense fixtures. Use measured tier budgets agreed with the consumer. Derive lower-detail copies separately and retain the source.
- Compare multiple angles and actual extrema detected from sampled motion. Include a two-cycle clip whose quarter phases all equal the rest pose. Verify that a stalled preview, camera occlusion or missing shader cannot count as valid visual evidence.

**Exit** — Picking survives save/reopen and edits, no blank frame on ordinary updates, and no new model call on playback. A renderer failure keeps the last good view and reports its revision.

### E · Modeling adapters and isolated execution

The [Node adapter contract](MODELING.md) describes execution, limits and recovery. See [verification status](STATUS.md) for reproducibility and remaining boundaries.

**Owner** — Adapter and platform maintainers. **Input** — A declarative capability request, approved recipe and base revision.

- Evaluate each engine against an independently versioned contract. Candidate roles include precision solids in mmcad, direct edits in Zender and procedural geometry or rigging in GeoMeshy. Enable only capabilities supported by the pinned version. A single engine is sufficient to start.
- First implement a non-executing fixture adapter. Then isolate the worker with a private writable scratch directory, read-only pinned runtime, no inherited secrets, no host filesystem access or network, cancellation and resource controls. Use opaque asset IDs. Reject traversal, external references and arbitrary shell commands.
- Support one narrow edit before whole-scene generation. Compare unaffected parts, pivots, motion and finish values. Export bounded diagnostics for rejected operations. A reserved name is a syntax issue. A self-intersection requires a geometry fix. A preview with relaxed checks remains diagnostic.
- Record executable hash, dependency inventory, wall time, CPU, memory, output count, material preservation and exported channels. Test crash after output and before acknowledgment, cancellation and duplicate delivery. Retry only when the prior outcome is known.

**Exit** — The same recipe is reproducible or its nondeterminism is documented. A failed tool cannot mutate the current snapshot. Disable an adapter by capability and retain its source.

### F · Motion authoring and validation

**Status** — [Implemented contract](MOTION.md) and [local qualification](STATUS.md#phase-f-motion). Use the public Balance fixture to reproduce the editor flow. Keep application checkpoints separate from scene assets. Installed host integration remains in Phase H.

**Owner** — Animation and geometry maintainers. **Input** — Static components, explicit joint assignments and motion intent.

- Add editable joint limits, binding IDs, easing and constraints as additive, versioned capabilities. Keep payload-driven motion separate from decorative motion. Provide a host adapter for event time, idempotency keys, ordering, pause, reconnect and replay.
- Find actual translation and rotation extrema, verify support and swept clearance, and report units, sampling coverage and uncertainty. Discrete samples cannot establish continuous separation. Add continuous checks for supported shape pairs and report unknown elsewhere.
- Test a rocking arm, a sliding drawer, two simultaneous objects and a reversible handoff. A late duplicate event must not replay completed motion. A base shift or missing return trip fails the corresponding assertion.

**Exit** — Edit a pivot or clip independently, reopen, and prove agreed bounds and motion in exported and realtime views. Roll back constraints without altering base geometry.

### G · Optional offline rendering

**Owner** — Rendering and distribution maintainers. **Input** — A qualified scene snapshot, evaluated pose, camera, environment and color settings.

- Keep the production renderer optional. Review each upstream licence and all transitive and packaged components before redistribution. See [the licensing checklist](LICENSING.md). A separate process does not settle redistribution obligations.
- Start with a fixture-only scene writer, then validate a standalone CPU renderer in isolation. Evaluate Cycles XML or USD as an adapter target, independent of Blender and bpy. Verify the renderer actually reads the scene without warnings. Measure fidelity of normals, UVs, emissive surfaces, metal response and shadows under fixed lighting.
- Compare beauty and interactive outputs using the same camera and revision. Store the renderer version, source hashes, time, color management, samples, denoiser, image hashes and timings. Test missing devices and timeouts. Add GPU backends individually only after dependency and driver review.

**Exit** — A distributable build requires both legal clearance and pixel evidence. A failed render leaves the scene editable. Keep offline rendering unavailable until qualified.

### H · Syncore as first consumer

**Owner** — Host integration maintainers. **Input** — The public package and the host’s own policies and storage.

- Start with [the example consumer](../examples/consumer.mjs) and [the public contract](FORMAT.md). Keep the private adapter in the host repository. Build it behind an explicit feature flag with the existing renderer as fallback. No repository import from host internals.
- Let the host project its approved scene through a capability check. Keep private task, file and author identities in a host-only mapping keyed by scene and stable part. Send only needed scene data and anonymized event bindings. Do not forward prompts or credentials for playback.
- Validate proposals against the persisted base. In one transaction compare the host revision and digest, persist the next snapshot and receipt, and deduplicate by operation ID. Store the last accepted version separately from pending edits. Restart before and after commit and prove a request is applied once even after an intervening undo.
- Run contract tests on both sides, then an installed Windows test using a disposable scene. Check offline reopen, camera and selection continuity, changed pivot, simultaneous events, cancellation, malformed inputs, and the same revision in the independent viewer. Verify zero provider activity for ordinary local operations using the host ledger.

**Exit** — A real installed round trip passes with the flag enabled. Disabling it restores the prior view and retained source with no migration loss. A public example alone does not complete this milestone.

### I · Public release and maintenance

**Owner** — Release maintainers. **Input** — Reviewed code, version, notices and reproducible evidence.

- Keep repository publication separate from package publication. Require a clean build and tests on supported Node versions on Windows and Linux. Inspect the package file list, declarations, examples, dependency graph, license files, source provenance and secrets. No private artifacts or credentials.
- Add import compatibility fixtures before freezing v1. Deprecate through documented releases and explicit migrations. Retain old readers and back up before any conversion. Require a compatibility matrix for each published adapter.
- For each release candidate, record the commit, toolchain, manifests, checksums, known gaps and rollback command. Verify installation into an empty project. Publish a package or binary only after maintainer sign-off. On regression, pin the last known working version, disable the affected capability and issue an advisory when appropriate.

### J · [Public Playground](https://revinous.github.io/Foundry/)

**Owner** — Viewer and release maintainers. The local inspector and public site share one UI and one file list.

- Offer Fox, Kinetic Sculpture and Balance. Verify the fox's shared finish can be edited independently and the sculpture can change its swing without moving its base.
- Review the exact compressed GLBs and notices before changing their pins. Keep private inputs, renderer workers and qualification records out of the deployment.
- Build with `npm run playground:build`. Serve `.playground` under a project subpath. Check component picking, code replay, motion edits, reset, download and reimport. Check controls at narrow widths and enlarged text.
- Deploy only from verified main through GitHub Actions. Verify the live link in the README and repeat the browser checks. Revert a faulty deployment by reverting the responsible commit and passing the matrix again.

### K · [Native geometry](GEOMETRY.md)

**Owner** — Scene and modeling maintainers. Use plain recipes, immutable proposals and the existing archive and revision path. Keep geometry independent of clients, renderers, native binaries and external programs.

- Build curves, transported sweeps, lofts, beveled extrusions and sampled constructive solids. Verify signed volume, winding, edge pairing and a through-hole. Fail unresolved or unsafe inputs explicitly.
- Subdivide and deform a bound mesh, preserve UV continuity within indexed charts and regenerate normals. Reject ambiguous shared geometry. Keep the remainder of the scene intact.
- Recover a design and an approved one-part revision from the modeling journal. Replaying either must reuse retained evidence. Confirm animation parity after GLB interchange.
- Build Iris in the Playground from the recipe, edit a single blade, switch models, reset, export and reopen. Confirm edits to the existing sample models reproduce from code.

**Boundary** — Native procedural modeling and editing. Exact mesh Boolean operations, authoring UV charts, global collision tests and installed client integration need separate qualification.

### L · [Organic modeling and sculpting](GEOMETRY.md#organic-shapes-and-brushes)

**Owner** — Geometry and viewer maintainers. Keep edits replayable through the existing modeling journal and baked GLB interchange.

- Blend ellipsoids and capsules into a continuous surface. Provide a procedural model that exposes its components for inspection.
- Pick on a posed mesh, apply local brushes, mirror strokes and add seeded detail. Refine a patch across split UV charts. Keep seams closed and reject inverted faces.
- Exercise misses, undo, redo, reset, budget rejection and GLB reopening. Check motion and unaffected components independently. Verify replay of an archived stroke without another evaluation.

**Boundary** — Local triangular refinement and brush editing. Global retopology, collision guarantees and a production client rollout remain separate work.

## Reproduction and evidence

From a clean checkout run `npm ci --ignore-scripts`, `npm test`, `npm run example` and `npm run demo`. Inspect [current evidence](STATUS.md) before choosing work. Record failures even when a later attempt succeeds. A recommended evidence row contains the input hash, commit, host and tool versions, execution path, expected and observed effects, retained artifacts, failures, and next unverified boundary.
