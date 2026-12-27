# Foundry rendering engine implementation runbook

## Outcome and boundaries

Deliver a reproducible local path-traced view of a Foundry scene to a creative agent, and review its proposed edits under the same conditions. A host can continue using the Three.js viewport during offline work. Preserve the editable recipe, material and component IDs, rig, static pose, and current best revision. Keep GLB portable. Keep the optional pinned Mitsuba 3.9.1 scalar CPU and OpenUSD toolchain outside the package. Follow [offline setup](OFFLINE.md) and [distribution constraints](LICENSING.md). This runbook covers a renderer for the source checkout, with a host adapter. Browser GPU path tracing, distribution of native binaries and desktop activation are separate release decisions.

## Evidence contract

1. Freeze the recipe, GLB, brief, camera plan, quality settings, adapter and engine version. Identify the asset by the SHA-256 of the actual GLB. Include renderer identity in the refinement cache key so raster and traced captures cannot collide.
2. Work only on trusted, locally compiled inputs. No scripts, external paths or provider secrets inside recipes. Resolve host resources before invoking the worker. Retain the existing numeric USD boundary, CPU verification, fixed child executable, fail-closed diagnostics and deadline. Make the renderer optional. Never silently substitute another backend.
3. Use the same orthographic framing, three design viewpoints and three additional views or sampled motion poses for all contenders. Freeze bounds at rest. Record lights, sample counts, elapsed times, pixel and image hashes, GLB and time per frame. Validate six complete renders before publishing a sheet. Preliminary passes, empty geometry, failed workers or stale receipts never qualify.
4. Pass a copy of the final sheet to each isolated reviewer. Use the exact retained sheet together with the brief, feedback, component identities and authorized edit scope for the artist. Record the actual attachment digest at the SDK boundary. Do not infer delivery from a model response. A new candidate needs its own capture and review.
5. Keep the existing single-writer reservation and receipt rules. Replay only a matching completed record. A missing model outcome needs reconciliation. Discard incomplete render files. A failed experiment leaves the originals usable.

## Implementation sequence

| Phase | Work and invariant | Exit evidence |
|---|---|---|
| R1 · Progressive imaging | Keep a linear radiance accumulator. Render a low-sample preview then independent additional samples. Weight by sample count and preserve raw output. Apply edge-aware denoising before display conversion. | Distinct batch seeds, monotonic totals, lower noise on a flat patch, stable hard edges, visible preview during work. |
| R2 · Light and lens | Add high-dynamic-range environment lighting, intensity and rotation. Offer exposure, perspective lens, focus, aperture and subtle highlight bloom for presentation. Preserve the default calibrated orthographic studio and ungraded raw frames. | Real environment and thin-lens samples, camera settings in receipts, no camera obstruction, no lens effects in scored evidence. |
| R3 · Surfaces | Give authors deterministic material patterns and controlled subsurface transport. Bake portable color textures. Bind offline optical controls to existing surfaces. Validate domains, preserve authored maps and reject unsupported combinations. | Generated textures survive GLB reimport. Verify scattering with a closed object in a separate trace and test a bad assignment. |
| R4 · Agent bridge | Expose a source-only renderer to the modeling adapter. Subscribe to progress, verify provenance, deliver the same sheet to critique and revision, and retain the stronger candidate only. | Instrumented callbacks, tamper and cancellation tests, replay without another provider submission. |
| R5 · Independent trials | Start from the exact saved corrected fox and sculpture. Re-render, score, give Astra high fidelity evidence, then compile and score a scoped edit. Keep all attempts. | Two independent scores and individual floors per draft. Record resource use, export verification, movement, static behavior and any unresolved issues. |
| R6 · Handoff | Run core tests, CPU calibration and renderer tests. Reopen the models. Package the evidence separately from executable code. | Reproducible instructions, measured results, explicit limitations and rollback. |

## Benchmark rules

Use the original prompts verbatim. Keep the ten-discipline independent artistic rubric and identical lighting for base and revision. Use two fresh, blinded sessions of the same model family per candidate. Require both reviews to reach 85 and every discipline to meet its minimum for a repeatable artistic pass. Show the mean and the two raw scores. Count any split outcome explicitly. Aesthetic ratings alone cannot certify the eight product checks. In particular inspect the fox's count of feet and continuous silhouette, the sculpture's joint, signed motion and base clearance. Verify model behavior independently of artistic ratings.

This trial exercises an evidence-led edit on both designs, even where the starting art is already strong. Allow another revision only for an actionable remaining gap. Stop on repeated drafts, unexplained failures or lack of a defensible improvement. Preserve regressions in the trail. Keep the original raster benchmark separate. Measure compilation and tracing separately, including the cost of discarded edits and review. Do not select camera angles, grading or exposures by score.

## Failure and rollback

If a render or conversion fails, record the phase and keep the old capture. If an edit falls outside the grant, the candidate is ineligible. If a checkpoint is interrupted after a model submission, inspect the host's immutable outcome before resuming. Never regenerate an already reviewed asset to recreate its evidence. To roll back, remove the host's optional renderer binding and reopen the saved GLB or recipe. Existing raster-only calls keep their capture path. No remote publication is required.

