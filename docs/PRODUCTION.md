# Foundry production engine · implementation runbook

20 December 2026 · [Engine workstreams](ENGINE-IMPLEMENTATION.md) · [Motion](MOTION.md) · [Rendering](RENDERING.md) · [Verification](STATUS.md)

For offline rendering after P7, follow [Realism in moving scenes](REALISM.md). The browser preview remains available without native tools.

For lifelike geometry, surfaces, environments, character performance and independent visual acceptance, see the [R11–R20 implementation runbook](ORGANIC-REALISM.md).

## Target

A director can ask for a short film, review a storyboard, change one prop or camera move, reopen the production and deliver a movie locally. Each edit retains the underlying models, clips, rights, creative decisions and review history. An agent should use the same operations as a human editor and see the actual frames.

Baseline is a scene document, Studio compiler, clip sampler, orthographic viewer, Workshop and separate render adapters. A manually encoded movie established feasibility. It did not qualify a native exporter. Begin with single-scene silent shorts. Track planned, implemented, locally verified, host-qualified and released separately.

## Invariants and ownership

- Foundry owns scenes, camera, editing, sampling, rendering and media. The host owns identity, prompt, decisions, approvals, file access, accounting, recovery and escalation. No embedded provider, secrets, author scripts or path execution. Preserve the [Workshop](WORKSHOP.md) trust boundary.
- Embed the editable scene and versioned cut in a project. Bind edits to the scene digest. Reject stale data until explicitly rebound and rechecked. Keep existing scene v1, GLB interchange, old cameras and materials working. GLB alone is not a film project.
- Use the same frame evaluator for previews, seeks, probes and delivery. Integer frames on a shared clock, independent of wall time or scrub order. Camera movement alone never proves subject animation.
- Keep the runtime dependency-free. Report unsupported combinations, never silently downgrade or rename a blob. Review [distribution](LICENSING.md) and provenance before shipping external codecs or assets.
- Record revision, scene and cut hashes, toolchain, exact tests, limits, timings, peak resources, intervention count and artifact location. No model-generated claim counts as verification.

## Execution board

| Phase | Prerequisite | Owner and output | Exit drill |
|---|---|---|---|
| P0 · baseline | current engine | Integration, animated and static fixtures | Snapshot scene, GLB and sampled poses before editing. Replaying the original must still work. |
| P1 · cameras | P0 | Viewer, perspective lens and camera keys | Vary lens, dolly and aim independently. Verify framing at two resolutions and after reopen. |
| P2 · timeline | P0 | Core, shot and clip tracks on one clock | Cut, hold, retime, reverse, seek out of order, save and reopen. Reject missing clips and stale bases. |
| P3 · delivery | P1 + P2 | Media, local silent movie and editor | Independently decode every frame, verify duration, dimensions, cuts, seek and no overlays. Cancel and retry. |
| P4 · artist | P1–3 + S/R | Workshop and host, brief to editable direction | Fresh agent discovers operations, revises one shot after seeing dailies and reopens without duplicate calls. |
| P5 · assembly | P2 + G/S | Assets, reusable actors and stages | Use one prop twice, override one instance and update the source. Resolve broken references before rendering. |
| P6 · performance | P2 + D | Rig, deformation and simulation | Animate a weighted actor interacting with a prop. Verify contact, limits, occlusion, cache seeks and bake. |
| P6.5 · inspection | P5 + P6 | Temporal review, mesh contacts and scoped repairs | Find contact in a finished cut, inspect the affected parts, repair the shared model, then verify every frame and the saved film. |
| P7 · look | P1 + V | Materials, lighting, camera effects and final render | Qualify color, reflections, focus, blur and temporal stability at delivery resolution. |
| P8 · editorial | P3 + P5 | Multilayer editing, compositing, sound and captions | Retime a dialogue sequence. Reopen with sound within one frame and reproduce a complex transition. |
| P9 · render queue | P3 + R | Streaming encode and resumable jobs | Interrupt, resume verified spans, invalidate changed shots and compare against a clean render. |
| P10 · qualification | relevant lanes | Independent review and release | Fresh briefs, exact installed build, independent playback, distribution audit and rollback. |

P1 and P2 run together. Keep Creative SDK, persistent runtime, geometry, rendering and dynamics in the existing engine backlog active. Extend the same modules. Film delivery cannot close a missing modeling, simulation or shader milestone.

