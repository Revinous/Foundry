# Editable portrait controls

The character module builds an original clothed adult bust for portrait studies. It requires the Foundry source checkout, Node and Three.js. Use the portrait controls as the editable master. The film stores a playback bake, including mesh samples for lashes, lids, head, mouth, brows, loose strands and garment motion.

```js
import {buildCharacter, saveCharacter, openCharacter} from "./modeling/character/index.mjs";
import {humanoid} from "./examples/realism/humanoid.mjs";

const actor = buildCharacter({variant:"cedar", seed:54});
const master = saveCharacter(actor.controls);
const held = openCharacter(master, {pauseMs:800});
const portrait = await humanoid({...held.controls, light:-35, fps:24});
const profile = await humanoid({...held.controls, angle:88, travel:0, shutter:0});
```

- Choose `amber` for a gathered auburn groom and `cedar` for a shorter textured crop and beard. Change the face with `jawWidth`, `eyeOffset`, `browDepth`, `chin`, `noseWidth`, `fullness`, `mouthWidth`, `cant` and `aperture`. A control record is resolved. Start a different variant from fresh options to get its full defaults.
- `skin`, `iris`, `hairColor` and `wool` are linear RGB. `flush` and `freckles` affect the regional pigment bake. `poreHeight` is in metres. `scatter` is a mean free path in millimetres. The world description carries optical roles separately from the scene. Keep it with the correct saved film. Generic viewers may approximate transmission, scattering and weave.
- Author proportions, posture targets and smile corner displacement in millimetres. Values in `scene` and `landmarks` are in metres. The face points toward positive Z. The root is `bust` and `landmarks.neckPivot` locates the head joint. For a full actor, bind the root to a compatible torso transform and check the neck seam and garment overlap independently.
- `gaze` and `glance` each take a finite world target such as `{point:[150,0,1300]}`. Supply `{direction:[0,0,1]}` on both for distant targets. The clip aims at the second target before the head finishes turning. The lids follow the downward glance and close near `blinkMs`. `pauseMs` lengthens the response. `jawOpen` is a slight jaw release in a silent performance.
- Use `detail:"preview"` to reduce strand count for staging. Review final motion with the default `"portrait"` density. Each choice is stable for the whole shot.

## Known boundaries

The mesh and expression fields are procedural and illustrative. They have no measured human likeness or performance capture. The face uses an approximate closed scattering shell, a front-projected pigment atlas mirrored under the groom and optional roughness and relief maps. Hair and cloth use surface shaders, shaped guides and authored secondary motion. There is no strand volume transport, cloth collision solver or guarantee against self-intersection. Inspect profile, both lids at mid-blink and full closure, the underside of the chin, groom roots, loose ends and jewelry from reverse lighting. No speech, teeth, tongue or full-body articulation is included.


## Version 2 mouth and correspondence

New portraits use version 2. The upper and lower lip surfaces meet on one contact curve. A shaped upper bow, central tubercle, lower pads and inner return follow the jaw and smile. Edit `bowHeight` (0 to 3 mm) and `lowerCushion` (0 to 2.5 mm) independently. These are shape coefficients. The measured displacement at a particular landmark also depends on width, fullness and position.

```js
const head = buildCharacter({variant:"amber", detail:"preview", jawOpen:0});
const fine = openCharacter(saveCharacter(head.controls), {detail:"portrait"});
const point = fine.correspondence.anchors.leftBow;
console.log(point.rest, point.timesMs, point.poses);
```

Use names and the stored head-local coordinates in metres. The 21 named points include both canthi, the upper and lower margins and bow. The first patch column runs from negative X to positive X. Rows run upward. At the seam the top patch has v=0 and the bottom patch v=1. Each point records the sampled local mesh positions before head motion. Apply the pose transform to compare world or camera coordinates. Do not carry a vertex number across detail changes. Workshop checks the chart, winding, timed positions and original landmarks when switching only the detail.

Version 1 saved controls and historical Workshop rows retain their original mesh and hashes. Full-body v1 recipes also keep that default. Author a separate version 2 portrait for new controls. This mouth supports a controlled opening, with no teeth or phoneme rig.

### Version 2 portrait studies

