# Foundry Humans • editable portrait production

Continuation of [H1–H11](HUMANS.md). The deliverable is an editable adult portrait, not a copy of the Nobody subject. Use the existing character master in metres, right handed, +Y up and +Z forward. Neutral pose and measurements use head-local coordinates. Save the validated authoring record, reference provenance and seeds. Never serialize callbacks, grant access to files, or allow a reviewer to change a grant. Preserve all old recipes by using an explicit new entry point. Source only until separately packaged.

## Ownership and workflow

1. Pin EddizEge/nobody 6d7ed038166e333833c3849921e12c53178f13fa and retain MIT notices with adapted source. Record each file used and its data origin. Exclude the subject tables, unpublished extraction scripts, branding and third-party likenesses. Review numerical tables separately before redistribution. No runtime download.
2. Reference and anatomy can start together with the biology/detail and hair teams. The director binds their output in a new character adapter. Keep original topology, names, UVs, material slots and playback tracks. Render against a neutral rig before evaluating the styled shot.
3. Generate a new clothed adult from Astra controls, record the original request and usage, freeze a control, compare matching cameras. Exercise expression, tissue release and changing light and inspect hair, ears, lids, lip contact, redundant contours and pore aliasing from both sides. Test deterministic save and restore without calling the model. Keep a rejected edit separate. Review optional refinements on independent evidence.
4. Test in the signed-in Sandbox through the existing SDK bridge. Do not replace installed builds, activate other sessions or use other projects. Distinguish guest SDK, host renders, guest renders and installed UI. Record exact input, output, model receipt, timings and failures. On uncertain dispatch inspect receipts before retry. Use fresh request IDs only for new work.
5. Promote only after multi-view review and motion checks. 75 minimum, 80 professional, 85 exceptional. A photograph claim additionally needs independent photographic acceptance, with no unresolved required defects. A second unseen subject and hardware/browser performance checks are required before broad release. Revert by choosing the unchanged character path. Archive evidence separately from the distributable.

## Six work packages and acceptance tests

### A. Biological material
Port the two-layer spectral response in cizici/renk.ts, with its 31-band illuminant and absorption sources documented. Accept melanin, blood volume and oxygenation, varying perfusion with regional flush and contact pressure. Bake linear reflectance for the existing material path. Compare oxygenated, depleted, compressed and released samples at fixed light. Test gamut limits and malformed inputs. Inspect ear transmission and scattering independently. A colour calculation alone does not establish subsurface transport.

### B. Volumetric tissue
Build a rest volume under the cheek surface. Bind it to rest positions in metres. Fix deep anchors, integrate elastic and volume constraints, map displacements and pressure to the visible skin. Test force at zero, lateral drag, release and recovery, excessive inputs and numerical stability across timesteps. Verify no drift in unaffected regions. Inspect teeth, jaw and eyelid intersections before extending the supported area. Compare against fizik/coz.wgsl without claiming full facial muscle equivalence.

### C. Strands
Bind stable seeded roots to real scalp triangles, derive taper, curvature and variation per follicle. Implement a GPU draw path with camera-aware coverage and depth, retaining the mesh fallback for unsupported scenes. Measure root attachment, tip width, silhouette continuity, camera changes, deterministic regeneration, draw count and buffer cleanup. Exercise zoom and inspect sorting against the face. Reference kil/kil.wgsl. Do not count instanced ribbons as per-pixel multilayer compute.

### D. Anatomical parameters
Map the same adult identity into the existing character controls for jaw, eyes, brow, lips and profile. Preserve dimension semantics, vertex ordering and facial bindings when editing expression and age. Exercise neutral, mature and smiling controls, count topology and check continuity. Reject out-of-domain values and avoid claims of biometric reconstruction. Use an original seed with independently authored proportions.

### E. Reference extraction
Use a consented or synthetic frontal image and explicit scale and landmark correspondences. Extract image measurements with quality flags, derive proportional controls, retain a source digest, expose unresolved or occluded measurements. Test changed pixels, orientation, absent landmarks and distorted or undersampled inputs. Validate against known projected distances and withhold a second angle. Keep measured values separate from invented depth. A landmark-assisted fit is distinct from automatic face detection.

### F. Physical microrelief
Use rest-space millimetres for pore spacing and crease depth, independent of UV stretch. Produce surface gradients or displacement with a resolvable frequency at the current footprint. Combine with A without double colour conversion. Test repeatability, seed variation, seam continuity, near and far contrast, finite normals and preservation after expression changes. Inspect grazing highlights under matching cameras.

## Integration evidence
Record signed runtime, render adapter, master hash, reference provenance, exact tests and timings, visible defects and next owner below. Never infer artistic approval from unit tests. Keep the private Canvas engine outside this change.

### 27 December 2026 · first integrated portrait

Run from source with Node 22 or newer. Use extractFront on upright opaque RGBA and checked pixel landmarks, then portraitRecipe with every portraitRanges control and either all portraitOptions or none. Keep the seeding, garment, groom and gaze in the separate style record. Preserve the full returned record and extracted measurements. Reopen via openPortrait(record, measurements). For a local, self-contained interactive page call portraitPage(record, measurements, buildSync) from tools/portrait-page.mjs with an externally supplied esbuild compiler. No runtime SDK dependency. Drag to turn, wheel to zoom, Home to reset, Shift-drag to exercise the bound cheek. The frontal chart is for the front of the face. This still viewer omits timeline playback. Do not ship the development path as a package feature yet.