## P0–P3 · first vertical slice

1. Bind an ordered shot list to an unchanged scene. Each shot owns an ID, frame count, clip or rest, source in and out times, and camera keys in local frames. Cuts are contiguous. The incoming shot owns the boundary. The final sample is length minus one.
2. Use perspective with a 24 mm vertical gate and focal length in mm. Use unwrapped orbit angles, distance and offsets relative to the fixed rest bound. Preserve intentional revolutions. Ease, hold or interpolate between keys. Keep selection and modeling navigation out of the film viewport. Never refit every pose.
3. Author through typed data and the editor. Require play, pause, single-frame step, scrub, camera keys, shot selection, duplication, deletion, clip timing and save/reopen. Validate an entire proposed cut on a copy before replacing the active one.
4. Sample source time on a half-open interval. Support reverse and freeze. Convert frame indices independently to microseconds. Use bounded encoder submission, progress, cancellation and cleanup. Fail on reordered frames, missing decoder configuration or resource overflow. Retain the editable cut after failure.
5. Use browser WebCodecs AVC and a local single-track MP4 writer. No runtime download. Test the container with an independent decoder. Check camera-only motion on a static subject and real subject motion with the camera locked. Exercise unavailable codec, invalid edits and cancellation. Keep the initial short-form memory policy explicit.
6. Follow up with linked cameras, focus, safe guides, attach-to-node tracking, fractional rates, shot handles, alternate codecs and optional offline adapters. Test every advertised combination on real devices.

## Run the first build

Use Node 22 or newer. With dependencies installed, run `npm run demo` and open the printed loopback URL. Select a model or **Open** an existing scene, Studio recipe or GLB. Choose **Film**. An animated clip starts at its original duration rounded to frames. A static model starts with a four-second camera move.

- Scrub or step to a frame. Change orbit, tilt, lens, distance or aim to set a key automatically. The diamond selects it. Easing belongs to the outgoing interval. A camera move from 0 to 360 goes all the way around.
- Duplicate a shot, reorder with the arrows and choose a source. Set **In** and **Out** in milliseconds. Reverse them to play backwards. Use equal values for a freeze. Trimming shot length rescales camera key times and rejects collisions. Changing the frame rate changes playback length, leaving frame indices unchanged.
- **Save film** downloads a self-contained `.film.json` snapshot. Use **Open film** or **Open** to restore it. Keep the original Studio or Workshop source for further procedural modeling. The film embeds the evaluated scene and cut, not its entire authoring history. Save before switching scene revisions or closing the page. Ordinary GLB export does not include the cut.
- **Export MP4** creates a silent H.264 movie on the device. 360p, 720p and 1080p are offered, subject to encoder support. Localhost or HTTPS is required. The current adapter holds encoded samples in memory, defaults to a 256 MiB payload budget and rejects more than 216,000 frames. These are exporter safeguards, separate from the timeline and the agent's effort. Export may take longer than playback. Cancellation discards partial output.

### Same path for a host application

Use a dedicated visible canvas with nonzero dimensions, a scene and the host's Three.js namespace T. The preview viewport owns its renderer and should be disposed when closed.

```js
import { createProduction, exportMP4, openProduction } from "@revinous/foundry";
import { createViewport } from "@revinous/foundry/viewer";

const studio = await createProduction(scene);
const cut = studio.start();
cut.shots[0].keys[0].lens = 50;
const project = studio.save(cut);
const { production, cut: reopened } = await openProduction(project);
const film = production.compile(reopened);
const view = createViewport(T, canvas);
try {
  const ok = await view.replace(production.scene(), production.revision,
    production.rest(), { preserve: false });
  if (!ok) throw Error("No film viewport");
  view.filmFrame(film.sample(0), 960, 540);
  const mp4 = await exportMP4(film, {
    width: 1280, height: 720,
    draw: frame => view.filmFrame(frame, 1280, 720),
  });
  // Pass this Blob to the host's approved save action.
} finally {
  view.dispose();
}
```

The reference camera uses the rest-pose bounding box center and half its diagonal as one radius. All shots share that frame of reference. The film uses its own studio lighting and background. Editor selections, custom editor light sliders and editor navigation are excluded. The adapter uses WebGL preview quality. It does not feed offline path-traced frames into this first encoder.