Keep the source revision with its editable recipe and film receipt. Numeric controls below start at zero and accept finite values from 0 to 1. The socket topology is a separate choice. Request them through the humanoid Workshop builder in an authorized whole-portrait study. Scoped lip and detail operations retain their existing boundaries.

| Control | Surface affected | Check at native resolution |
| --- | --- | --- |
| `orbitalSkin` | `"continuous"` connects the brow and cheek to each lid margin. The default `"separate"` preserves the historical surface. | Check closure, outer corners and wet margin in a downward glance. |
| `softTissue` | Regional contour along the nasal root, cheek, mouth and chin | Inspect the profile, lip shape and nasal tip. |
| `facialPlanes` | Jaw, cheeks, nose, philtrum and lip contour | Turn the head to check silhouette and both lip peaks. |
| `skinResponse` | Regional pigment, lip gradients and facial roughness | Compare cheeks and forehead under two light directions. |
| `eyeResponse` | Lids, eyebrows, iris, cornea and tear film | Check blink closure and gaze. From 0.5 the offline tracer uses thin dielectric covers. This approximates refraction. |
| `fiberResponse` | Hairline, fiber taper, side strands and scattering | Inspect roots and temporal stability. Moving strands add render work. |
| `ocularDetail` | Iris depth, lashes, moist edge, lid folds and sclera with `eyeResponse` | At eye response 0.5 or higher, a positive value also requests extra samples on the projected clear surfaces. |
| `dermalDetail` | Pigment patches, local oil response, relief and lip striations with `skinResponse` | Compare face regions under the same light. Inspect for grain, shine and seams. |
| `lockVariation` | Uneven locks, root loft, knot texture and separate highlights | Inspect both temples and the part. Use `fiberResponse` for traced fibers. |
| `hairWind` | Head-local side gust from −1 to +1, default 0 | The two-second performance bends loose temple guides with a damped spring. Roots remain pinned. Tied hair follows the head. No contact or collision solver. |
| `knitResponse` | Shoulder shape, compression, collar and ribs | Look for stretched trim across the shoulder and moving collar. |

The Workshop humanoid's `windowFocus` (0–1) redistributes available room light into a smaller pane. Use a nonzero `roomLight` on the Workshop production. To inspect reflections, move the source and keep the gaze fixed. The offline renderer spends up to one third more primary rays on small optical regions when requested at 32 base samples or more. Look for the additional count, region and seed on the optical layer in the trace receipt.

Use the example's `portraitScale` from 1 to 2.6 for a separate camera inspection. Keep it at 1 for the original composition. An inspection render changes framing. Keep it out of a locked comparison unless both sides have the same camera.