Run node --test --test-concurrency=1 test/humans-bio.test.mjs test/humans-tissue.test.mjs test/humans-strands.test.mjs test/humans-portrait.test.mjs test/humans-status.test.mjs test/distribution.test.mjs. 19 passed. First documentation list failure fixed by registering this file. A separate headless Edge input test compared canvas pixels for orbit, wheel and Home and exercised press and release.

The original synthetic shipwright reference was annotated manually. Its assumed 63 mm interpupillary distance normalized four proportions. Raw RGB samples are observations under lighting, not measured reflectance. No depth inference. Astra directed an adult on the existing character base. A human operator supplied the style, mapped landmarks, staged each turn and expanded the controls after the first revision. The skin implementation includes Nobody’s MIT notice. 1,024 samples agreed within 4.45e-16. Tissue is a local CPU patch of 432 tetrahedra with a compression proxy. Hair uses 48,000 GPU ribbons. Detail uses a 2048-wide procedural height chart. No demonstration of whole-head muscle dynamics, multilayer strand compute, full optical transport or automatic reference detection.

Astra via signed-in .455 Sandbox image-only bridge, host assembly and guest Chromium 156.0.8078.4 playback. Live author, two refinements and a separate blind review of host front frames consumed 10,905 + 9,758 + 10,107 + 9,982 reported tokens. Review favored the last take. Neither photographic. The first guest CLI dumped the DOM before the ready signal. Waiting for readiness in Playwright reproduced the same front PNG and exercised three additional frames. 69 draw calls. Mean absolute channel change on release vs neutral 0.0000035 on an 8-bit scale. No SDK call to reopen. The recompiled page matched the tested HTML before adding a Three license comment.

Evidence in the private Foundry-Portrait workspace: third.master.json SHA-256 0582363e54653a172c931b0abf7a0d55ede0f8f55dce47c3e19830cb2b954237, measurements.json, check.json, reviewthirdfirst.json, qualified.log. Next address eyelid support, nostril contours, hairline and fabric repetition. Then repeat on a second identity and qualify the installed consumer before promotion.

## Portrait production gates P0–P9

**Baseline and invariant.** Keep the original shipwright reference, v1 master, SDK brief, seed, 720 × 800 framing, 19° vertical FOV, 0.97 m camera and archived guest PNG immutable. Store trials in separate folders. No private engine imports. Mark each gate implemented, exercised, independently accepted or blocked separately. A pass in a downstream discipline cannot close an upstream failure. The director may continue independent engineering checks when creative promotion is blocked. Human visual review and a second subject are required for release.

**Execution graph.** Start P0 and P1 independently. Once their interfaces are frozen, anatomy and eyes share one head coordinate frame, skin and grooming share scene illumination, wardrobe depends on the neck, composition can test any mesh. Join before P8. P9 runs on every candidate. All patches take the previous artifact as input and emit a candidate with unchanged component IDs. Keep the authoring master separate from baked previews. Every receipt binds input and output hashes, camera, renderer revision, reference permission, observed result, unresolved risks and cost. Reopen locally before any new dispatch. Quarantine missing receipts. Keep changes local until licensed and independently qualified.

### P0 • Render integrity
Trace each authored channel from character world through serialization to material uniforms. Preserve regional roughness response under artist multipliers and feed lights to hair in a common coordinate frame. Keep thin optics and scatter metadata. Explicitly report unsupported channels. Test changing a single map, moving a light and switching relief off under a locked camera. Reject missing data or silent substitution. Check GPU disposal and legacy masters.

### P1 • Dense reference fit
Use consented or synthetic images only. Record the input hash, detector revision, coordinate convention, scale basis and valid coverage. Establish matching dense landmarks on neutral source and reference. Register via stable eye anchors, reject mirrors, outliers and collapsed triangles. Transfer bounded deformation coherently across visible surfaces, preserve connectivity and recompute normals. Track pre/post pixel error on points excluded from the fit. Reject regression or a missing reference. Separate monocular estimates from metric depth. Require independent calibrated side views before claiming depth recovery.

### P2 • Anatomy
Evaluate the edited head in clay, front, oblique and profile. Check silhouette, facial planes, nasal bridge and alae, philtrum, lip seal, jaw-to-neck transition and ear attachment. Fit continuous region falloffs with protected anchors. Reject folded or detached surfaces and restore the prior mesh on failure. Measure clearance in head space. Keep the clay gate open if the sculpt is visibly artificial.

### P3 • Eyes
Use shared globe centres and lids. Track limbus exposure, lid contact, tear rim continuity, corners and paired gaze through open, blink and oblique poses. Inspect a moving catchlight in both eyes and absence of iris clipping. Do not paint highlights into a texture. Keep glare and pupil response separately editable. Require magnified and whole-head evidence.

### P4 • Skin
Preserve spatial reflectance, normal detail and thin-region transmission separately. Calibrate under neutral white and grazing keys, pressure and release. Measure energy and inspect ears, nose, cheeks and neck at equal exposure. Disable double-applied pigmentation. Record which approximations run in WebGL. Require a reference transport comparison before claiming physical accuracy.

