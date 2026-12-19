# Verification status

19 December 2026 · [Studio](STUDIO.md) adds topology editing, layered materials, offline stills, structured artist proposals and reviewed refinement. Two generated recipes and two targeted revisions survived export. Replaying frozen sheets retained the stronger draft in each case with no provider or capture calls on reopen. Weighted comparisons alone leave eight-check acceptance unverified. The opt-in host migration requires separate desktop qualification.

| Area | Evidence | Boundary |
|---|---|---|
| A · Scene edits | Local tests for validation, canonical serialization, SHA-256, atomic batches, independent finishes, stale bases, snapshot isolation and a 10,000-node chain | Structural validation only. No geometry certification or database |
| B · Playback | Local tests for quaternion paths, hierarchy, step boundaries, clamping, negative loop time, seek order, pivot edits and clip replacement | Transform tracks only. Joint constraints in Phase F. No physics or skinning |
| D · [Interactive viewport](VIEWER.md) | Three.js picking, materials, local GLB import/export, seek, motion verification and recovery in Chromium | Software WebGL on Windows. Host performance tiers remain unqualified |
| H · First client contract | An installed Windows Sandbox build of Syncore opened an animated master through the packed library. Cancellation, local save, restart, selection, zoom, pivot, overlapping inspection events and fallback passed. The independent viewer reproduced the edited scene. The host recorded no provider attempts during the test. | One supported kinetic master. Recovery, invalid payloads and concurrency also tested with disposable host archives. Private integration and evidence stay in the host. No production rollout. |
| C · [GLB interchange](GLB.md) | Independent validation, re-export, shared geometry, mirrored winding, pivot motion, textured assembly, malformed files and archive recovery | One-scene GLB subset. No external resources, skinning or engine reconstruction |
| E · [Modeling adapters](MODELING.md) | Scene adapter, strict mmcad Wasm worker, one-mesh revisions, archive recovery and isolation checks | Local engine supplied separately. No native tools or installed host test |
| F · [Motion](MOTION.md) | Joint authoring, constraints, GLB, continuous bounds for supported pairs, event checkpoints and actual modeling activity | Host storage and delivery remain external. No general collision solver |
| G · [Offline rendering](OFFLINE.md) | Matched OpenUSD and standalone scalar CPU tests on Windows, including two animation poses | Local diagnostic only. No production backend, GPU or distribution clearance |
| I · [Distribution](RELEASE.md) | Frozen Phase C imports, dependency and notice checks, repeat packing, isolated offline install, typed imports and executable README examples | Local development packages only. No registry publication or engine distribution. |
| J · [Playground](https://revinous.github.io/Foundry/) | Fox and kinetic sculpture GLBs validated independently, part edits, motion and code replay, reset and reimport | Browser editor, no hosted modeling worker or cloud storage. The sculpture uses the 24-part scene with a new 12-second hinge, separate from the original animated master. |
| K · [Native geometry](GEOMETRY.md) | Creation, target-only revisions, reopen, modifier replay and a browser-built kinetic sculpture | Convex profiles and sampled Boolean primitives. Local library and Playground checks. No installed host qualification. |

## Local reproduction

On Windows with Node 24.18.0, `npm ci --ignore-scripts`, `npm test` (56 passes) and `npm run example` succeeded. A local `npm pack` tarball was installed offline with scripts disabled. Copying the two example modules to the consumer directory and running `node consumer.mjs` reproduced the result. The illustrated balance is original procedural geometry. The sample does not demonstrate continuous clearance or mechanical feasibility.

The [workflow](https://github.com/Revinous/Foundry/actions/workflows/ci.yml) checks clean builds, tests and the consumer on Windows and Linux. Consult the run for a specific commit before claiming cross-platform results.

## Phase C verification

The public fixtures in `test/glb.test.mjs` and `examples/balance.mjs` exercise a mirrored colored assembly, animated non-origin pivot, different materials on shared geometry, generated 2×2 RGB texture, key boundaries, corrupt data and stale archives. The balance completed 66 pose checks including rest. Run `npm test` from this revision.

Separate local checks used `node tools/check-glb.mjs` on two static GLBs and a scene prepared from an evaluated kinetic master. The source assets and host-specific preparation stay outside the repository.

| Fixture | Geometry and finishes | Observation |
|---|---|---|
| Static fox | 29 components, 52,104 triangles, 7 finishes | Named bindings and raw indices, positions, normals and UVs matched. Independent viewer contact sheets matched byte for byte. |
| Static sculpture | 24 components, 49,870 triangles, 11 finishes | Same checks passed. Neither static file contained animation. |
| Animated sculpture | 28,742 triangles, 13 material groups, 2 joint identities | Original 12-second clip, four 61-key transform channels and embedded grain texture survived. At rest, 61 key times and 60 midpoints the largest world-matrix element error was below 0.00000024. The arm moved and the base remained fixed. |

The animated input supplied material slots and joint groups. It did not supply editable authoring objects. A separate source comparison checked every triangle corner, UV, normal, finish, texture pixel, joint binding and transform key after axis conversion and float32 storage. All three derivatives passed Khronos validation with zero errors and warnings. Informational messages identified unused UV sets. These results cover interchange only. They make no claim about watertightness, authoring history or installed host integration.

## Phase D verification

The optional `python tools/check-viewport.py --frames 30` check passed on Windows in Chromium 156.0.8078.4 with software WebGL 2 (ANGLE Vulkan SwiftShader, Intel Core i7-13700K). Local files were supplied in animated sculpture, fox order. The checks intentionally failed an invalid shader, occluded a component inside an opaque mesh, rejected a stalled frame, recovered a lost WebGL context and preserved the prior frame on replacement failure. The test restored a changed finish with the camera held fixed and compared the canvas to the original pixels. Node tests also exercised a two-cycle fixture with no observable motion at quarter times.

Additional local UI checks opened the three Phase C derivatives at 1280 × 850, picked surfaces, inspected factors, isolated parts, framed them, navigated by keyboard and downloaded each GLB. All three downloads matched their input bytes. Reopening after a full page reload restored the component IDs. At 390 × 844 with 150% root text size the controls remained reachable without horizontal overflow. No external requests were observed.

- The fox crescent showed amber milk glass, metallic 0 and roughness 0.48. The static sculpture counterweight showed brushed copper, metallic 0.87 and roughness 0.27.
- The animated sculpture exposed 13 drawable material groups. The counterweight surface read approximately 0.94 metallic and 0.21 roughness. The base retained its RGB texture. Scrubbing the 12-second clip changed the rendered image. Across 177 sampled times, a moving group's sampled vertical extremes occurred at 4.4 and 7.4 seconds. A depth-tested mask and clean color frames confirmed change from two yaw angles (+0.42 and −0.48 radians).

### Local timing observations

Each cell gives p50 / p95 across 30 requested frames after four warmups at 640 × 480 CSS pixels and device scale 1. The static cases force redraws for measurement. The demo normally sleeps between inputs when paused.

| Fixture | Center pick ms | Draw submission ms | Frame interval ms | Draw calls | Used JS heap MB |
|---|---|---|---|---|---|
| Balance at rest | 0.0 / 0.2 | 0.7 / 1.0 | 16.7 / 16.7 | 12 / 12 | 56.5 / 57.3 |
| Balance moving | 0.1 / 0.2 | 0.8 / 1.1 | 16.7 / 16.7 | 23 / 23 | 46.8 / 57.7 |
| Animated sculpture | 1.3 / 1.5 | 0.8 / 1.1 | 16.7 / 16.8 | 27 / 27 | 62.6 / 63.2 |
| Fox, 52,104 triangles | 2.0 / 2.3 | 0.8 / 49.6 | 16.7 / 50.1 | 30 / 30 | 128.4 / 128.8 |

The dense fox showed occasional frame stalls. The heap measurement includes the page and test harness. Submission times exclude GPU completion, and frame intervals include browser scheduling. The measurements do not predict installed hardware performance. No consumer tier budget has been agreed or enforced. No automatic detail reduction was applied.

## Phase E verification

The standard suite covers both concurrent and repeat delivery, changing inputs, unknown targets, shared geometry, tampering, stale bases, disabled capabilities and cancellation. A child process exited after writing the GLB and pending receipt and before publishing the outcome. Recovery marked it unknown without invoking the adapter again. A published result reopened independently through `reopenModel`.

The separate `node tools/check-modeler.mjs /path/to/forma.wasm` check passed on Windows with Node 24.18.0 and the pinned mmcad module. It exercised deterministic solid generation, an animated arm edit, reserved names, external reference refusal, deadline, output and memory limits, cancellation and replay. CI runs the engine-independent tests. No third-party binary is fetched by the workflow.

Additional local checks used the Phase C models. All candidate outputs passed independent GLB validation with zero errors or warnings. The viewer reopened the edited files, preserved selected component and material values, and saved byte-identical GLBs. Two independent runs of each strict creation recipe produced identical bytes.

| Model | Observation |
|---|---|
| Fox | The previous diagnostic recipe failed strict mode. A separate repaired copy used finer body tessellation, separated coincident smile strokes and shifted the tail cut by 0.02 mm. That changed six meshes and retained 29 identities and seven finishes. A subsequent nose profile change altered only the nose. The strict assembly has 54,568 triangles. |
| Sculpture | Strict creation reproduced the original 24 components and 11 finishes. A radius edit changed both the rocker and counterweight and was refused. A change to the counterweight face affected that mesh alone, moving the triangle count from 49,870 to 49,880. |
| Sculpture with host motion | A separate copy used the saved 12-second rotation with compensating translation on seven moving parts. All 14 tracks and poses remained equal across the mmcad face edit. Three.js verification checked rest, 61 keys and 60 midpoints. These clips were supplied by the host. |
| Original animated master | The scene adapter loaded the evaluated snapshot and increased the counterweight surface depth 3.5% around its local center. The other 12 meshes, 13 finishes, grain texture, both joints and four source tracks were preserved. All 122 pose checks passed. |

In one local measurement, creation and revision took 3.70 and 4.72 seconds for the fox, 1.21 and 2.11 seconds for the static sculpture. Worker peak RSS was under 94 MiB. These timings include archive construction, exclude independent review, and depend on host and runtime. No model service, native Blender session, automatic animation generation or installed client was exercised.

## Phase F motion

Windows, Node 24.18.0, Chromium 156.0.8078.4 and software WebGL. Reproduce the public cases with `npm test` and `python tools/check-viewport.py` against the running demo. The browser check now probes every supplied clip. Private models and external engine binaries stay outside the repository.

- The original animated sculpture kept its 28,742 triangles, 13 materials and four source tracks. A separate clip first rocked ±0.18 rad. Moving the pivot up 10 mm left all tracks intact. A subsequent quintic easing and constraint edit reached +0.21 rad at 1 s and −0.20 rad at 2 s. Restoring the previous clip reproduced the pivot-only revision. The base stayed grounded. The counterweight envelope cleared the base for the whole sweep.
- Initial archive verification failed because nested joint field ordering changed the derivative hash. Canonicalizing those fields fixed reopen and byte-identical GLB re-export. Final three-clip GLB SHA-256 `52d3be91fb068c3ea512453cde2a489e33c46991a1852d7f544a3a20161d0bd5`. Khronos validation had zero errors and warnings. Three.js and reimport checks covered 380 poses including rest, keys and midpoints with maximum matrix error below 2.38 × 10⁻⁷. All clips showed visible movement from two angles.
- In a separate UI edit the inspector rejected an excessive angle, accepted revised limits, changed the pivot and keys, then undid the change. After export and reopen, selecting the counterweight drove 1.2 s of outbound travel. Clearing the selection restored the original pixels. Reduced motion suppressed automatic playback.
- A fresh 24-part mmcad sculpture job triggered the saved event clip through the modeler activity observer. One start and one finish drove travel, hold and return. The repeated request used the receipt and emitted no extra activity. Pauses, reconnects, out-of-order events, duplicate replies, slider crossings and missing returns have deterministic regression tests. No installed host or remote event service was involved.

## Phase G verification

Node 24.18.0 on Windows x64, local development tree based on d8a0b59. All 43 Node tests and the standalone consumer example passed. Used the [offline qualification commands](OFFLINE.md) with CPython 3.12, OpenUSD 26.11, Mitsuba 3.9.1 scalar RGB and four threads. Chromium 156.0.8078.4 used software WebGL. Each run generated a frame receipt and an independent browser comparison. All four final runs loaded and rendered without renderer warnings. The public balance is reproducible from the repository. Client assets and images stay outside it.

| Model and scene digest prefix | Pose | Samples | Wall seconds | Silhouette IoU | Mean channel difference, 0–255 |
|---|---|---:|---:|---:|---:|
| Fox, 0a7523d4b320 | Rest | 256 | 63.0 | 99.78% | 30.9 |
| Kinetic, 4fa95312e257 | 4.4 s | 256 | 45.3 | 99.26% | 22.5 |
| Same kinetic revision | 7.4 s | 128 | 24.4 | 99.23% | 22.8 |
| Public balance, 575727f92ff2 | 1.5 s | 64 | 7.8 | 98.89% | 21.0 |

Client shots used 800 × 600, zoom 1.13 for the fox and 1.2 for the kinetic poses. The public example used the 640 × 480 defaults. Wall time includes conversion, image, mask and receipt preparation, excluding the subsequent browser run. Pixel counts compare common foreground only. In the kinetic images the center of copper-colored pixels in the left 300 columns rose 63.45 px offline and 63.56 px interactively. The camera and revision matched across poses. No temporal denoising or continuous-motion claim.

The first four-color card exposed a vertical UV inversion. Restoring top-origin PLY coordinates after USD conversion fixed it. The final calibration detected the expected red, green, blue and white quadrants. Against plain mean linear RGB near 0.59, tilting the normals yielded about 0.31 and changing only metallic yielded about 0.10. The red emission override added about 2.0 red. Removing the blocker exposed 831 receiver pixels with linear intensity differences above 0.025 in the initial passing run. The test also forced an unsupported device, killed an expired child and rejected publication of an expired job. Stale and invalid settings left the original editable.

## Phase K verification

Windows x64, Node 24.18.0, development tree based on 0f11ee2. Run `npm test` and follow [the inspector checks](VIEWER.md). The geometry cases verify positive signed volumes and paired edges, a cylinder cut through a box, a coarse grid that rejects an unresolved bore, and a finer grid that resolves it. The adapter rebuilt one animated Iris blade and retained the other 23 meshes, all materials, transforms and the clip. Reopening and retrying the same operation invoked the adapter zero additional times. The independent GLB check compared 194 poses. Code replay produced matching GLB bytes after a fox head edit and a sculpture counterweight edit.

The local Chromium check exercised a rejected edit, Loop subdivision, taper and twist, gallery switching, restoration of the initial digest, GLB export and reimport with motion. Narrow checks used 390 CSS pixels at normal and 150% root text. These checks cover mechanics, not artistic scoring, manufacturing tolerances or host rollout.

## Phase L verification

Windows x64, Node 24.18.0, development tree based on dbbe7e5. The 62 tests include six organic modeling cases. The editable Mochi example has 19 parts and 54,192 triangles. Its blended body has 27,832 triangles with no open, inconsistent or overused edges or degenerate faces. Tests cover split UV charts, local subdivision, mirrored detail, out-of-budget proposals and face reversal. The Iris journal reopened a single blade edit, replayed with no new evaluation and matched 194 sampled poses after GLB interchange.

Chromium 156 with SwiftShader exercised all five brushes and local refinement on Mochi. Early Carve and Grain strokes folded thin triangles. Interpolating face normals at brush scale resolved those observed failures with the reversal guard enabled. A drag on the fox head and another on the kinetic counterweight at 3 s each survived undo, redo, reset and GLB reopening. An initial exact comparison of in-memory digests across GLB conversion failed. The browser checks exact digests for undo and redo and byte-identical re-export at GLB precision after reimport. The toolbar also opened and closed at 390 CSS pixels with 150% root text without horizontal overflow.

This evidence covers local editing, interchange and playback. It does not measure production GPU performance or qualify an installed host.

## Next engineering gate

Registry publication requires a separate maintainer decision. Consumer hardware budgets and engine distribution qualification remain open.