The [implementation log](../../docs/HUMANS.md#portrait-realism-pass) distinguishes a technically valid take, a preferred take and a convincing photograph. Current evidence covers developer studies of a procedural bust. The full-body rig, independent human review and installed application need separate verification.

### Portrait anatomy and moving hair

Use the Workshop humanoid recipe with `orbitalSkin: "continuous"` and
`portraitAnatomy: 1`. The following optional controls take values from 0 to 1.
Omitting them preserves earlier recipe behavior.

| Control | What to inspect |
| --- | --- |
| `lidContour` | Shape of both lid rims during a lateral glance, upper fold, nasal clearance, tear edge and closed seam. Use `eyeResponse` and `ocularDetail` for the optical layers. |
| `nasalForm` | Bridge, dome, wings and nostril rims. The nasal tip landmark and mouth seal should remain fixed. |
| `lipRoll` | Upper lobes, paired lower cushions, furrows and the feathered border. Combine with `skinResponse` for the color transition. |
| `poreRelief` | Regional skin height and roughness response. Enable `skinResponse` for the face map. |
| `clothEase` | Shoulder drape and compressed collar. |
| `strandSpread` | Seeded sibling offsets, length, direction and curl. Enable `fiberResponse` or `hairDynamics`. |
| `hairDynamics` | Gravity, head rotation, gusts, damping, bending, length constraints and sampled contacts. Enables native hair curves if needed. |

For a controlled pair, change only `hairWind` from 0 to 1 and inspect the
same instant about 0.58 seconds into a take. Use −1 for the other direction.
Zero removes the gust while retaining gravity and head motion. With dynamics
off, the earlier loose-lock wind behavior remains available.

The native film plan solves each fine strand with up to eight particles at
100 Hz, then interpolates its offsets onto the original render knots at shutter
time. The temple locks use baked mesh samples. Roots stay attached and tied
tips remain constrained. Seek backward to reset and replay. Head, ears, neck,
shoulders and bun use approximate contact volumes. Neighbor separation samples
a spatial grid and can miss intersections between samples. Scalp proxy meshes
in generic viewers do not replay the native curve solver.

### Fitting a reference

Use `referenceFit` (0–1) for a regularized fit to the inner and outer eye
corners, mouth, nasal profile, alar and jaw width. By default this uses the
optional measurements in [El Minawi et al., table 3](https://pmc.ncbi.nlm.nih.gov/articles/PMC9116947/).
Those statistics describe a sample of adult women. They do not measure this
character, define an ideal or determine a realism grade.

```js
import {buildCharacter, saveCharacter, openCharacter} from "./index.mjs";

const model = buildCharacter({
  variant: "amber", portraitAnatomy: 1, orbitalSkin: "continuous",
  referenceFit: 0.6, eyeResponse: 0.9, ocularDetail: 1,
  skinSample: "Skin2", skinTransport: 0.55, skinResponse: 0.8,
  fiberResponse: 1, follicleFit: 1, hairDynamics: 0.45
});
const recipe = saveCharacter(model.controls);
const again = openCharacter(recipe);
```

The local v2 recipe also accepts a complete `referenceMm` object containing
`enEn`, `exEx`, `chCh`, `alAl`, `goGo` (mm) and `nasofrontal` (degrees).
Use neutral frontal widths and a midsagittal angle. The fit limits excursions
around the sockets and joints. Jaw and nasal widths drive control proxies.
Inspect the baked positions before relying on a dimension.

For registered surface data, `depthMm` accepts one or more named samples
`leftCheek`, `rightCheek`, `ridge`, `forehead` or `chin`. Each sample is
`[x,y,z]` in the original neutral head coordinate system in millimetres,
positive Y up, Z forward, left at negative X. Register the source to the
character first. Residuals over 4 mm require another registration or base
mesh. Samples fit a compact smooth displacement with strength
`referenceFit`. Saving keeps the inputs, so opening never repeats the fit on
a previously deformed mesh. The Workshop exposes strengths and named
profiles. Arbitrary user measurements remain local to the character API.

`skinSample` selects the RGB reduced scattering and absorption data from
[Jensen et al.](https://graphics.stanford.edu/papers/bssrdf/bssrdf.pdf).
These are arm measurements. The renderer uses one effective isotropic
volume and a spatially varying surface. `skinTransport` interpolates the
per-millimetre coefficients before conversion to inverse metres. At 1 the
volume uses the published coefficients, and `scatter` no longer changes its
mean free path. Use `"off"` with 0 to disable. Cheek masks, roughness and
capillary placement are modeled. They are not measured facial texture maps.

`follicleFit` samples regional shaft sizes and single, double and larger
groups from [trichoscopy table 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC9672870/).
Regional density scales spacing and recruitment on the groom guides.
The triple versus quadruple split is a modeling choice. Rendered strand
counts are reduced and do not estimate the subject's absolute hair count.
Enable native fibers or dynamics. The original proxy mesh remains available.

### Working from an approved scan

Keep the source files, attribution and digest approval outside the scene. The
head study used *Infinite, 3D Head Scan* by Lee Perry-Smith, based on
Triplegangers, from the [Three.js distribution](https://github.com/mrdoob/three.js/tree/4ce9a10145779c844d6c25c65c9c02a2e5fb81ea/examples/models/gltf/LeePerrySmith)
under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The study
rescaled the geometry, converted vertical texture coordinates, interpolated
surface points, adapted the color, displacement and specular maps for
Foundry, added fibers, relit and rendered the head. No scan is bundled.

1. Decode the approved mesh and maps locally. Supply a single JSON byte
   array encoding an object with a Foundry mesh in metres, RGB PNG bytes
   in baseColorPng, and two row-major arrays of 512 by 512 bytes named
   spec and height. All use the same top-origin atlas. Inspect registration
   in an unmodified test render before approving the digest of the bytes.
   Include the origin, units, license and source hashes in your own record.
   A matching digest proves byte identity. It cannot prove anatomical fit.
2. Pass the bytes and the previously approved SHA-256 to capturePortrait
   from scan.mjs. Validate the resulting scene and world. The specular
   chart guides roughness. The generic optical samples come from published
   measurements and do not measure this person's skin.
3. In scan-fibers.mjs, registerFibers accepts the reference render's camera
   (center, eye, width, height and halfWidth), plus brow or lash guides
   with pixel coordinates in points, ordered from inside to outside.
   Supply the original camera on rebake, even for a new viewing angle.
   In scan-detail.mjs, interpolateCapture adds points using endpoint
   tangent planes while preserving the original samples and UV charts.
   In scan-growth.mjs, shortGrowth accepts a local density field in
   millimetres and generates deterministic surface-attached short strands.
4. Optionally replace the relief response with captureRelief from
   scan-micro.mjs using an approved monochrome 4096-square BGR raster,
   its independently pinned digest and a fine detail gain. This preserves
   a 1024-square response on mapped skin. Optical depth uses the assumed
   scene scale. Specular-to-roughness conversion and displacement amplitude
   remain estimates. There is no measurement of skin transport per texel.
5. Save the editable production and the bound world together. Check skin,
   eyelid contact and strand attachment under a second camera and key
   light with identical scene geometry. Neither a still nor a separate
   scan validates expression changes on the original procedural identity.


### Spatial skin transport and anatomical displacement

Start with an already registered closed mesh. Apply sculptCapture from
scan-relief.mjs to a copy before scattering attached hair. Author a scalar
field over head-local millimetres and return displacement in millimetres.
The interpolating split is optional. guardSlivers reduces displacement
where thin elements are vulnerable. The signed area check runs across
the displacement interval, including intermediate inversions. It does
not detect distant self-intersections. Re-register fibers on the final
surface when their contact patches move.

```js
const skin = world.skinOptics.skin
skin.regions = [{
  centerMm: [0, 0, 0], radiiMm: [18, 12, 9],
  scatter: [0.75, 0.88, 0.95], absorb: [0.9, 1.2, 1.3]
}]
```

Place the center inside the specific registered mesh's local bounds.
Values in this example illustrate the format. They are not measurements.
Each RGB triplet multiplies the reference coefficient locally. Overlapping
regions blend with normalized compact falloff, returning to the baseline
outside support. The offline renderer samples two volume grids, extinction
and single-scattering albedo, in object space and transforms them with the
pose. The longest side spans 96 cells. Sub-cell features may be unresolved.
Rigid placements are supported. Animated mesh displacement requires
registration over time and is rejected with regions present.

Optionally supply skin.entry with width, height and row-major byte values
in the registered top-origin UV chart, up to 512 per side. Zero selects
the outer surface and 255 selects the volume interface. Without a map,
the prior 17 percent entry mixture remains. A shape with no regions
keeps its homogeneous medium. The coarse transport grid is distinct
from the pore relief atlas. Neither recovers missing anatomical measurements.

For reproducible brow and lash guides, registerFibers accepts clustering
from 0 to 1. Zero preserves previous guide behavior. Increased clustering
gives nearby lashes shared lean, size variation and converging tips.

For an asymmetric lid margin, trace a polyline on the registered scan
in local millimetres. Use the same field for the UV relief and actual
mesh displacement. The profile decays by squared 3D distance, including
depth. Fit each side to its own landmarks before moving the camera.

```js
import {foldProfile} from "./scan-fold.mjs";
import {sculptCapture} from "./scan-relief.mjs";

const line = foldProfile(landmarksMm, {widthMm: .82});
const groove = (x, y, z) => -.16 * line(x, y, z);
scene.meshes[0] = sculptCapture(scene.meshes[0], groove, {guardSlivers: true});
```

For a resting subject use `closedLid: true` with registerFibers on the
finished surface. The root follows the hit normal. The shaft grows away
from the fold with respect to the original registration camera. Use this
only on closed lids. Use `layer: "vellus"` with shortGrowth to add fine
hairs without replacing stubble. Give each layer its own density field
and seed. The default is still stubble. These fields describe rigid
captures and do not provide a blinking rig or a measured skin scan.

For a dense head mesh with a matching scalar height field, use
`displaceScan` from `scan-band.mjs` after registration, before rooting
the groom. Supply the full displacement range in mm and the neutral
image value. Keep the same range on the shader, replacing the height
map with the returned residual. The transfer interpolates applied
movement after the sliver guard and reconciles shared seam positions.
Pixels outside the mesh keep their original value. Use an explicit
range estimate when the capture has no calibrated height scale.


### Regional resolution and registered hair

These controls apply to a closed, rigid portrait in metres with
top-origin texture coordinates. They require an approved capture. The
registration camera and masks belong to the individual subject.

1. Call `refineRegion(mesh, select)` from `scan-refine.mjs` on the
   dense scan. The selector gets face centroids in local mm and returns
   a boolean. Mark only the required regions. Splits follow physical
   edges across UV seams, and adjacent triangles close the transition.
   A split by itself does not add measured detail.
2. Use `scanResidual(mesh, bgr, digest, {rangeMm, mask})` on a registered
   4,096-square, three-channel height raster. It uses the green channel.
   Supply a mask from zero to one. This adds the fine difference between
   two local sampling widths. Check the height scale against the capture.
   Reject folds and document any attenuation before retrying.
3. Register lashes and brows on the displaced skin, then use
   `registeredGrowth` from `scan-follicles.mjs` for short hairs. Supply
   the digest of the registered color PNG, pinned from the approved
   capture. The mask gets x, y, z in mm and local contrast in image
   levels. Exclude lips, eyes, folds, marks and other non-hair features.
   Return a probability from zero to one. Contrast minima are proxies
   and can include pigmentation. They do not identify actual follicles.
   The minimum spacing is measured on the 3D positions across UV charts.
   The return value records the chosen texels, scores and surface points.
   Store these locally with the permitted capture. The baked hairs are
   ordinary scene geometry. An absent reference never triggers random
   placement.
4. Apply `registeredNormals` from `scan-normals.mjs` after rooting hair.
   Pass the mesh, approved BGR bytes and digest, then an options object
   with width, height and a local strength callback. Positive green
   points toward decreasing image rows. Check orientation against height
   slopes before using a different scan. A singular texture frame keeps
   its previous normal. No vertex positions change in this step.

Keep geometric relief, independent shading normals and procedural grain
in balance. Validate with the existing production save, reopen and
relit reverse shot. Existing `shortGrowth` remains available for
procedural coverage and fine vellus hair.

For a higher-resolution version of the same color capture, call
`recoverColor(material, baseDigest, bgr, sourceDigest)` from
`scan-color.mjs` before replacing the original texture. Pin both digests.
The new chart must span four times the width and height and agree with
the registered RGB values when reduced. Inspect `relativeError`. A good
match checks alignment and cannot establish physical scale or ownership.

Use the fifth mask argument in `registeredGrowth` to index the returned
`support` array. Each value measures the local difference between mean
and darkest green in that texel's 4 × 4 source patch. Register the roots
against the original capture and then assign the returned
`baseColorPng` to the material for a twice-resolution bake.

For a photographed lid margin use `registerFringe` in `scan-fringe.mjs`
with the posed mesh, projection camera, ordered pixel guide, registered
BGR bytes, digest and options `{width, height, strength}`. Pass the new
points to `registerFibers` in that same camera. It keeps both endpoints
and concentrates samples where the guide crosses fine dark detail.
This is a density estimate along an artist-defined path. It cannot
distinguish a lash from pigment or a shadow without more observations.
Recheck the complete groom from a second angle.

For texture-mapped closed skin, `captureGloss` in `scan-gloss.mjs`
keeps a 1,024-square specular source. Supply the BGR bytes, their
approved digest, the original 512-square capture's spec array and a
contrast in (0,1]. Every 2 × 2 green-channel average must reproduce
the registered texel after rounding. Assign the return value to the
material's existing roughness response. The native film worker preserves
the extra samples. Other materials retain their 512 limit. Treat this
map as an estimate of lobe width. It does not measure optical parameters.

### Calibrated sparse reconstruction

`reconstructPortrait(source, master, observations, pin, {rasters})`
in `scan-reconstruction.mjs` starts from the original approved capture
bytes and returns a new scene, world, per-track evidence and root
positions. Both digests come from the local operator. The research
adapter expects existing correspondences and undistorted, color-calibrated
input. It does not estimate camera poses, find matches automatically,
or infer calibration from an image filename. Keep the source, pin and
frames outside untrusted authoring controls.

The UTF-8 observations JSON has fields `kind` (capture), `source` (the
master digest), `units` (m), `cameras` and `tracks`. Use the common
head frame. Camera positions are metres. Each camera contains `eye`,
orthonormal `right`, `down`, `forward` with right cross down pointing
forward, dimensions `width`, `height`, pinhole intrinsics `fx`, `fy`,
`cx`, `cy` in pixels and a unique SHA-256 `frame`. Pixel coordinates
start at the upper left. Each track has a source `vertex` index and
`observations` containing distinct zero-based `view` indices and
`pixel` pairs. Use at least three cameras. Reserve the last observation
in each track for validation. Check coverage against the intended
regions. A partial patch qualifies only its own support.

Supply a Map from frame digest to registered packed bytes. Each pixel
is eight unsigned 16-bit little-endian values normalized by 65535.
Channels in order are cross-polarized RGB, parallel RGB, independently
fitted roughness and a verified root mask (zero or 65535). Response
pairs must be exposure-matched, black-corrected and normalized under
comparable calibrated illumination. Double the cross component for
diffuse, use the parallel difference to modulate specular strength and
keep width independent. This is a shader approximation. No tissue
coefficients are measured by this step. Unsupported areas retain the
source. Shaft dimensions and directions remain estimates.

The implementation checks ray separation, visibility, orientation,
registration and held-camera error before and after fitting. It rejects
saturated, inconsistent or unbound observations. It only applies normal
motion and uses a compact local kernel. The input hashes bind bytes,
they do not certify their provenance. Use the fixture tests for the
synthetic and projection-only paths. An in-memory projection cannot be
promoted into a capture. Compare both angles after reopening.

### Rebuild a registered portrait

Use the source entry point for a neutral, upright scan in metres (+Y up,
+Z forward). The caller pins the approved capture digest and supplies
a registration for that capture. The same raw bytes drive each edit.
Run from source after building the library.

```js
import {reconstructAnatomy} from "./modeling/character/scan-anatomy.mjs";
import {validateWorld} from "./tools/offline/film-plan.mjs";

const {scene, world} = reconstructAnatomy(bytes, approvedDigest, {
  digest: registrationDigest, eyes, scalp, boundary
}, {
  eyes: {pupil: 2.2, iris: [.09, .06, .045], white: .28},
  contact: {wetMm: .11, lashLength: 1.05},
  hair: {seed: 17, shaftMm: 15, growth: .36}
});
validateWorld(scene, world);
```

Supply one or both regions. Eye entries are ordered by increasing X.
Each gives a local globe apex [x,y,z], innerX, outerX, innerY, outerY
and positive upper and lower lid excursions, all in millimetres.
The aperture must contain the projected iris centre. The neutral pose
uses fitted globes, separate pupils and irises, a thin clear corneal
shell, a glossy lower margin and tapered lashes. The thin interface
approximates reflection. It does not simulate accommodation.

The scalp has weight and lightness arrays with one value from zero
to one per original vertex. Keep values consistent across chart seams.
The optional boundary array marks unreliable regions for local relaxation.
The current comb assumes short, parted hair at adult head scale. Hair
and contact parameters are estimates. The digest checks the input
association. It cannot verify that a landmark or follicle is accurate.

Keep the returned world sidecar bound to the saved production. A proxy
alone omits the full strand set and optical sampling. Original vertex
indices survive the orbital split, triangle IDs change. Bind any face
lookup tables before splitting or regenerate them. These source tools
have no installed app controls or automatic landmark detector.


### Independent optical and scalp controls

For a registered still, set `controls.eyes.refract = true` to construct
paired cornea and aqueous boundaries. The offline world and the film
must travel together. Set `controls.stroma = true` for subtle irregular
relief on both disks. The default preserves the earlier thin interface.

Supply per-vertex `scalp.coverage` for the baked hair region,
`scalp.weight` for follicle density and optional `scalp.fitMask` for a
more conservative geometric fit. Use linear RGB `controls.scalp.albedo`
and supply `controls.vault` only with a registered centre (`center`)
and three radii (`radii`) in local millimetres. A fixed `limitMm`
bounds the correction. To enable the measured retry, specify both
`maxMm` and `toleranceMm` from that registration. The fit must stay
within the registered coverage. Inspect returned `scalpFit` attempts
or the error's `attempts` if no allowed correction suffices.
No head-specific dimensions are built into the shared fitter.

### Registered surface fitting

For a previously approved capture, pass `registration.surface` to
`reconstructAnatomy` with pinned `bytes`, their SHA-256 `digest` and
non-overlapping `regions` of `{center, radii}` in local millimetres.
The JSON payload is `{version:1, capture, samples}`. Bind `capture` to
the original digest. Each sample holds x, y, z in millimetres followed by
a unit normal in the same frame. Use a trusted registration independent
of the generated edit. Supply `controls.surface` with `radiusMm`,
`limitMm`, a required `minSupport` fraction and optionally one or two
subdivision passes. Inspect `regional.evidence` and `regional.continuity`.
A failed coverage or improvement check returns the unedited input to this
stage. Invalid bindings and unsafe topology throw. `regional.accepted`
applies only to the geometry fit. Compare matched views before retention.


### Registered color repair

Use `reconstructAnatomy` with the existing capture digest and a separate
`registration.color = {atlas, regions}`. Pin `atlas` to the SHA-256 of the
approved skin PNG. Regions are the same head-local millimetre ellipsoids
used for geometry. Register only skin where a continuous surface color is
expected. In particular exclude tattoos, makeup and garment boundaries.
The geometry and color registrations may be different.

Pass `controls.color = {limit, strength}` to opt in. The integer limit bounds
each encoded 8-bit channel change. Strength in (0, 1] scales the correction.
Foundry derives a local color estimate from the connected surface and
projects it back to the original charts, preserving pixels that could be
sampled outside each region. Inspect `color.applied` for per-region results.
The geometry fit and color fit have separate decisions. When both run,
`regional.continuity` describes the delivered material. An atlas with no
measurable seam is left alone.

This estimates color continuity under an assumption about skin. The chart
audit checks peak and median disagreement at sampled joins. It cannot
establish accurate reflectance, prove that detail survived, or authorize
a new reference or larger mask. Retain the previous scene for a blind
comparison, including a second viewpoint. Always build an alternative
from the original pinned inputs. Do not chain baked edits.


### Matching regional skin and eye contact

For a registered color repair, a positive `controls.color.balance` up to
one requests a partial shift toward corresponding `registration.color.references`.
Use one separate skin region per target in the same pinned capture and atlas.
Each side needs at least twelve distinct sampled texels. Reference samples
are protected. Only authorize `registration.color.sharedSkin` if inspection
confirms that the additional surface sharing the texture belongs to the
same tissue. Supply one envelope per target. An envelope never initiates
paint. Check `color.applied`, the before and after seam measurements, and
`tones` against `assessed`. These are RGB code distances, with no lighting
calibration or proof of naturalness.

For a still with refracting eyes, `controls.contact.tearFilm` selects an
experimental corneal roughness from 0.001 through 0.05. The unitless
value controls the optical model. The lid intersection is fitted to the
final registered head and the analytic eye surface. `wetMm` sets the rim
size and `wetMargin` controls the tissue beneath it. A missing intersection
fails the trial. Preserve the matching world settings with the film.
Omitting `tearFilm` keeps the original lid treatment. Judge paired native
eye details and the full frame before retaining an alternative. Neither
the contact residual nor the appearance of a reflection is a measurement
of this subject's tear film.