### P5 • Groom
Derive regional density, root direction, strand diameter and flyaway cohorts from guide fields. Maintain anchors on deformation, soften hairline and sparse brow transitions. Test seeded recreation, directional highlights on orbit, coverage and temporal aliasing. Compare a groom isolation pass against the full head. Preserve silhouette on level changes.

### P6 • Wardrobe
Fit neckline to the actual neck and shoulder frame. Preserve seam attachment. Add tension-dependent rib variation, folds and fiber response in garment space. Inspect shoulder silhouette and collar clearance through motion and macro views. Fail floating or penetrating cloth, repeated mechanical bands and crawling textures.

### P7 • Photographic composition
Lock baseline framing and separate lighting improvements from geometry. Support neutral clay, unlit, groom, shaded, alternate keys, close-ups and consistent front/side capture. Record lens, distance, lighting, exposure and output dimensions. Use a soft source and preserve believable catchlights. Compare at equal pixel scale. Never rescue bad geometry by reframing or blur.

### P8 • Performance
Preserve animation tracks end to end. Sample neutral, blink, gaze, speech, breathing, press and release. Bind changes to the same rest surface. Verify continuity, closure, local contact, no drift and deterministic replay. Capture a real timeline with frame identifiers, not a slideshow. A cheek drag alone cannot close the motion gate.

### P9 • Independent acceptance
Measure structural invariants first, then blind the reviewer to version and prior verdict. Compare matching cameras and alternate-light views independently. Store mandatory defects by region and keep optional preferences separate. Accept a patch only when its target improves and protected views do not regress. Roll back regressions, change strategy on plateaus, and request missing reference data rather than invent it. Gate 75 minimum, 80 professional, 85 exceptional. Require explicit photographic acceptance in all required views. A preference win is insufficient. Retain reason and next owner for every open gate.

### Replay instructions and checkpoint • 27 December 2026

Run from the Foundry checkout on Node 22+ after the normal TypeScript build (viewer imports dist/animation.js). The production page is a development adapter. It needs a supplied esbuild buildSync at assembly. Its runtime is local. No distribution of detector weights is included.

1. In a secure local browser context supply tools/portrait-landmarks.mjs with a pinned Tasks Vision module, WASM fileset and local Face Landmarker bytes. Run reader.read(file) once each on the old frontal render and licensed target, then close the reader. In this trial Tasks Vision 0.10.22-rc.20250304 used the float16 version 1 model with SHA-256 64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff. No inference request leaves the browser. Record reference permission separately. Retain the original four-control record for v1 replay.
2. Supply {source,target} observations and direction fields listed in productionRanges to productionTake(master, reference, registration, direction). Hash the evidence alongside the author receipt. openTake recomputes the deformation, animation samples and cloth. The fit uses 374 controls and 94 withheld points, plus iris anchors for similarity alignment. Re-detect the final image before judging accuracy. A face detector can be biased on synthetic faces.
3. Call portraitPage(take,reference,buildSync,registration). Open the resulting self-contained HTML in Chromium and wait for the ready title. Drag to orbit, wheel to zoom, Space to run the glance and Home to reset. Shift-drag controls a single cheek. For QA use portrait.pass with beauty, reverse, clay, albedo or groom, then draw at 0, +0.5 and -0.5 radians. Use seek with the 640 and 920 ms timestamps, seek(null) for rest. Verify press, release and rest. Read report and portrait.report. Preserve source and screenshot hashes. Refuse incomplete evidence.
4. Check the SDK scope and receipt with the existing image-only verifier for every comparison. Verify the paired PNG digest and original left and right file digests. Pass verified judgments to inspectTake in modeling/character/portrait-review.mjs. It screens for regressions and missing evidence. It cannot issue a final artistic approval. Retry only with a new candidate and a deliberate change. For rollback choose the archived HTML by its digest, since the shader implementation may change even with the same serialized master.
5. Run node --test --test-concurrency=1 with the humans- tests for dense-fit, orbit, lips, skin, response-view, portrait, bio, tissue, wardrobe, strands, status, optics and dynamics, plus test/distribution.test.mjs. This run passed 52/52. The reader reproduced all three observations on independent reload. Interactive Space playback observed 67 callbacks including reset on the host. This count is not a frame-rate guarantee.

| Gate | Evidence on the shipwright | Remaining qualification |
|---|---|---|
| P0 | Scene world, regional skin response and shared strand lights reached the guest. Explicit tangents corrected fibre highlights. | Legacy offline shader parity, full optical sampling and all authored channel mappings remain open. |
| P1 | Predicted 13.64 to 3.61 px. Re-detected 13.64 to 6.29 px RMS. | Frontal registration only. No calibrated profile or depth. |
| P2 | Smooth nasal and lid controls, mesh orientation checks through keys, clay render. | Sculpt still has shallow orbital transitions, narrow nostrils and weak neck definition. |
| P3 | Lid drape follows common blink curve. Gaze and blink captured. | Eye moisture, contact and complete optical validation open. |
| P4 | Regional roughness, normal detail, pressure, wrapped diffuse and thin-region response. | Skin looks waxy. No volumetric scattering parity. |
| P5 | Seeded roots, shared lighting, isolation capture. | Hairline, stippled brows and fiber shadowing unresolved. |
| P6 | Neck envelope minimum vertex clearance 1.66 mm across sampled garment layers. | No full self-collision or yarn simulation. |
| P7 | Matched lens, distributed key samples, diagnostic and reversed-light passes. | Key transition and highlights still synthetic. |
| P8 | Restored sampled mesh tracks via micrometre deltas. Guest neutral and released PNG hashes exactly matched front. | Full speech/viseme work and continuous guest timeline assessment open. |
| P9 | Signed-in .455 SDK bridge. Two separately receipted blind judgments favored revision, neither photographic. inspectTake blocks signoff. | Human acceptance, second identity and autonomous defect-directed retry integration open. |

