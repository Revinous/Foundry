# Registered portrait workshop

A trusted consumer supplies the approved adult head bundle, lighting probe, scoped controls and a writable Workshop directory. Keep private assets and provider receipts outside the source tree. The model selects actions and parameters. The host owns permission, execution, capture and promotion.

1. Create a portraitSession from session.mjs with the authoring scope, brief, registeredPortrait builder and registered master and probe digests. Supply master and probe bytes and the stable subject ID separately. For calibrated observations use preloadRegisteredViews before opening and again after restart. A synthesized orbit cannot substitute for independent observations.
2. Render the baseline with revision zero. Show the brief and frames to the director before offering any controls. On a discovery request give it only the discovered catalog. Record the actual request, catalog, model and decision. Do not count a directed list of controls as discovery.
3. Pass the catalog identity, current revision and explained edit to apply. Resubmitting the same operation returns its revision. An altered grant requires discovery again. Keep the best revision separate from the latest candidate.
4. Render the exact saved revision and inspect its proof. Use a fixed camera set and opposite lights. Bind images and inspection to the saved revision. For attribution render a disposable copy with one setting restored to the baseline. Pixel change establishes effect only.
5. Send the captures back for inspection. Run independent, blinded comparisons in both orders against the retained reference. Verify original receipt bytes, models and frame digests before calling comparePortrait. Feed concrete observations to the next decision. A tie cannot promote. Photographic acceptance is independent of relative improvement.
6. Reopen the same scope, inspect and render again. Check the revision, inputs, frames and usage ledger after restart and handoff. Never infer a successful agent handoff from a second host process alone.
7. Call capabilityReport with the original receipt IDs and a trusted resolver. It uses the same seven-stage gate as release qualification. A control is unqualified without confirmed improvement, persistence and replication on an independent subject. A host must bind the exact implementation under review. Viewer bundle equality by itself does not qualify a release.

## Identity

The seeded rest mesh, age controls and skin characteristics are artistic parameters. They do not predict genetics or medical conditions. Keep the seed fixed when comparing ages. Registered meshes must follow the coordinate and unit assumptions in modeling/character/registered-identity.mjs. Generated marks are variations, not measured skin. Preserve the source mesh and reapply the saved recipe instead of accumulating deformations.
## Signed decision exchange

Use portraitPacket in exchange.mjs to package an approved PNG study, the exact master digest and a serialized direction. Keep the study manifest and original digest in the consumer. Start discovery and blind comparisons without a catalog. For authoring include the exact session catalog and revision. For a later inspection include that revision's complete applied parameters.

The consumer submits one decision at a time. Resolve its receipt from the trusted application store. Use inspectDecision for inspection and comparison. Use applyStudioDecision for an edit, passing the expected identity, revision, subject, sheet digest and context digest from the original manifest. A submitted text response alone is insufficient. Verify frame hashes against the source views before passing paired votes to comparePortrait. Keep the candidate separate until both presentation orders have been checked. Replay of an identical edit returns its prior Workshop revision.

Fine features are opt-in. cheekVolume and jawBreadth edit the registered rest mesh. dermalResponse couples weathering and skin oil to regional shading. sheenVariation changes roughness independently. earRelief sharpens existing curvature, cartilageDetail adds folds after subdivision, lidContact adjusts upper-lid shadow and strandDispersion changes the groom. These are artistic controls in registered coordinates. They do not recover measured anatomy, follicle data or optical parameters from a photograph.

irisStructure adjusts the optical shader in the refracted iris plane. lidFold adjusts the upper-lid surface relative to the registered rim with a clearance check, fading out at closure. fibreRoughness varies highlight width along the existing hair. The controls require the physical portrait renderer with layered eyes and volumetric hair. Their zero settings preserve earlier output. Changing the renderer requires a new capture and new comparisons even when the saved recipe is unchanged.

## Editable portrait assets

From this folder run `node pack.mjs master.json studio.rgbe registration.json model.fportrait`. The registered head and packed RGBE lighting must match the SHA-256 values in registration.json (master and probe). Supply the permitted controls array and optional defaults. Packing refuses existing destinations. Keep raw photographs, calibrated-view receipts, rights records and private identifiers outside this file. A digest checks consistency, never consent. Version 1 accepts already registered geometry only. It does not package independent camera evidence or convert diffuse maps into measured reflectance.

To reproduce the embedded engine use `node bundle.mjs /path/to/consumer-web /path/to/portrait-engine.js --check`. Use --write only to intentionally rebuild with the local consumer esbuild and Foundry Three.js install. The license travels in the output. Repeat the installed comparison after changing this engine.

In Syncore choose Canvas > Design > Portrait studio > Import 3D portrait. Orbit, relight and blink locally. Review disclosure before requesting an edit or comparison. Reopen within the same desktop account and project. Export the displayed version before replacing the project's working copy. Export contains the registered asset and active settings. Local review history stays with the draft.

## Calibrated cameras and paired skin

The capture tools run locally. Keep the original captures, consent and approval register outside the asset. Do not infer identity or rights from matching geometry. Never register a second subject against an unrelated portrait. A camera set can describe a visible surface without measuring the optical response of skin.

### Geometry

Use Python 3.12 with the dependencies in requirements-capture.txt. In this folder run

    python calibrated.py new-directory left.jpg right.jpg validation.jpg
    python densify.py new-directory 1
    python observed_mesh.py new-directory
    python audit_camera.py new-directory fourth.jpg audit-directory