### Reproduce

Run `npm run playground:build`, `node --test --test-concurrency=1 test/*.test.mjs` and the demo. In a second shell with Python Playwright, Chromium and imageio-ffmpeg, run `python tools/check-film.py --port 4173` and `python tools/check-viewport.py --port 4173`. Change the port to match the demo. The independent decoder is only used for testing. The editor has no FFmpeg dependency. Record actual skips and codecs, including unavailable GPU adapters.

## P4 · agent operation contract

Use the shared Workshop registry. Expose read-only capabilities, shot inspection, frame samples, contact sheets and motion measurements. For writes, require approved scope, immutable base and idempotency key for create, revise, split, move, restore and render. Return a validated diff, affected frame spans and cost projection. Use typed diagnostics with shot, frame, component and allowed fixes. No arbitrary scripts or unsanctioned asset imports.

Map the brief to purpose, visual references and rights, audience, protected details, actors, action beats, camera grammar, style, sound, duration, aspect and delivery. Ask about high-impact unresolved choices. Record requirements separately from suggestions. Preserve open obligations across pause, restart, handoff and compaction. Before changing a shot, predict affected ranges and retain a rollback point. Use the host's shared recovery for typed failures and a changed strategy. Never silently drop a requirement or fund a blind retry.

Test a product spot, a mechanical sequence and an unfamiliar narrative without technique hints. Inspect actual encoded frames near transitions and between keys. Check counts, identity, occlusion, framing, contact and continuity locally. Keep artistic scores and mandatory findings separate. An exceptional claim requires both independent scores at least 85 and all eight criteria. No score for unobserved work.