Evidence under private Foundry-Portrait/gates. Version 2 master payload 14e2f801d4fc131dc5404a722142d550bfd03f503a64dc3ab93d5700a872af5b. Guest Chromium 156.0.8078.4 artifact c06455c22e40ea3fd1e991c09ca71c562e86e9a8288fc83366f0fa063b4da873. Twelve captures per candidate, two guests runs in the same Sandbox. Astra used 10,778 tokens on one revision and 9,996 plus 10,030 on reviews. Operator-directed integration changes between renders included explicit tangent frames, roughness response and specular adjustments. This does not isolate Astra’s contribution. The app was not replaced. Do not promote. Next isolate orbital contact and neck-to-jaw continuity in clay before another material revision.

### P1 and P2 reopened • continuous head study

Preserve the previous master. The optional offline adapter in modeling/character/clay-bust.mjs consumes only hash-pinned external [MakeHuman data](https://github.com/makehumancommunity/mpfb2/tree/30c159e4632ce72a6c0c6ec9650987cf432608cc/src/mpfb/data). Use base.obj and the six female young/old target.gz files under targets/macrodetails. Supply raw file buffers via the reader and set FOUNDRY_CLAY_ASSETS to the flat asset directory for the integration test. Core data are [CC0](https://static.makehumancommunity.org/about/license.html). No MPFB source is imported. The prototype averages the three shape families equally and uses maturity 0.4 and 63 mm eye spacing as modeling assumptions. It estimates neither age nor ancestry. Subdivide the registered quad cage before fitting. Keep the asset recipe, original geometry and fitted mesh separate.

P1 requires a neutral frontal observation of this exact topology, a fresh observation after fitting, and independent profile and depth evidence before claiming identity. P2 requires clay inspection of both profiles, front, three-quarter and rear views for skull silhouette, orbit and lid contact, lip seal, corners, jaw, ears and neck. Compare with unchanged framing and illumination. Reject changes that improve front alignment while degrading the profile. Keep skin and hair work downstream. The viewer is an inspection tool with a neck clipping plane. It does not qualify an animation rig.

Shipwright host experiment, 720 by 800, 19 degree camera. 374 training points, 90 projected validation hits and four misses. Redetection over all 94 held-out points yielded 7.32 to 3.64 px RMS. A different key light changed the neutral estimate to 14.52 px. Treat these values as detector diagnostics only. The old studio clay uses another light rig. The new profile remains generic and the mouth corners are stiff. Both gates remain open.

Candidates for evaluation include [FLAME 2023 Open](https://flame.is.tue.mpg.de/modellicense.html) with attribution and citation obligations. Other FLAME releases have different terms. Keep [MB-Lab](https://github.com/animate1978/MB-Lab-docs/blob/master/docs/license.rst) mesh data outside the prototype pending license review. [MUG500+](https://pmc.ncbi.nlm.nih.gov/articles/PMC8591340/) could inform a statistical bone prior subject to data rights and validation. It cannot establish this subject's skull from a single portrait.

### Editable clay directions

Use clayDirectionSchema from modeling/character/clay-direction.mjs to describe 21 numeric controls. Use sculptClay(read, master, direction) on a registered, unscripted neutral clay master. The host alone supplies bytes from the 52 pinned CC0 target files under morph/. For each file use the matching filename under the asym, cheek, chin, eyes, forehead, head or mouth subfolder of the same revision's targets directory. Positive and negative values select paired shapes. Zero is neutral. The age slider represents visible shape changes only. A candidate remains pending until remeasured. Keep the original registration separate from candidate verification. No installed tool binding yet.

Nine variants tested locally. Fixed original lighting yielded 3.64 px for baseline, 3.79 for subtle and 4.07 for stronger. With contactShadows enabled the corresponding errors were 3.69, 4.51 and 3.65. Ranking changed under illumination. Preserve the baseline and require a separate lip contact and profile test. Area checks cannot exclude surface intersections.

### Neutral contact inspection and correction

Call inspectContact from modeling/character/clay-contact.mjs on a registered level-one clay head. Check the index digest before walking the loops. Signed vertical clearance on opposed triangles is measured at 119 transverse slices. Negative values flag crossings. Sample each globe rim at vertices and quarter edges against the ideal viewer sphere. Millimetres use the study's assumed spacing. This is a static sampling test, not a continuous collision guarantee.

Branch via closeContact on a copy only for a requested resting mouth. The 39-section solve blends opposing surface offsets along the mesh. Reduce lip motion if needed and reject residual sampled intersections, triangle inversions or regression. Correct the eye rim in depth without moving its projected XY coordinates in head space. Leave expressive mouths, animation and unsupported topology outside this solver.

Use captureClayViews in viewer/clay-bust.mjs with an isolated secure browser canvas and an async frame sink. Record geometry digest, yaw or mouth detail, shadow flag and PNG. Compare front, both three-quarter angles, both profiles, rear and mouth under both shadow settings. Inspect the rear as an unchanged control. Register views independently before judging likeness. Old frontal alignment and geometry clearance are insufficient for photographic acceptance.

Host study. Three matched pairs produced 84 frames which reproduced byte for byte in the separate capture path. Rear controls were identical. Original gap RMS 0.920 to 0.170 mm, largest remaining gap 0.445 mm. Rim RMS 0.858 and 0.854 to 0.013 mm each. Both sculpted versions lost frontal fit under both shadow settings despite improved clearance. Preserve the original. No new profile reference or installed SDK test.

### Resting shape and cheek deformation

Run refineRestShape in modeling/character/clay-rest.mjs on the fitted open study using the two frontal captureClayViews packets with original PNG bytes and matched detector observations. Supply the reference bytes and observation separately. Only shared signed XY residuals from the training partition drive edits. The reliability option downweights discordant measurements. Bind two independent tetrahedral cheek patches, load them tangentially for 0.2 seconds and recheck orientation and lip contact. Any local change in depth is simulated. This is a static candidate, with no measured profile, bone or tissue properties.

Redetect the contact-corrected baseline and each corrected candidate. compareRestShapes checks 94 held-out landmarks including subsets of eight mouth, five eye, six nose and ten outline points. Normalize into each baseline view's pixel scale. Require lower overall error in both views and veto any subset increase. Retain the original if a proposal fails. Repeated comparisons on the same portrait are exploratory. These points are sensitive to shadow settings. They do not establish artistic quality.

Host evidence used seven variants. The full adjustment improved overall RMS from 3.60 to 2.81 and 3.80 to 2.71 pixels. Standard-shadow nose and outline regressed. No advancement. FOUNDRY_REST_STUDY points at the private gates/anatomy fixture with restproof captures. No reference image or model assets are bundled. No installed or agent qualification.

### Optional FLAME 2023 Open experiment

This is a source-only, local linear shape and expression provider. The existing character and MakeHuman paths remain unchanged. It does not supply posed skinning, jaw and eye articulation, texture maps, automatic fitting, animation or an Astra tool. The current clay contact solver is tied to a different topology and must not be applied to this mesh.

Use only a verified personal copy of [FLAME 2023 Open](https://flame.is.tue.mpg.de/) after reviewing the [Open Model License](https://flame.is.tue.mpg.de/modellicense.html). The optional confirmation flag records the operator's choice in the invocation. It cannot authenticate an edition by filename. Keep original material and all generated files outside source control. The Python 3.10+ converter needs NumPy. It reads inert numeric records and never calls pickle.load. The Node host needs the regular Foundry dependencies and dist build. No model weights, application credentials, automatic acquisition or global configuration are included.

From the Foundry root, substitute your local paths and the digest printed by conversion.

    python -I tools/flame-open.py FLAME2023Open.zip local.fhead --confirmed-open
    node tools/flame-head.mjs local.fhead <cache-sha256> first direction.json
    node tools/flame-head.mjs local.fhead <cache-sha256> reopened first/recipe.json

The raw flame2023_Open.pkl is also accepted. Omit direction.json for neutral geometry. A JSON direction such as {"shape":[0.25],"expression":[0.1]} adjusts two independent basis coefficients. Each output must be a new directory. Preserve NOTICE.txt with the exported head and recipe. The recipe stores changes and provenance, never the source model. No redistribution decision has been made. Cite Li et al., [Learning a model of facial shape and expression from 4D scans](https://doi.org/10.1145/3130800.3130813), when reporting results with the actual model.

Qualification is pending. Assumed dimensions are 5023 vertices, 9976 triangles, 300 identity and 100 expression modes. The 24,290,428-byte local cache was measured on synthetic arrays only. Protocols 2, 4 and 5 and separate-process GLB replay were checked. The source digest tracks identity after acquisition and does not prove provenance. Verify the real layout, metre scale, orientation, eye and neck topology and mode semantics against the provider before enabling any portrait workflow. Recheck the original shipwright from multiple angles and keep the retained head until regional evidence improves.

### Google GNM Head v4.0 • optional source provider

Use the public [GNM Head data](https://huggingface.co/google/gnm-v4/tree/main/v4_0) under Apache 2.0. The local adapter in modeling/character/gnm-head.mjs verifies the published SHA-256 before decoding selected NumPy arrays. It implements the bind-pose equations with Foundry geometry and the existing Three.js fflate module. Keep the weights outside the repository. Preserve the Google notices and license with distributed derivatives. The saved study uses a 63 mm assumed globe spacing. Eyes use Foundry screen-side naming.

Call openGNM(bytes).build({identity,expression}) with up to 253 and 383 coefficients respectively. The six meshes have native geometry for skin, two eyes, both dental arches including gums, and tongue. The neutral portrait uses no expression coefficients. This implementation covers static shape and expression edits, not rig motion, texture authoring, camera calibration, the Google GMR predictor or a Syncore UI. Never apply MakeHuman-specific contact loops to GNM.

For frontal fitting, render build() with inspectBust and detect neutral landmarks with the same detector as the reference. Use fit({}, {source,target}) for the direct comparison. Alternatively call estimateIdentity({source,target}) to project training displacements into 170 head modes, render build(direction) and redetect before fit(direction,{source:second,target}). The coefficient prior reduces implausibly large estimates in single-view fits. Keep observations and recipe together. Call reopen(recipe,{source:second,target}) to verify the same registration and weights. A different detector or source invalidates replay. Coefficients remain editable by rebuilding the head and repeating registration.

The private shipwright study uses FOUNDRY_GNM_STUDY pointing to the gnm folder beside anatomy. With the neutral and identity captures and detector JSON present, run node tools/gnm-comparison.mjs <study-dir> and python tools/gnm-views.py <study-dir>. The timing harness runs five fresh Node processes per configuration, interleaved. It uses cached observations and excludes detection, rendering, process startup, validation and export. Record median working-set peak separately from rendering. Headless SwiftShader timings include one synchronous pixel read after each warmed draw across seven views. These are local software observations, not hardware FPS.

Result on the single shipwright reference. The original MakeHuman contact study remains retained. Under standard and contact shadow settings respectively, its 94-landmark held-out RMS was 3.56 and 3.76 px. GNM with identity and dense fitting measured 6.06 and 3.70 px. GNM gave more varied cheek and brow structure but lost the upper lip and pushed the ears outward. Profile depth has no measured target. Verify against additional subjects and a calibrated profile before promoting a provider.

### Optional single-image reconstruction

The local developer tool uses Google's GNM v4.0 reference pipeline at
https://github.com/google/GNM/tree/69a73d4e70c0daacdb2af9e71cc8e52260868781/gnm/prediction
with the official GLR landmark detector, GMR head predictor, PnP initialization
and the unmodified 2,000-step single-image preset. It is separate from the
default character tools and requires no sign-in. Use a trusted, private
directory outside the repository for the optional Python code and models.
Keep the portrait, coefficients, renders and derived files private.

From a built Foundry checkout on Windows with Python 3.12 and uv, run

~~~powershell
$dir = Join-Path $env:LOCALAPPDATA Foundry-GNM
uv venv --python 3.12 "$dir/env"
$worker = "$dir/env/Scripts/python.exe"
uv pip install --python $worker -r tools/gnm-requirements.txt
python tools/gnm_download.py $dir
& $worker tools/gnm_predict.py $dir portrait.png result.json
node tools/gnm-reconstruct.mjs "$dir/gnm_head.npz" portrait.png result.json portrait-fitted
~~~

Use --large on both Python scripts for full GLR. The smaller default shares
the same mesh predictor. The installer checks digests and refuses to replace
unexpected files. Evaluation uses local files. The worker uses file-backed
LiteRT models in successive child processes. For faster CPU inference with
more RAM, set $env:FOUNDRY_GNM_ACCEL="1" for the worker process.
Use a fresh output stem per run. Append initial to the Node command to
inspect the GMR seed instead of the fitted result. The importer checks the
source and pinned model digest, maps identity and expression to Foundry's
six meshes, and verifies scene and GLB replay. The receipt retains camera
pose and eye rotations separately. The clay comparison uses bind pose and
the same assumed 63 mm spacing as the other heads. A single image cannot
verify absolute size, profile depth, occluded anatomy or the back of the head.

Shipwright benchmark, 2026-12-27. All six primary outputs were rendered
with both shadow modes across seven views. Standard/contact RMS in the
common 94-point frontal evaluation was 3.56/3.76 px for retained MakeHuman,
6.06/3.70 for Foundry GNM, 7.00/7.27 for large GLR + initial GMR,
9.50/8.77 for large fitted, 6.92/6.84 for small initial and 10.73/10.63
for small fitted. An additional Foundry dense alignment reduced the full
pipeline to 8.68/6.23 and small to 9.26/9.52. Single-view detector error
depends on shadows, pose and framing. This does not measure 3D ground truth.
The full fit exaggerated ear width, flattened the lips and produced a visible
neck crease. MakeHuman stays the default study baseline.

Single sequential accelerated CPU trials including startup measured 93.01 s
full and 71.77 s small, both 5.72 GiB sampled aggregate working set including
children. Shared pages can be counted twice. Use tools/gnm-profile.py in place
of tools/gnm_predict.py to repeat that measurement. Node conversion took
another 1.06 s and 329 MiB before replay and export. The file-backed no-delegate
full worker spent 264 s internally including 172 s in GLR, with individual
GLR/GMR peak working sets of 1.66/1.81 GiB. These runs are local observations,
not representative latency guarantees.

### Registered clay composition

Use modeling/character/clay-composition.mjs with a registered level-one
MakeHuman contact head and upright static donors in metres. composeAnatomy
accepts the base, a named donor dictionary and layers with region (orbit,
cheek or bridge), donor and strength in (0,1]. Each region can occur once.
The base and donors must already share the frontal Y-up convention.
The method samples front surface depth relative to eye spacing, relaxes
only the transferred offsets and limits additional slope across triangle
edges. It checks orientation and the original lid and lip contact samples.
It does not infer occluded anatomy or rule out every self-intersection.
Use reopenAnatomy with the identical inputs and saved composition to verify
the recipe. Retain the source heads separately.

For the private shipwright fixture run node tools/gnm-hybrid.mjs with
the study directory containing fitClosed.json, gnmFinal.json and largeFit.json.
This writes hybrid.json, hybrid.recipe.json and a static clay hybrid.glb.
Render with python tools/gnm-views.py STUDY_DIRECTORY hybrid.
The operator-selected orbital and cheek transfers moved 1,356 vertices,
maximum 1.05 mm. Frontal 94-point standard/contact RMS was 4.48/4.31 px
after limiting the first blend (4.79/4.92). MakeHuman remained stronger
at 3.56/3.76. These are re-detected image measurements, including shadow
sensitivity. No measured side views or claims of anatomical ground truth.


## External tool research

[20 upstream projects and their qualification requirements](research/creative-tools/README.md) cover reconstruction, material and lighting references, motion and supervised production workflows.
## Optional registered portrait passes • 28 December 2026

The registered viewer accepts independent options. Existing takes leave these off. Recreate the stage when changing the rendering profile and dispose of the old stage. Keep this rendering configuration alongside the recipe if replay is required. The prototype does not persist these switches in the character format.

```js
const view = portraitStage(canvas, character, uv, texture, {
  lids,
  volumeHair: true,
  layeredEyes: true,
  skinDiffusion: false
})
```

- **volumeHair** adds short perimeter hairs and small follicular groups on the registered scalp, angle-dependent reflection and transmission, and a strand-length density grid for directional attenuation. The volume is per batch. Density and optical constants are approximations. The underlying groom still uses line segments.
- **layeredEyes** traces rays through anterior and posterior optical interfaces to a recessed iris. Eyelid coverage and a reflective lower tear film respond to pose and lighting. These are analytic surfaces within the globe shader. A silhouette test still needs to qualify the outer corneal shape.
- **skinDiffusion** transports diffuse energy through a depth-aware view-space filter, keeping specular shading separate. Missing off-screen geometry cannot contribute. The color source is a single synthetic frontal reference with residual lighting. Do not describe the roughness or scattering fields as subject measurements.

### Qualification result

Frozen clothed shipwright, 1,100 px square, matching camera, 35° oblique, 85° profile, front and reversed front key. Thirteen configurations were assessed in both orders per view using the same Astra model in the signed-in Windows Sandbox. The 104 rows represent 100 unique image pairs. Four observations were reused for pixel-identical oblique and profile pairs in the second and third eye variants. Require both orders to favor the same edit for a stable win. The separate photographic judgment was negative on every edited presentation. All counts are within this one subject and reviewer model.

| Integrated options | Stable wins / 4 | Stable losses / 4 |
| --- | ---: | ---: |
| Hair only | 4 | 0 |
| Eyes only | 2 | 0 |
| Skin only | 0 | 0 |
| Hair and eyes | 3 | 0 |
| All three | 2 | 0 |

The default and four integrated variants reproduced the study renders exactly, including reset. The final isolated eye test used the integrated viewer directly. The first integration exposed a legacy hair sweep drift. The corrected disabled path matched all baseline pixels. This qualifies the local standalone viewer only. No installed app rollout or photographic acceptance.

Next isolate reconstruction from shading. Use registered, held-out reference views and a neutral cross-light reference for surface color. Inspect the inner ear silhouette, transition from temple to hairline, eyelid occlusion, and specular response of the cheek. Verify blink, profile and alternate light before promotion. Keep the frozen head as the regression control.

## Shipwright isolation 03 — reconstruction, skin and lighting

The shared viewer entry is physicalPortrait in viewer/physical-portrait.mjs. Pass a decoded RGBE probe with width, height, bytes and keyAzimuth. Supply groomBind from the original registration for small displacements. Keep the old portraitStage as a regression control. Tests use a fixed 1100 px camera and reverse the key in a fourth view. The optional optical layer adapts population forearm data from [Jonasson et al., Table 2](https://doi.org/10.1117/1.JBO.28.11.115001). Keep the attribution and adaptation notice. Studio Small 09 by Sergej Majboroda is [available under CC0](https://polyhaven.com/a/studio_small_09).

Use modeling/character/multiview.mjs with calibrated same-subject captures. Pin the observation registry, exclude a camera during fitting and verify the delivered mesh against that camera. The fictional subject has only one synthetic frontal image. The calibrated path abstained. For this study only, two generated views provided shape hypotheses. No generated side pixels were projected onto the face. The prior frontal texture still contains lighting. Neither the landmark residuals nor the optical coefficients establish subject-specific anatomy or reflectance.

In the private study folder Foundry-Portrait/isolation-03, use Results.html for the reversed comparisons, evidence.json for receipts and decisions.csv for individual judgments. Preserve the captured HTML and hashes. Exclude fitOnly because its hair sampling changed with the mesh. Use fixedShape instead. Compare isolated variants against previous, and combined studies against base. Do not add the deltas across these controls. The optional integrated viewer reproduced the balanced study, and the disabled path reproduced the frozen control including reset. The 45 focused checks establish functional behavior only. No Syncore release change.

Eight studies yielded 64 retained blind judgments from Astra in Windows Sandbox. None passed the photographic question. Soft fibers improved the mean camera-origin estimate by 2.625 points over the frozen render. It won front and 35 degrees in both orders. Profile and reversed lighting changed preference with order. Keep this as an experimental editable branch only. The next missing inputs are a geometry-constrained full-head albedo free of baked highlights, separate facial roughness and normals, and independent same-head observations to test them under changed illumination.

## Shipwright 04 — intrinsic materials and portable traits

The registered portrait viewer has two opt-in features. Pass an intrinsic object to physicalPortrait to estimate incident illumination. Set auricleDetail to true for conforming local subdivision. Both options default off. Use the existing registered head in metres with its normal array, matching UVs, frontal sRGB texture and fixed groom registration. Preserve the reference and the previous best as controls.

The fit uses a robust regression of log luminance against surface normals over selected skin regions. It estimates a broad illumination gradient and a bounded highlight correction. The shader derives roughness and detail gradients from local contrast. Outside the reliable frontal footprint it synthesizes texture using multiple rotated source patches with a shared chromatic prior. This estimates intrinsic channels at render time. It does not produce measured diffuse, specular or displacement maps. Strong shadows, clipped highlights, makeup, texture projection, facial motion and unseen regions remain ambiguous.

### Character controls

```js
import {characterAtAge} from "./modeling/character/identity.mjs";
const profile = {
  version: 1,
  identity: {variant: "cedar", seed: 73219},
  skin: {birthmark: 0.12, freckles: 0.085},
  keys: [
    {years: 25, age: 0.6, noseWidth: 1.08, weathering: 0.1},
    {years: 65, age: 1.6, noseWidth: 1.18, weathering: 0.7}
  ]
};
const {character, intrinsic} = characterAtAge(profile, 45);
```

Save the profile as JSON. These are example art-direction keys, without biological or predictive meaning. The procedural buildCharacter path accepts character. Its existing age control affects facial folds and ear geometry. The separate registered head accepts intrinsic through physicalPortrait and later view.setPortraitTraits(intrinsic). Character geometry keys do not remesh a registered scan. The same seed produces repeatable offsets for added freckles and a mark. Existing pigmentation in the source stays present. Values for weathering, freckles, birthmark, oil and strength are in [0,1]. The seed is an unsigned 32-bit integer. A different seed changes the additional pattern. No ancestry, health or genetic data is inferred.

### Acceptance

In Foundry-Portrait/isolation-03 open Character.html for interactive controls. Bookmark the saved local address to restore material parameters. Intrinsic.html compares the editable variants to soft with swapped order. The first experiment isolates skin. Subsequent experiments also change hair and eye highlights, and later add ear subdivision. Inspect front, 35 degrees and 85 degrees under both keys. Require independent photographic agreement in both orders for each view. Keep the previous best on any loss. Reopen the same head, compare reset pixels, and inspect lateral hair, eyes, ear transitions and the neck. The study is a standalone viewer qualification. No installed Syncore change.

### Isolation 04 results

The signed-in Sandbox returned 56 distinct GPT-6.3 Astra receipts for five experiments (626,902 total logical tokens). Zero candidate photographic passes. The first isolated estimate tied the earlier Soft fibers in both orders across four views. Extra contrast won both front and reverse-lit 35 degree comparisons, but lost both profiles under either light. The final combined trial lost both profiles. Do not promote it. The interactive settings are experimental. The original image has no separately observed specular field or hidden facial surface. The angular and groom experiments also require independent isolation.

The shared viewer build matched all six final experiment frames and reset in Sandbox. All 34 focused tests passed with the GNM fixtures present. All 56 comparison page checks passed across two widths. Local browser changes to the mark seed and strengths restored the same PNG after reload and reset. This establishes reproducibility, not photorealism.

### Registered workshop studies 05 and 06

See the [workshop protocol](../tools/portrait-studio/README.md). In two signed-in Sandbox SDK sessions the director requested discovery before seeing parameter names. The first used the original 15-control scope and changed its recipe in response to independent critique. The second used a fresh 17-control scope including eye highlight and hair variation. Neither scope gave the director file access. A host bridge executed Workshop revisions and captured WebGL in the guest. This did not test installation or agent handoff.

The final candidate shifted 7,032 vertices by at most 0.3753 mm. The three views under two lights reopened identically. Eleven of twelve blinded comparisons tied and one favored the original. The original stayed selected by the comparison policy. No photographic pass or cross-subject qualification was obtained. Calibrated multi-view fitting remains fixture-tested for this workflow because the fictional subject has no independent calibrated photography.
## Registered portrait exchange and material isolation

Four fresh proposals used one immutable fictional adult master and lighting probe. The signed consumer handled direction, inspection and blinded comparisons. A local host drove the consumer UI, applied the scoped recipe and rendered six full-resolution WebGL frames in a guest browser. This is not an embedded renderer. The signed consumer replayed an author decision after restart. Fresh Workshop replay preserved the edit identity and a cold viewer reproduced the latest six captures.

The scoped catalog now offers 28 controls. The first skin and contour proposal lost two views in both orders. The next three proposals had no decisive wins or losses. The third revealed a ripple at the ear boundary. A separate correction limited the folds to the inside of the registered ear. At the two front lighting conditions, shifts larger than one pixel dropped from 73 and 75 to one each across 230 sampled edge positions. That intermediate correction was inspected but did not inherit the previous comparison receipts.

After an abstention the director gained and used independent iris structure, upper lid folding and fibre roughness. Its new proposal tied in all twelve comparisons. Across the four proposals, 40 of 48 judgments tied and neither side received a photographic rating. The final inspection abstained and the original remained selected. The registered fixture has no measured multi-light reflectance or independently captured calibrated side views. Discovery, editability and replay have evidence. Photographic improvement, second-subject replication and separate-agent handoff remain outstanding.
