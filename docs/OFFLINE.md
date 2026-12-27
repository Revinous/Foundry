# Offline rendering qualification

For the six-view refinement host, progressive passes and optical settings, see the [renderer runbook](RENDERING.md).

Phase G is an opt-in local experiment for a trusted, already validated GLB. The interactive library, npm package and desktop client have no dependency on it. No renderer, native SDK or client model ships with Foundry. Distribution is blocked pending the [licensing checks](LICENSING.md).

## Reproduce on Windows x64

Use Node 22 or newer, CPython 3.12 and an empty environment outside the repository. These setup commands fetch development dependencies. Rendering thereafter uses local files. Shell examples use PowerShell. Choose fresh output directories.

```powershell
npm ci --ignore-scripts
npm test
py -3.12 -m venv ../foundry-cpu
$python = (Resolve-Path ../foundry-cpu/Scripts/python.exe).Path
& $python -m pip install --only-binary=:all: --require-hashes -r tools/offline/requirements-win.txt
& $python -I -B tools/offline/verify.py
node --input-type=module -e "import {balance} from './examples/balance.mjs'; import {exportGLB} from './dist/index.js'; import {writeFileSync} from 'node:fs'; writeFileSync('../mobile.glb',exportGLB(balance()).bytes,{flag:'wx'})"
& $python -I -B tools/offline/render.py --diagnostic ../mobile.glb ../mobile-frame --clip-index 0 --ms 1500
```

For a direct comparison, start `npm run demo` and use an environment with Playwright, Chromium, NumPy and Pillow. Run `python tools/offline/compare.py ../mobile.glb ../mobile-frame` in a second terminal. Only the loopback demo is allowed. The test evaluates the GLB independently through Foundry’s WebGL viewport. It checks the revision, input and output hashes, actual pixel dimensions and foreground overlap. A silhouette intersection over union below 0.98 fails this diagnostic. This tolerance is for matched-camera registration at test resolution. It does not establish artistic quality, color equality or physical accuracy.

## Data path and guarantees

1. Copy the source into a temporary directory. Validate the supported GLB subset, snapshot it, check the optional expected canonical digest (`--revision`) and sample one pose. Without a clip, render the rest pose. Use zero-based `--clip-index` and `--ms` to sample a clip. Frame the initial pose once so different times use the same orthographic camera. The renderer receives numeric data, generated filenames and anonymous part indices. It never receives client paths, model names, task bindings or instructions.
2. Bake world-space positions in metres with Y up. Transform normals by inverse transpose, reverse winding on reflection and carry UVs and base-color maps. The worker writes binary USD with a camera, mesh bindings and UsdPreviewSurface materials. It opens that generated stage again to make binary PLY meshes, linear texture maps and a standalone scene. The USD is a single pose. Keep the editable source for identity, hierarchy, animation and authoring history.
3. Run the pinned Mitsuba executable directly in scalar RGB mode with four CPU threads. The fixed studio adds two area lights, ambient light and a receiver. Specify `--light` in radians for key azimuth and `--yaw`, `--pitch`, `--zoom`, `--width`, `--height` and `--exposure` for framing and display. A diagnostic `--emitter NODE R G B` attaches linear RGB radiance to one mesh in this frame. By default, material emission multiplied by emission strength supplies the area radiance. The diagnostic option overrides this for one instance, including when set to zero. Coating and transmission map to the Mitsuba principled model via numeric stage inputs. Its clearcoat gloss uses one minus the authored coat roughness. These are approximations across renderers. The optical transmission channel is distinct from viewport alpha blending. The diagnostic does not model alpha cutouts. The Studio host can additionally enable homogeneous subsurface transport for selected closed dielectrics.
4. Read 32-bit linear PFM, apply the Three.js ACES fit and encode sRGB. The independently rendered white-emitter pass measures the silhouette. The viewport uses an environment texture and rasterized shadows, while this studio integrates light paths against a matte floor. Compare the signed-off materials and image deltas separately. Denoising is off. Studio v2 keeps both panels beyond the orthographic sensor by scaling their distances and dimensions together. This preserves their angular extent at the subject center without clipping the foreground floor. Recheck lighting before comparing images across studio versions.
5. Inspect `beauty.png`, `mask.png`, both PFM files, generated stage, logs and `receipt.json`. The receipt binds the source, canonical revision, adapter and library hashes, pose, camera, runtime, sampling, timings and artifact hashes. Comparison adds `viewport.png` and `comparison.json`. Timings are local observations. Sampling noise and generated metadata may vary. Keep these directories private if the input is private.

Each job uses a fresh directory, a constrained child environment and a total deadline (`--timeout` in seconds). A missing device, alternate executable, process failure, renderer warning, invalid output or timeout fails the diagnostic. The completed folder is published by rename. No failure commits a scene edit. The command never falls back to a GPU or changes the host renderer. This process boundary is not a security sandbox. Use trusted fixtures only. Do not accept untrusted USD, XML, Python or plugins.

## Qualification scope

The CPU check exercises asymmetric texture quadrants, tilted normals, metal response, a red emitter and a receiver with and without a blocker. It forces process expiry and failure before publication. The portable Node tests cover cancellation by rejection, stale revisions, unknown targets and continued edits. The original procedural balance and color cards can be regenerated from source. Private comparison inputs stay outside the repository. See [observations](STATUS.md) for measurements and limits.

## Isolating an assembly

The Studio renderer records one unsigned 16-bit index image per view. Zero means background. Index 1 identifies the first mesh-bearing node of the reimported GLB. The manifest and frame receipts bind the ordered component IDs, hashes, camera and time. This is a single primary visibility sample per pixel. It cannot attribute transparent layers, reflections, shadow contributions or fractional edge coverage.

Use the pinned offline interpreter and local verified capture directories. A selection file contains the authorized part IDs as a JSON array. The caller checks the returned basis, sheet and selected group against the pending edit. Pass the optional second capture to compare the same parts.

```text
python -I -B tools/impact.py BEFORE selection.json detail.json
python -I -B tools/impact.py BEFORE selection.json impact.json AFTER
```

The first command emits a supplemental PNG when visible. It pairs a context crop with masked pixels from the same view. Row indices start at zero. Check the detail digest before sending it to the artist. The second reports both the exact pixel difference count and the count changing by at least eight sRGB codes in any channel in the union of the masks. Whole-frame counts include indirect lighting changes. The eight-level band is a diagnostic convention. Sampling noise can still register. Discard comparisons marked unmatched when framing shifts. Only the independent whole-scene assessment decides artistic merit.

Legacy captures can supply the original beauty as the last argument after AFTER (use an empty AFTER for isolation). This requires matching source, traced geometry, light setup, camera, timing, sampling and renderer receipts. Keep original capture trees read-only.

### UHD stills and isolated CUDA work

The film planner, depth and transmission passes and linear replay accept
even 16:9 frames through 3840 × 2160. The browser video encoder and
interactive preview keep their own limits. Use the film CLI with
`--width 3840 --steps 1 --count 1` for a native UHD still.

GPU jobs keep the full sensor and integrate disjoint film crops before
denoising or grading. Each shutter sample records pixel boxes, seeds,
trace and raw hashes. Crops use different sampler streams so a tiled
run need not be bit-identical to a single launch. On an illegal address
the worker discards the failed buffer, splits the affected job and starts
fresh native processes within the same frame deadline. It aborts after
four such retries or if both dimensions are below 64. Other native
failures propagate. This mitigates a reproduced failure, without
establishing the underlying driver or kernel fault.
Run `test/refractive_film.py` with the offline interpreter for the BSDF
probe and deterministic narrow-crop fault injection.
