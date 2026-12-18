# Verification status

Initial development snapshot · 18 December 2026

| Area | Evidence | Boundary |
|---|---|---|
| A · Scene edits | Local tests for validation, canonical serialization, SHA-256, atomic batches, independent finishes, stale bases, snapshot isolation and a 10,000-node chain | Structural validation only. No geometry certification or database |
| B · Playback | Local tests for quaternion paths, hierarchy, step boundaries, clamping, negative loop time, seek order, pivot edits and clip replacement | Transform tracks only. No constraints, physics or skinning |
| D · Viewer study | Headless Chromium using software WebGL at 1120 × 720 and 390 × 820. Checked material change, reload, orbit by keyboard, reset, pause, seek, movement and reduced motion | Local fixture only. No general importer or GPU performance claim |
| H · First client contract | The example consumed the packed library in a separate empty directory. Reopening retained the edited digest. Counterweight vertical travel was 0.063562 m between opposite poses. The support stayed at 0.012 m | No production host connection or installed Syncore test |
| C · [GLB interchange](GLB.md) | Independent validation, re-export, shared geometry, mirrored winding, pivot motion, textured assembly, malformed files and archive recovery | One-scene GLB subset. No external resources, skinning or engine reconstruction |
| E, F, G, I | Planned in the [implementation runbook](IMPLEMENTATION.md) | No engine, provider, offline renderer, package publication or binary distribution |

## Local reproduction

On Windows with Node 24.18.0, `npm ci --ignore-scripts`, `npm test` (25 passes) and `npm run example` succeeded. A local `npm pack` tarball was installed offline with scripts disabled. Copying the two example modules to the consumer directory and running `node consumer.mjs` reproduced the result. The illustrated balance is original procedural geometry. The sample does not demonstrate continuous clearance or mechanical feasibility.

The [workflow](../.github/workflows/ci.yml) checks clean builds, tests and the consumer on Windows and Linux. Consult the run for a specific commit before claiming cross-platform results.

## Phase C verification

The public fixtures in `test/glb.test.mjs` and `examples/balance.mjs` exercise a mirrored colored assembly, animated non-origin pivot, different materials on shared geometry, generated 2×2 RGB texture, key boundaries, corrupt data and stale archives. The balance completed 66 pose checks including rest. Run `npm test` from this revision.

Separate local checks used `node tools/check-glb.mjs` on two static GLBs and a scene prepared from an evaluated kinetic master. The source assets and host-specific preparation stay outside the repository.

| Fixture | Geometry and finishes | Observation |
|---|---|---|
| Static fox | 29 components, 52,104 triangles, 7 finishes | Named bindings and raw indices, positions, normals and UVs matched. Independent viewer contact sheets matched byte for byte. |
| Static sculpture | 24 components, 49,870 triangles, 11 finishes | Same checks passed. Neither static file contained animation. |
| Animated sculpture | 28,742 triangles, 13 material groups, 2 joint identities | Original 12-second clip, four 61-key transform channels and embedded grain texture survived. At rest, 61 key times and 60 midpoints the largest world-matrix element error was below 0.00000024. The arm moved and the base remained fixed. |

The animated input supplied material slots and joint groups. It did not supply editable authoring objects. A separate source comparison checked every triangle corner, UV, normal, finish, texture pixel, joint binding and transform key after axis conversion and float32 storage. All three derivatives passed Khronos validation with zero errors and warnings. Informational messages identified unused UV sets. These results cover interchange only. They make no claim about watertightness, authoring history or installed host integration.

## Next engineering gate

Extend the sample viewer to inspect imported scenes and surface interchange diagnostics. Define host capability negotiation and storage outside this repository.
