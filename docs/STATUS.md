# Verification status

Initial development snapshot · 18 December 2026

| Area | Evidence | Boundary |
|---|---|---|
| A · Scene edits | Local tests for validation, canonical serialization, SHA-256, atomic batches, independent finishes, stale bases, snapshot isolation and a 10,000-node chain | Structural validation only. No geometry certification or database |
| B · Playback | Local tests for quaternion paths, hierarchy, step boundaries, clamping, negative loop time, seek order, pivot edits and clip replacement | Transform tracks only. No constraints, physics or skinning |
| D · Viewer study | Headless Chromium using software WebGL at 1120 × 720 and 390 × 820. Checked material change, reload, orbit by keyboard, reset, pause, seek, movement and reduced motion | Local fixture only. No general importer or GPU performance claim |
| H · First client contract | The example consumed the packed library in a separate empty directory. Reopening retained the edited digest. Counterweight vertical travel was 0.063562 m between opposite poses. The support stayed at 0.012 m | No production host connection or installed Syncore test |
| C, E, F, G, I | Planned in the [implementation runbook](IMPLEMENTATION.md) | No engine, provider, offline renderer, package publication or binary distribution |

## Local reproduction

On Windows with Node 24.18.0, `npm ci --ignore-scripts`, `npm test` (17 passes) and `npm run example` succeeded. A local `npm pack` tarball was installed offline with scripts disabled. Copying the two example modules to the consumer directory and running `node consumer.mjs` reproduced the result. The illustrated balance is original procedural geometry. The sample does not demonstrate continuous clearance or mechanical feasibility.

The [workflow](../.github/workflows/ci.yml) checks clean builds, tests and the consumer on Windows and Linux. Consult the run for a specific commit before claiming cross-platform results.

## Next engineering gate

Start C with a static triangle and a shared-mesh assembly. Retain resource identity and report every unsupported field. Add a moving fixture before claiming animated interchange. In parallel, define the private host capability negotiation and storage contract outside this repository.
