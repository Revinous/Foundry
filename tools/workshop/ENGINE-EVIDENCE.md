# Local engine verification • dev.11

20 December 2026. See [implementation plan](../../docs/ENGINE-IMPLEMENTATION.md). These are checks on real local software, controlled inputs and hardware. No live provider, installation, release or artistic acceptance score.

| Stream | Demonstrated | Still open |
|---|---|---|
| Creative SDK | S1 and S2 geometry parameter updates. Discover a program, create or add nested groups, edit scalars by member ID, save and reopen. Preserve unrelated hand edits, reject ambiguous membership and shape conflicts. | Full graph editing, reusable functions, spatial queries and dependency-based partial evaluation. Membership, material and joint parameters must remain stable during a rebind. |
| Runtime | R1 and a local R2 consumer. One private worker, fixed configuration, matching-prefix reuse, rollback, branch reconstruction, explicit close, idle eviction and recovery from journal after process loss. | Dirty-part compilation, live viewport streaming, progressive GPU scheduling, long-session RAM and VRAM qualification, installed run. Every call still sends the acknowledged snapshots. |
| Geometry | G1. Closed polyhedral shells and face extrusion with cap identity, bounds, failure checks and independent GLB reimport. | Edge loops, seam transfer, adaptive remeshing, general cross-part intersection detection. |
| Rendering | V1 and part of V2. Opt-in CUDA RGB tracing with OptiX evidence on an RTX 3080. Default scalar CPU and WebGL retained. Optional denoise, bloom, perspective and aperture controls. | General material graphs, authored light rigs, persistent GPU scene residency across trace jobs, multi-GPU selection. A warm Node host does not imply a resident GPU renderer. |
| Dynamics | D1. Planar box tumbling, impact torque, friction, rest, pose inspection, edit and restore. | Multi-body and arbitrary-axis contacts, moving cloth colliders, skinning, particle systems and volume transport. |

## Repeat the checks

From a trusted Foundry checkout, build with `npm run build`. To include hardware, point `FOUNDRY_PREVIEW_PYTHON` at the provisioned Chromium host, and `FOUNDRY_TRACE_PYTHON` and `FOUNDRY_CUDA_PYTHON` at the pinned Mitsuba interpreter. Run `node --test --test-concurrency=1 test/*.test.mjs`. Result on Node 24.18.0 was 174 passed, zero failed, zero skipped. The separate Python MCP client check passed read-only reconnect and denied writes, restore and replay, hardware WebGL preview, scalar tracing and matching cloth and rigid poses. See [GPU evidence](RENDER.md) for hardware details and [solver limits](PHYSICS.md).

Run `node examples/torsion.mjs NEW_DIRECTORY` to create a 69-part kinetic study, close the authoring journal, reopen and change the twist from 5 to 14 degrees per level. This updates 60 shapes. The central layer has zero angular offset and is unchanged. The evaluated GLB SHA-256 was `e8d28f7f79a25dfed5ff0de34e51d3c3d7c2fd494a7b86a2dddaffa29a65413f`. With the optional CUDA interpreter the example also produces six-view sheets at 480 px per view and 96 samples with denoising. The example was scripted and is not a model-quality benchmark.

To reproduce the inspection timing, read both Torsion revisions with Session and snapshot, then supply them as snapshots with render {} and one inspect call for blade-4. Compare seven fresh CLI launches to seven serial invocations after one warmup of the persistent adapter on identical data. In this single local trial, cold median was 605.1 ms and warm median 82.2 ms. The first persistent invocation cost 586.8 ms. Both cached snapshots were reused on every warm inspection and all operation results were identical. This excludes SDK, rendering, and Syncore's pin verification. Do not extrapolate to generation throughput.

Only the compiled geometry library and documentation enter the local dev.11 web package. The separately trusted developer adapter is source only. Re-provision pins for a verified new tree. Retain the previous web compiler for old scenes. For program-authored models preserve the journal or the binding envelopes when continuing the project. A plain GLB is not a program archive.