Each RGB photo must have a same-stem Capturing Reality XMP file with locked absolute pose, exact calibration, square pixels and Brown3 distortion. Supply the raster in the recorded sensor orientation. This is decoded image input, not a camera RAW decoder. The first command checks distinct cameras and pixel content, rectifies, records original and output digests, matches features and triangulates with two cameras. The third camera screens matches and verifies reprojection. The optional sampling stride after the directory defaults to five pixels. One pixel gives denser coverage at higher cost. The second command propagates nearby tracks with forward and reverse optical flow, writing dense.json and surface.ply in the original rig coordinates. Depth seeds use accepted triplets. The third command connects only contiguous samples as a partial OBJ and leaves gaps open. The last command checks predicted 9-by-9 image patches in a fourth camera with no search. Use similar focal lengths and viewing directions. Patch correlation is sensitive to perspective and exposure and cannot certify anatomical accuracy. A point cloud has no semantic part labels, visibility completion, or guaranteed physical scale.

To fit an existing registered head use

    node ingest.mjs geometry new-directory registration.json master.json output.fportrait studio.rgbe

Provide a trusted local registration with subject (SHA-256), capture (capture.json SHA-256), optional dense (dense.json SHA-256), a surveyed rig-to-head rotation (row-major nine numbers), metersPerUnit, translation (metres), pairs (index into landmarks and matching vertex), and grant as in pack.mjs. The approved object maps each rectified PNG digest to subject, origin (original photo SHA-256), calibration (XMP SHA-256) and kind independent. A successful fit requires the delivered rig to improve held-out projection. Unrelated topology and distant correspondences are rejected. This is fine registration. It needs a same-subject coarse rig and correspondence map.

### Material

    node ingest.mjs material capture-directory authority.json scan.json result.json
    node ingest.mjs studio capture-directory authority.json master.json output.fportrait studio.rgbe

The first route updates the Foundry scan mesh and optical fields. The second binds samples to an existing Studio rig after checking all projections. Studio v2 requires a paired-skin capable viewer. Studio export contains the fitted parameters, without camera files or an assertion of provenance. Keep the local receipt with the original inputs. Neither route turns a conventional JPEG into skin measurements.

The trusted authority provides master (SHA-256 of input), subject, pin (polarized.json SHA-256), approved and, for Studio, grant. Each approved key is a PNG SHA-256 with an independent entry containing subject, source (master), camera (id), role (cross, parallel, lobe or roots), unique origin digest and kind independent. Store the corresponding files as digest.png. The camera calibrations, photometric references and vertex tracks are pinned together by the manifest digest.

polarized.json requires format foundry-polarized/1, kind independent, units m, space linear-rectified, subject, source, holdout index, cameras and tracks. Each camera has id, eye, right, down, forward, fx, fy, cx, cy, width, height, cross and parallel objects (image digest and three black and white reference codes each), lobe digest and optional roots digest. Each track contains vertex and observations with view index and pixel pair. Use co-registered linear RGB16 PNG exposures, a separate grayscale16 fitted lobe-width map, and an optional binary grayscale16 root mask. Demosaicing, exposure calibration, motion compensation and image registration happen upstream. Keep the same polarization convention as scan-stereo.mjs. Diffuse is twice the calibrated crossed response. The parallel minus crossed residual is a relative specular signal. It cannot determine a complete BRDF or tissue scattering. No evidence outside sampled support is implied. See test/humans-stereo.test.mjs for the executable synthetic example.


For calibrated angular data run `python fit_lobe.py angles.npz width.png 0.03`. The last argument is an example relative residual tolerance, to be chosen for the rig. Supply arrays half_cos (normal dot half-vector) and corrected_specular, both shaped [observations, height, width]. Four or more observations under different light directions must be registered to each pixel. Correct for incident light, geometric factors, masking and Fresnel before fitting. The tool estimates a single isotropic GGX roughness and saves a fit receipt. Unsupported pixels are zero and the paired solver refuses to use them. One crossed/parallel pair cannot supply angular width.

To audit a reconstruction, compare the fourth view and inspect connected surface coverage. Successful reprojection of a subset does not establish a complete human. A fitted local skin response is not a measurement of internal anatomy. Missing material, shaded regions, unseen ears and hair must be recorded as unknown or modeled.

## Local capture enrollment for Syncore on Windows

Enrollment is separate from SDK access. Use a trusted administrator-installed Capture-v1 directory. Keep private data outside the source checkout. Test only on a single-user machine or restrict read access to authorized operators. A ticket identifies a capture by digest and does not grant access to a subject or license a photograph.

The worker expects its own isolated Python and Node runtimes, registration scripts with bundled JavaScript dependencies, face.task, master.json and studio.rgbe. The grant records the approved master and probe SHA-256 values, scan SHA-256 if used, credit, allowed controls and their defaults. Use an existing approved grant. Do not infer rights from a matching hash.

Run the following from this directory in the trusted provisioning environment. Substitute paths for the local capture and select a real held-out camera stem.

    python enroll_capture.py "C:\Program Files\Foundry\Capture-v1" frames grant.json portrait.fcapture --reserve CAMERA_ID --scan matched.npz

Use 4–65 simultaneous JPG views and matching XMP sidecars. Extra XMP files are ignored. Omit --scan for an unpaired grant without a scan. Preserve the capture ticket securely. The Studio checks the selected project and reconstructs from installed inputs. It does not accept executable paths or arbitrary raw directories through the SDK. Select Register local capture in Portrait studio. SDK refinement and an alternate strategy require separate opt-ins. Only generated views, control context, provenance and the direction or review notes are submitted. Rendered likenesses can still identify a person.

Pore relief, pigmentation, tissue warmth, scatter and profile completion are appearance estimates. A visible cheek-volume change edits the mesh. Validate skin with independent paired captures before claiming measured reflectance. No temperature, melanin concentration, fat thickness or underlying skull measurements are available from this path.
