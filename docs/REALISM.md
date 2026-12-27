# Realism in moving scenes

For the next implementation phases and independent visual review, follow [Lifelike environments and characters](ORGANIC-REALISM.md). This page covers the existing R6–R10 offline pipeline.

## Scope and baseline

P7 gives the interactive player a lens, a shutter and a studio reflection map. The offline path tracer handles indirect light, transmission and scattering. Two short moving scenes have passed [technical delivery checks](STATUS.md). Photographic realism remains unverified. Preserve both the portable film and the previous preview path. This is a source-checkout feature and uses the separately provisioned [offline runtime](OFFLINE.md).

## Implementation and review order

| Work | Implementation | Evidence required |
| --- | --- | --- |
| R6 · Offline animation | Freeze the saved production, bind the world to the film hash, sample the real camera, visibility, geometry and lighting from the timeline. Use the same Y-up metric space and 24 mm vertical gate. Average subframes in linear light. | Reject stale inputs and unsupported surfaces, exercise cuts and deformations, retain the device, seed, source and output digests. Decode a real movie. |
| R7 · Light transport | Use the pinned native path or volume path integrator. Preserve emissive geometry, transmission and surface roughness. Support explicit bounce controls and per-shot studio lights. | Compare one bounce against multiple bounces on the same shot. Inspect reflected geometry, indirect light in shadow, glass and contact shading. No preview substitution. |
| R8 · Environments | Provide adjustable daylight, a directional sun, depth-based aerial perspective, procedural landforms, vegetation and reflective water in metres. Keep generation separate from rendering. | Run the first visual trial on an environment. Check foreground detail, distance ordering, silhouette stability, reflected surroundings, scale, noise and motion. Compare a changed sun and haze setting. |
| R9 · Character surfaces | Bind skin scattering lengths to closed surfaces. Add directional fiber highlights and cloth sheen. Preserve actual eye, eyelid, hair, clothing and facial geometry and independent motion. | After the environment test, check a clothed adult portrait. Compare scattering on and off, inspect eyes, hairline, lids, ears, jaw, clothing intersections and movement from several frames. |
| R10 · Qualification | Preserve frame evidence before encoding. Render to fresh private output, fail closed on missing device or stale receipt. Check replay without model calls. | Verify every frame and movie digest, original scene, exact world, frame count and timing. Record subjective visual defects separately from technical results. |

## Review rules

Inspect full-size images and contact sheets. A flat backdrop, disconnected scenery, arbitrary scale, obvious repetition, floating objects, plastic skin, faceted anatomy, rigid fiber clumps, eye or cloth penetration, noisy shadows and discontinuities are reasons to revisit the appropriate phase. Do not substitute a beauty score for those checks. Keep a failed take for comparison. Distinguish geometric depth haze from participating media, a surface fiber shader from individual strand transport, and a portrait from a fully rigged body. Never report general photorealism from a single trial.

## Operating boundary

Accept validated local data only. Scenes cannot name a renderer, executable, script, asset path or shader program. The trusted host selects the offline toolchain, output, frame range, time and sample budget. Protect the existing still evidence path, use a unique temporary job and publish completed outputs only. Do not install redistributables or bundle third-party binaries. Older films can still use the default studio. The director can continue to use interactive previews before committing to a more expensive final render.

## Reproduce from the source tree

Build TypeScript first. Use the Windows interpreter from [offline setup](OFFLINE.md) for native rendering and a host Python with local Playwright Chromium for encoding. Work in a new directory. The sequence below assumes the offline interpreter is available as `$trace`. Select CUDA explicitly only on a qualified single-device host. Omitting that switch selects scalar CPU tracing.

```powershell
npm.cmd run build
python -B tools/offline/check-film.py $trace
node examples/realism/save.mjs environment ../inlet
& $trace -I -B tools/offline/film.py ../inlet.film.json ../inlet-frames --world ../inlet.world.json --cuda --width 896 --samples 128 --denoise
python -B tools/offline/film-encode.py ../inlet.film.json ../inlet-frames ../inlet-video --world ../inlet.world.json
node examples/realism/save.mjs humanoid ../portrait
& $trace -I -B tools/offline/film.py ../portrait.film.json ../portrait-frames --world ../portrait.world.json --cuda --width 896 --steps 2 --samples 80 --bounces 12 --denoise
python -B tools/offline/film-encode.py ../portrait.film.json ../portrait-frames ../portrait-video --world ../portrait.world.json
```

Use any saved Foundry film instead of an example. Omit the optional world file from both commands for default studio lighting. Use `--start 10 --count 1` for an inspection frame. Start and count are integers. A count of zero takes the remaining cut. Width must produce even 16:9 dimensions up to 1920 × 1080. Encoding supports up to 60 fps. Use `--timeout` in seconds to bound the native job. Frames are rendered serially into a fresh folder and published together on success. Budget disk space for the plan, per-frame pose data, depth buffers when using haze, and the rendered sequence. For long films render bounded ranges separately. There is no automatic stitching or restart of interrupted ranges.

The saved film is the editable source. The optional separate JSON document has two keys. `filmSha256` identifies the exact bytes of the saved film and `world` contains these controls. Revalidate role assignments and regenerate the binding after editing. A changed source fails closed. Keep both files when moving between machines. The Playground opens the film but does not display or resave the offline sidecar.

| Field | Units and semantics |
| --- | --- |
| sunYaw, sunPitch | Both in degrees. Yaw zero faces positive Z. Positive pitch raises the sun above the horizon. |
| power, sky, turbidity, haze | Required with sun angles. Direct and sky multipliers, atmospheric scattering control and primary-ray extinction per metre. Optional clouds ranges from zero to one. |
| skin | Map from material ID to mean free path in millimetres. Closed outward dielectric surfaces only. |
| hair, fabric | Separate arrays of bound material IDs. No ID can serve two roles. |

The indoor path uses emissive HDR cards directed by key, fill, rim, warmth, softness and reflection settings. The daylight path uses the sun and sky instead of the indoor cards. Real geometry can reflect other geometry. Shutter samples stay inside each shot. `--samples` is per temporal sample. A closed shutter takes a single exposure. A single step on an open shutter is a midpoint diagnostic. Denoising and bloom run in linear light before display conversion. Use an explicit optical material for glass. Alpha-blended materials are rejected.

The output folder contains PNGs, native logs and a receipt. Encoding verifies the source, world, shot range, per-frame PNG hashes and native log hashes before using the local Foundry WebCodecs MP4 writer. The delivery record binds the movie to the trace receipt. This checks integrity in a trusted local workspace. It is not a signature or an artistic review. As a negative test, the mirror fixture hides a red lamp outside the camera frustum, then checks that its reflection disappears. It also checks altered inputs, altered evidence and overwrite refusal.

## Limitations and next gates

The skin model blends a pigmented surface and a homogeneous scattering volume. Hair uses shaped geometry, anisotropy and sheen. Fibers do not have measured cortex transport or physical grooming. The environment uses generated clouds, an analytic sky, camera-depth haze and opaque reflective water. Haze uses frame-center depth and does not scatter light into secondary rays. Full volumetric weather, refracting water with an underwater scene, fine skin maps, a full body and skeletal performance need their own evidence. Check exposure again for midday lighting. Inspect snow edges, tree silhouettes, glints on wet stone, iris tracking and eyelid intersections at full resolution. Preserve the distinction between a usable offline engine and photorealistic output.