## Running the Studio renderer

From the checkout run `npm run build` and `npm test`. With the pinned Python executable from [offline setup](OFFLINE.md), run the following checks in PowerShell.

```powershell
& $python -I -B tools/offline/verify.py
& $python -I -B test/optics.py
node test/studio-capture.mjs $python
```

Create the host once. The provider owns the callback implementation, authorization, budget, storage directory and attachments. Feed the PNG bytes directly into the reviewer and artist image channels. Never send machine paths or substitute a new capture of the same asset.

```js
import { createStudioRenderer } from "./tools/offline/studio.mjs";
import { refineStudio } from "./modeling/index.mjs";

const render = await createStudioRenderer({
  python: process.env.FOUNDRY_PYTHON,
  root: "./private-traces",
  samples: 96, size: 480,
  profile: { previewSamples: 8, denoise: true },
  onProgress: ({ index, samples, preview }) => displayDraft(index, samples, preview)
});
const study = await refineStudio({
  ...authorizedStudy, minimum: 85, render,
  review: async ({ images, binding, evidence, ...context }) =>
    independentReview({ ...context, binding, evidence, png: images }),
  propose: async ({ images, evidence, ...context }) =>
    scopedArtistEdit({ ...context, evidence, png: images })
});
```

The functions `displayDraft`, `independentReview` and `scopedArtistEdit` represent host callbacks. The host supplies an existing private checkpoint directory and a unique operation in `authorizedStudy`. The review returns its binding, provider receipt, findings, score and individually evidenced checks. The artist returns a patch and a separate receipt. Keep the renderer function intact so its identity reaches the run key. For direct capture call `await render({ bytes: glb, signal })`. Treat progress as ephemeral. Two jobs can finish out of order. Each pose has a 180-second default deadline. Cancellation allows in-flight native work to drain, suppresses delivery and discards the unpublished directory. Keep the host path short on Windows.

### Controls and expected tradeoffs

- The default profile spends 8 samples on the preview and 88 on the independent continuation. Both contribute to the final mean. A custom profile replaces these defaults. With no preview the renderer takes one pass. The optional bilateral filter uses linear samples with a log-color guide and can soften fine grain. Inspect the preserved raw frame when judging small detail.
- Top-level `light` is key azimuth in radians. `exposure` is the linear display multiplier. `zoom` controls orthographic framing. The still plan uses six angles. The animated plan uses the first clip at 0, 25% and 75% from a fixed camera plus three establishing views. Inspect other clips and the continuous path separately.
- Optional host `hdr` accepts a trusted 2:1 RGB little-endian PFM up to 4096 × 2048. This replaces the constant fill while keeping the two studio lights. Inside `profile`, use `rotation` in degrees and `environmentPower` as the radiance multiplier. Use `lens` in mm for perspective, `aperture` in fractions of object radius and `focus` as a multiple of eye-to-center distance. Positive aperture enables thin-lens depth of field. `bloom` scales highlight diffusion from 0 to 1. Avoid changing these between candidates.
- Studio materials can supply a fifth field such as `{"pattern":["grain","#784534",7,0.3,18]}`. Brush, vein and grain are seeded periodic color textures baked below flecks. They preserve the GLB color map. The shader does not displace the geometry.
- Use `profile.scatter` with a dictionary of material IDs to mean free paths in millimeters, for example `{wax:8}`. This is a host optical override. It switches to volume path tracing and a homogeneous interior with a rough dielectric boundary. Base linear RGB supplies approximate single-scattering albedo. Only use closed outward-facing solids. Topology checks reject open edges, inconsistent winding and degenerate faces. They cannot certify that every intersection or normal is correct. The override rejects metals, coatings, textures, alpha, emission and transmission. The recipe and portable GLB remain unchanged.

### Verification record

The December 19 trial exercised the actual host loop with a signed-in Astra adapter. The two saved GLBs matched the earlier corrected exports byte for byte. Five drafts produced 30 scored frames. Two separate review sessions per draft and three scoped artist submissions used the retained sheet digests. The fox scored 91 and 89. Its revision tied on average and was discarded. The sculpture scored 83 and 85 initially, 83 and 83 on a counterweight edit, then 85 and 85 on a second approach from the retained original. The second approach included explicit host direction to revisit the pedestal and pivot. Both retained models met all ten discipline floors. No additional product checks were inferred. The sculpture cleared its fixed base by at least 7.93 mm across 33 sampled poses. This is a sampled clearance check.

The studio preset used the original rig without HDR, scattering or presentation effects. The separate optics test checked these with synthetic data. A clean trace on the final code reproduced all twelve reviewed camera, geometry and render-job inputs for the retained models. Resampling can change pixel values. Mean absolute differences were 1.06 and 0.032 levels out of 255 for fox and sculpture respectively. Replay from the receipts returned byte-identical images without another model request. Use the archived PNG hash for review binding.