The first P4 [Workshop adapter](WORKSHOP.md#film-direction--source-checkout) supplies discoverable operations, shot-level changes, review sheets and private movie receipts. The host still owns approvals, requirement tracking and grading. Testing an artist through stdio does not qualify a different installed host.

## P5–P9 · builds and failure cases

### P7 · direct the light and lens

Open **Film → Lighting & lens**. Set the key angle and intensity, then balance fill and rim against the subject. Move to a later frame and change one channel to animate it. Use a small aperture first. Focus on the detail that must stay legible. Check fast silhouettes with the shutter open, then close it to distinguish real contact from blur. Reset the track to compare against the original lighting. **Save film** keeps the editable tracks with the scene.

```js
// For a shot of at least 24 frames
shot.look = [
  { frame: 0, keyYaw: -48, keyPitch: 42, fill: 0.4, rim: 1.2,
    reflections: 1.1, focus: 0, aperture: 0.012, shutter: 60, bloom: 0.06 },
  { frame: 23, keyYaw: -20, exposure: 1.1 }
]
```

Keys start at local frame zero. Each channel interpolates linearly from its own keys and defaults and holds after its last key. See `filmLookChannels` for ranges. Focus offsets the target distance in rest-bound radii and aperture measures the lens radius in the same units. Shutter angle controls the fraction of a frame sampled. Zero aperture and shutter give a sharp exposure. Omit the track for legacy rendering.

The WebGL2 film path takes eight deterministic samples of geometry, lights, shadows and camera per frame. Exposure stays inside the shot. Studio reflection cards respond to roughness. Translucent surfaces composite in linear light before bloom, ACES tone mapping and display encoding. Floating point render targets are required. This is rasterized studio lighting. It does not calculate scene-wide light transport or reflections of adjacent actors. Large apertures or long shutters can expose discrete samples on fine edges. Inspect highlights, focus and silhouette edges at export resolution.

Use the [reference passes](PASSES.md) for depth, normals, component masks and motion with visibility checks. These are optional analytical buffers and do not change the beauty image. Record the actual rendering device from dailies and delivery. Compare identical poses and cameras with and without the track, then check new direction separately.

### P6.5 · review moving geometry

1. Identify pairs of surfaces that must stay apart. Record intentional contacts separately, including attachment points. Bind the policy to source IDs before generation. Never let a proposed edit weaken that policy.
2. Use [Workshop](WORKSHOP.md) to check the full cut. Include every copy of each actor, even if hidden. Compare each contact's interval and witness point with the choreography. An occlusion in one view alone cannot establish contact.
3. Inspect frames around a fault. Select the affected actor and parts, rotate the camera or use wireframe. In Playground, step to the boundaries, set **In** and **Out**, enable **Loop**, then play. Marks are local to playback and do not trim the cut.
4. Reshape the smallest authorized set. Retain stage, clip, appearance and camera bindings, review new renders and run the policy on the new revision. Discard stale evidence. An aborted scan is inconclusive.
5. Reopen the result, verify media hashes and protected motion, and check attachment points independently. Test collisions between frames separately if a continuous guarantee is required.

Library and Workshop provide evidence. A consumer that requires contact-free delivery must enforce its policy before calling the exporter. Pair selection is explicit because a joint touching its bearing can be intentional.

P6 implemented locally. In [Stage](ASSEMBLY.md), change speed or offset per actor. Workshop also accepts keyed holds and travel. The [rig sampler](RIGGING.md) blends layers, solves two-bone reach and bakes shape and skin deformation. [Dynamics](DYNAMICS.md) provides deterministic sampled contacts and caches for sphere proxies, particles, cloth and strands. Inspect contact diagnostics and bake losses before delivery. A film preserves sampled motion. Keep the source rig and solver inputs for edits. See [verification](STATUS.md) for the distinction between controlled tests and the live director trial.

P5 implemented locally. See [assembly](ASSEMBLY.md) for the API and [verification](STATUS.md) for evidence. In Playground, open a scene and choose **Stage**. Place an actor, duplicate it, adjust the individual finish, and save the stage. Open the assembled scene in Film, set the shot timing and save the film separately. Keep the stage for linked asset updates. The film contains a baked scene and editable cut. A later stage edit requires a new bake. The current stage does not apply changes silently to previously exported films.

- **P5** Index assets by content and provenance. Separate source, proxy and render meshes. Assemble nested instances with stable paths, materials, collections and visibility tracks. Detect cycles, orphaned references and texture loss. Review dependency scope before updating. Preserve originals on failed migration.
- **P6** Extend the sampler with weighted layers, constraints, IK, skinning, shape keys and deterministic caches for cloth, rigid bodies, hair and particles. Define substeps and seeds. Check sliding, penetration, moving colliders, deformation and actor identity. Record bake losses. Distinguish playback from simulation.
- **P7** See [lighting and lens controls](#p7--direct-the-light-and-lens), [pass semantics](PASSES.md) and [device comparisons](STATUS.md). Keep checks for transparent edges, occlusions, moving highlights and shot boundaries.
- **P8** Add tracks, blends, handles, masks, titles and grading. Map a sample clock rationally to frames. Support authorized local sound, trims, fades, captions and final mix. Verify silence, drift, missing media, dialogue overlap and timing changes. Keep silent export available.
- **P9** Predict resource demand and reserve before admission. Stream chunks and journal verified ranges. Bind caches to engine build, assets, camera, timebase, lights, color and settings. Write atomically. Test disk pressure, corruption, device loss, cancellation and repeated resume. Never overwrite a prior successful delivery.

## P10 · decision to ship

Run serial core tests, package allowlist, static build and browser tests. Reopen projects and movies offline. Test the installed host separately. Measure time to first frame, render seconds per second, peak RAM/VRAM, output bytes, provider usage and interventions. Review licensing and changed public contracts. Require a separate publication decision. Roll back by disabling new entry points, preserving projects and the last compatible readers.

## Capability tracking

Use [Blender's disciplines](https://www.blender.org/features/) as workflow comparisons. One fixture establishes a slice. Parity needs representative edits, reopen, interchange, performance and artist usability at comparable scope.

| Discipline | Starting evidence | Remaining capability or proof |
|---|---|---|
| Modeling | Procedural geometry, brushes, selected mesh edits | General topology, seams, paint transfer, multires detail recovery |
| Animation | Joints, curves, pose sampling | Character skinning, constraint systems and layered performance |
| Rendering | WebGL and separate offline paths | Shader networks, matched illumination and render passes |
| Dynamics | Bounded examples | Coupled solvers, deformation, particles and volumes |
| Editing and VFX | P1–3 initial target | Audio, compositing, tracking, multilayer edits and delivery at scale |
| Artist tools | Workshop and measured previews | Agent-directed shots and end-to-end installed evidence |

Do not extrapolate a percentage from a count of API names.
