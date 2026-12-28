# Foundry Humans

Implementation runbook and checkpoint log · opened 21 December 2026

**Outcome.** An artist describes an original, clothed adult performing an action. An agent discovers the available tools, builds an editable character, inspects a performance, revises the weak parts and delivers a verified movie and a reopenable master. An artist can still change the character after delivery. The first consumer is Syncore with Astra. Foundry remains provider independent.

**Resume in under a minute**

1. Start in the Foundry source root. Run `node tools/humans-status.mjs`. Read the last entries in the [checkpoint log](#checkpoint-log), the relevant assignment and its dependencies. A packaged copy of this document is a snapshot. The tracker and tests are source-only. Use the source checkout for execution.
2. Locate the last private handoff by its receipt digest. Verify the checkout, source and dependency hashes, grants, retained take, pending activity and review evidence. For consumer work open its active qualification ledger before editing. If the evidence is missing or stale, reopen the affected gates and reproduce locally. Do not reissue a possibly dispatched call.
3. Claim one bounded slice in the log. Start from the recorded next action. On the first run use [the first assignment](#first-assignment). Keep the user's requirements and unresolved findings with the work across compaction, cancellation, handoff and restart.
4. Before leaving, append a checkpoint even if blocked. Run the tracker and report the exact next test. Only a human or designated independent reviewer can sign off the final visual evidence. A chat summary, test count or tracker status alone cannot promote a take.

## Baseline and scope

The [photographic execution record](PHOTOGRAPHIC-IMPLEMENTATION.md#execution-record--21-december-2026) is the starting evidence. Six of fourteen existing-scene revisions were preferred. Zero passed as photographs. These were paired stills with same-model review and intervening engineering changes. Keep the earlier P5 installed route and P6–P7 environment, motion and independent review obligations open. Track them in their original runbook. A character pass cannot close a failed environment.

| Starting capability | Limitation to demonstrate first |
|---|---|
| `modeling/character/index.mjs` builds and reopens two procedural identities. `anatomy.mjs` and `performance.mjs` construct separate mouth surfaces and expression samples. | A continuous lip seal and plausible expression combinations across independent faces remain unproven. |
| `materials.mjs`, `paint.mjs` and `tools/offline/bridge.py` support pigmentation, relief and subsurface transport. | Raising the same portrait from 64 to 256 samples reduced noise. Improving lip definition then won a small preference at 256. The gaze, skin, hair and drape still gave the image away. |
| `modeling/performance/measure.mjs` tests grip, balance and load. `projected.mjs` measures displacement in frame. | A retained lift passed 255 pose samples. At 896 × 504 thumb displacement was 0.33 px wide and 1.55 px close. Neither measurement proves the contact is visible or the pose feels heavy. |
| `tools/workshop/organic.mjs` exposes bounded parameters. The developer consumer can ask for controls and compare stills. | A developer proposal, a tool in discovery and a still preference are three different observations. Fresh discovery and unassisted delivery in the installed application remain open. |

Human rendering is the core scope. Environment realism remains a separate regression track. External editors, an Unreal connector and third-party characters are optional future integrations. Do not require them for native acceptance. Use original assets or separately cleared references and implementations. Keep protected source, raw scans, identifiable reference media, prompts, usage receipts and binaries out of the public tree. Record attribution, scale basis, permitted edits, model disclosure, expiry and distribution rights separately. Follow [licensing](LICENSING.md) and [distribution checks](RELEASE.md).

## Plan and ownership

The original sizing estimate was 50–81 **person-weeks**. It assumes appropriate anatomical assets and experienced engineering. It is a planning range, not a calendar commitment. Re-estimate after the first installed end-to-end slice using actual elapsed time, artist intervention, peak memory, rework and review costs. Full parity with commercial character suites is outside this estimate.

| Workstream | Owns | Initial work and synchronization |
|---|---|---|
| A · anatomical identity | H1 and identity compatibility | Freeze landmarks, neutral pose, correspondence and units with D. Provide one redistributable fixture and one private calibrated reference when authorized. |
| B · surface and eyes | H3, H4 | Begin with isolated swatches and an eye rig. Consume A's UV and socket contract before binding. |
| C · groom and clothing | H5, H6 | Test curves and garment swatches in isolation. Agree scalp, body and collision surfaces with A and D. |
| D · performance | H2, H7 | Begin with expression and action timelines. Publish event IDs, pose samples and adverse poses against A's neutral geometry. |
| E · integration and verification | H8–H11, shared registries and consumer handoff | Begin H9 and the first H10 task with A. Freeze H11 controls before authors see test briefs. Assign blind evaluation outside the authoring role. |

Start with H1 identity and H9 discovery together. In parallel prepare H2–H6 fixtures, H8 measurement, H10 recovery tests and sealed H11 cases. Integrate the first small operation through H10 before expanding the catalog. Then join H2–H6 to the identity, H7 to the rig and H8 to evaluated scenes. Qualify H9 and H10 against every enabled operation. H11 closes last. Dependencies below are prerequisites for the named integration, not a reason to wait for unrelated gates. If slots are scarce, queue the next independent task. Use one owner for shared schemas, `src/index.ts`, Workshop registration, journal, package allowlist and consumer routes. Schedule native GPU work serially.

## Twelve gates per milestone

Apply every row to each H1–H11 deliverable. When a milestone includes several operations, the receipt must enumerate all of them. For infrastructure, demonstrate each gate through the user operation it serves. Keep missing evidence open. A capability is fully available only once its applicable end-to-end path is independently verified. No blanket N/A or phase-wide green based on a single demonstration.

| Gate | What must be shown | Required evidence |
|---|---|---|
| G01 | Working engine operation or host behavior | Before failure, corrected fixture, boundary rejection and protected-state diff |
| G02 | Creative SDK entry | Versioned schema, units, owner, supported backends, costs, examples and unsupported-input test |
| G03 | Unaided discovery by Astra | Fresh brief without technique hints, actual discovery response and call sequence, disabled-tool control |
| G04 | High-level and precise editing | Whole-feature operation and scoped edit, stable IDs, undo, isolation and stale-edit refusal |
| G05 | Visual inspection | Native render plus correctly framed details, camera and light controls, visible pixel region and evidence references returned to the agent |
| G06 | Animation compatibility | Playback at normal speed, event frames and between-key samples, pose continuity, contact and collision checks |
| G07 | Persistence | New process reopens editable master and export, versions and losses recorded, same state and no additional paid work |
| G08 | Autonomous refinement | Observed defect, bounded proposal, separate render and comparison, best preserved on regression, no manual hint or repair |
| G09 | Installed consumer | Exact build, permission checks, real task through ordinary UI, cancellation, crash recovery and cold reopen |
| G10 | Generalization | Sealed new brief and unfamiliar subject, distinct lighting and motion, no sample-specific routing or code change |
| G11 | Independent quality review | Blinded verdicts on the eight criteria, negative caught, unresolved items visible, human screening for photographic claim |
| G12 | Performance and resources | Matched baseline, machine, quality settings, time, peak memory, device use, call and token receipts, fallback and budget behavior |

## First assignment

> Take H1 and the identity part of H9. Read the current character and Workshop callers. Reproduce loss of a protected identity property or lack of a stable editable target on cold reopen. Use two original clothed adult fixtures. Change a mouth control on only one through Workshop, bake it, then reopen in a fresh process. Compare neutral landmarks, independent eye geometry, shared materials, clip timing and editable controls. Reject a stale target and prove the retained master still renders. Preserve previously saved controls. Start with local deterministic tests. Return the failing case, exact patch, receipts, affected consumers and next unresolved gate.

Do not invent a regression when the existing tests already cover a subcase. Extend the probe to a missing guarantee such as persisted correspondence across a topology change. For the first integration, use existing `vermilion` and `complexion` controls as witnesses. Change one at a time under a fixed camera. Do not prescribe these controls to Astra in the unguided test. Reserve live and external work for an authorized host run.

### H1-01 local result

A mismatched scalar request supplied the target for portrait A and wrote portrait B. Workshop now rejects misplaced targeting fields and checks the saved master, revision and evaluated change on a regional edit. Run `node --test --test-concurrency=1 test/humans-identity.test.mjs test/humans-boundaries.test.mjs` from the source checkout. See `tools/organic/README.md` for the host contract.

Two separate portraits survived cold reopen. The comparison covers neutral, smile and profile poses on the edited portrait. The other portrait and protected eye, material and timing data stayed intact. This establishes local edit isolation. Topology remapping, installed access, unguided use and visual quality still need separate proof.

## Portrait realism pass

Execute the still portrait parts of H1, H3, H4, H5 and H11 together. Keep the existing gate IDs, evidence rules and checkpoint log. H1-02 is the retained synthetic baseline. The aim is a convincingly photographed clothed adult at native resolution. Treat a close-up preference, working controls and a photographic verdict as separate observations.

### Preparation and ownership

1. Verify the last manifest, copy the exact engine into a private read-only baseline and reproduce its film and world. Persist the brief, reference provenance, identity, frame, light, camera, samples, delivery size and renderer policy before editing. Keep previous source and saved rows recoverable.
2. The integrator owns the character schema, compatibility, Workshop discovery, references, anatomy, render queue and H11 evidence. Skin, eyes and hair may proceed concurrently in separate files. Share the same head-local metres, identity seed, light and expression clock. Use explicit controls which default to preserving the old bake. Denied scopes may not edit the new features.
3. Before merging any lane, compare its neutral output to the frozen source. Check both existing adult profiles, preview and portrait, reopen, one negative control, and unchanged protected parts. Run coupled tests after all lanes land. Limit GPU work to one render at a time and record the cost.

### Work packages and exit checks

| Owner | Implementation sequence | Reject or reopen when |
|---|---|---|
| H1 anatomy | Register permitted real measurements with source, population, units and definitions. Match only comparable named landmarks. Check distances and silhouettes before reshaping. Refine large facial planes, nasal openings, eyelid transitions, cheek support, lip contour and jaw asymmetry before surface noise. Preserve the mouth chart, eyes, animation and identity. Inspect front, oblique and profile. | Averages erase identity, a fitting claim lacks matching measurements, profile floats or folds, a saved portrait changes silently, or the skin clips lids or mouth. |
| H3 skin | Inspect UV placement and color transfer. Separate regional pigmentation and oil from displacement and sampling variance. Test complexion, nose, cheeks and transitions to ears, neck and lips on both profiles. Compare samples and oblique light on the same frame. | Grain is hidden by lowering resolution, smoothing silhouette, losing local detail, baking light into albedo, or crushing shadows. Record unresolved transport limits. |
| H4 eyes | Check pupil, iris, cornea, sclera, lid contact, wet line and tear duct in neutral gaze and blink. Preserve world fixation. Couple shading to the source. Test two light directions, off-axis gaze and between keys. | A fixed glint substitutes for reflection, pupils drift, highlights or whites clip, the iris disappears, lids intersect or landmarks cease to correspond. |
| H5 groom | Check silhouette and visible scalp first. Anchor asymmetric clusters, vary thickness, length and breakaway fibers using deterministic sampling. Check parting, brows, temple and facial hair at both densities. Measure added triangles, memory and runtime. | Roots detach, repeating ridges dominate, thin strands flicker, hair covers eye targets, or cost exceeds the admitted worker. Preserve motion and record mesh approximations. |
| H11 validation | Compare measurements against the admitted reference with named omissions. Keep reference media local unless expressly cleared. Use the same shot and fresh blind order for a signed-in author and a separate review turn. Check full frame and native face detail, gather per-side evidence and require an explicit photographic decision. Repeat on unseen identity, profile and changed light before generalizing. | A preferred synthetic candidate is reported as a photo, controls are missing, votes conflict without adjudication, reference pixels replace rendering, or receipt, image, authorization or scene binding is absent. |

### Refinement and handoff

Astra receives the original ask, current image, allowed discovery and preserved controls. On each round, retain the last verified winner, identify the largest visible defect, choose a supported change and rebake an editable candidate. Verify clocks, identity, grant, real changed pixels, film and world hashes before an independent comparison. Reopen and verify receipts without redispatch. A tie or regression keeps the previous take. A repeated proposal, missing capability or inconclusive view calls for a new observation, renderer correction or better source geometry. Do not keep scoring the same image. If a submitted turn is uncertain, reconcile before spending again. Never replace a historical pin.

For a still claim require an explicit photographic judgment on the exact retained portrait, resolved visible objections and review of the actual image. A still cannot close H11 movie, installed or human screening gates. Record unsolved blockers, measurements, attempts, receipts, alternatives and the next discriminating test in the checkpoint log. Do not substitute a percentage estimate for evidence.

### Portrait-03 source study

Four same-shot proposals went through the source director with separate blind comparisons. The second and fourth displaced the retained take. All four comparisons failed the photographic check. The fourth improved orbital shading and lid coverage while losing part of the irregular temple silhouette. Keep the retained recipe, render, source pin and losing examples. Compare against the actual saved image before changing the source. A recipe alone cannot reproduce an older renderer.

The alternate camera exposes a gap between lid and cheek shading, simplified ear and jaw profiles, angular alar edges and a stiff lip border. The closer camera exposes repetitive groom flow and fine grain. The measured distances and preserved anchors give geometric context only. The diagnostic camera and the subsequent nose-tip isolation correction have no independent photographic verdict.

**Next implementation.** Start with the orbital rim on both identities. Use a deformable transition band between the face and the upper and lower lids, with shared boundary positions, tangent and pigment continuity. Preserve the named lid chart, blink contact and clearance through the entire pose interval. Reject detached edges, exposed backing geometry or unstable correspondence. Check the ear and alar silhouette in the same oblique light. Separate sampling noise from pore detail with a paired sample sweep before altering pigment. Keep the groom and knit baselines fixed while testing the face. Reopen the prior character to check isolation. Only then request blind close and full-shot review of the same bake. Keep the alternate view, second identity, motion, human review and installed-route checks open until exercised.

### Portrait-04 continuous orbital skin

Version 2 offers `orbitalSkin: "continuous"` for a full portrait build. The face shares vertices with its orbital loops. The narrow lid chart shares positions and sample times with that boundary. A recessed socket closes the volume behind the eye. The existing wet line, optical covers and named coordinates remain separate editable parts. The contour control `softTissue` shapes the nasal root through the cheeks to the chin. Leave both controls at their defaults for older recipes.

Run `node --test test/humans-orbit.test.mjs` from source. The regression covers both identities, including the outer corner that previously folded on a downward glance. Check signed triangle area along the entire interpolated interval, closure gap, identical wet-margin samples, volume and preserved named anchors. These fixtures cannot establish arbitrary pose collision safety. Reconfirm byte identity on the old records with pinned sources.

The three full-frame comparisons preferred successive revisions. An independent close comparison preferred the third over the starting portrait. Every comparison judged both sides synthetic. A cleaner single-interface optical experiment lost the detail comparison and was removed. Higher sample counts alone left the glassy gaze intact. The engine still approximates the cornea using thin dielectric covers.

**Next test.** Measure the angular response of the ocular surface with known light directions. Isolate illumination, tear geometry and iris shading in separate renders. Keep physically moving reflections and distinguish them from stochastic sparkle with matched-light repeats. Retain actual detail under oblique illumination. Verify at native full and close framing, then test a second identity in motion. Parallel hair bands and waxy skin remain unresolved. A preferred pair cannot close photographic acceptance.

### Portrait-05 skin, eyes and loose hair

Use the Portrait-04 baseline. Lock identity, pose, gaze, expression, lighting direction, camera, shutter and grade. Run the character response and orbital tests on both identities. From the pinned offline interpreter run `test/optical_sampling.py` and `tools/offline/daylight.py`. Preserve the original production and compare against the preferred full shot and preferred closer camera separately.

- Eye surfaces expose `ocularDetail` with `eyeResponse`. A foreground optical region can request additional independent rays. Inspect the seed, image coordinates, sample count, trace and raw hashes per shutter sample. The base remains 128 samples in this study. The extra work is capped at a third of the base primary rays. This still uses the thin dielectric approximation.
- The Workshop humanoid can concentrate part of its room light into one physical pane. `dermalDetail` varies cheek, nose and forehead response. Check isolated bright impulses separately from connected highlights. In two fixed close-up pupil windows, median absolute linear-channel-mean residual against eight neighbours decreased from 0.01705 and 0.02297 to 0.00501 and 0.00737 in the isolated sampling trial. This measures local variation. It cannot establish artistic quality.
- `lockVariation` separates strands and adjusts root coverage and the tied knot. The first revision exposed scalp at the part. The frontal hairline now has a minimum loft check. `hairWind` drives a two-second signed gust on the loose temple tracks only. Check pinned roots and tip positions in head coordinates. The solver uses 120 steps per second with 50 ms samples and existing motion keys.
- Five guided proposals and nine blinded comparisons used Astra via the signed-in guest SDK and the source director. Foundry traced locally. The full-shot choices were baseline, revision two, revision three, revision three, revision five. The closer camera preferred each successive version beginning with two. The fourth iteration exposed the need to keep separate camera comparisons. The fifth combined clearer reflections with lower cheek sparkle and overlapping knot guides. It reopened with identical evidence without another model call.

**Acceptance remains open.** All nine comparisons failed the photographic test. Repeated lighting and finish changes leave the same underlying eyelid shelf, lip border, nostril planes and grouped hair. Next isolate the visible lid cross-section and contact with the rotating eye, compare it with the same identity from an oblique angle, and verify the closed surface during blinks. Inspect spatial relief on the cheek against a neutral light sweep and the full hair silhouette during a turn. Keep the fifth revision as the baseline. Preserve these negatives in any independent human or installed review.

### Portrait-06 eyelids, nasal form, lips and strand dynamics

Preserve the Portrait-05 master, expression, gaze target, shot, grade and light
direction. Measure both lid margins during a sideways glance. At blink closure
check that the same seam is reached from either direction. Keep nose controls
off the lip contact curve. For hair, change the gust only and compare an
identical shutter sample, including the root, camera, face and iris. Replay
backward and resume from saved state.

Five guided revisions used the source director, live guest SDK and native host
tracer. At each step the reviewer saw an unordered pair at the original camera
and a separate matched pair at 2.15×. The third and fifth revisions won at
both distances. The fourth tied at the original camera and lost at close range.
The fifth retained all 21 facial bindings, reopened without a new SDK turn and
improved apparent iris alignment. The rehearsed target stayed fixed. A regression
caught nose displacement reaching the mouth. It now fades out before the seal.

None of the ten comparisons produced a photographic pass. The remaining issues
include eye reflections, overly smooth cheek shading, a distinct lip boundary
and repeating sweeps of hair. A larger aperture change improved iris exposure
after material adjustments alone stalled. The two existing procedural head
profiles and their skin maps still lack independently measured regional shape,
surface response and follicle distributions. Keep H1, H3, H4, H5 and H11 open.
Do not infer generalization or installed-app parity from this one identity.

The native hair solver uses independent reduced chains with fixed roots, bound
tips where tied, bend and length constraints, head-local wind, gravity and
rotational inertia. Approximate contact volumes and sampled neighboring points
can miss collisions. Review the offline curves and baked temple guides separately
from the static scalp proxies in other viewers. See the
character controls in `modeling/character/README.md`.

### Portrait-07 measured reconstruction

The character recipe owns neutral measurements. Workshop advertises
`referenceFit`, `skinSample`, `skinTransport` and `follicleFit`. Keep the
inputs and solve from the original recipe on each bake. The optional
head-local depth samples are only available in the local character API.
Refuse unknown landmarks, large residuals, unbound optical media and
incomplete sample selections. Do not provide personal data to the SDK.

The coupled trial preserves the previous character, original shot, expression,
gaze, light direction, timing, grade and 2.15× inspection camera. Compare
against the retained result for *each* distance. Keep the measurement report
separate from the blinded photographic decision. Check both grooms, old
archive hashes, reopened settings, output anchors and native transport in
`test/humans-measured.test.mjs` and the replay study. Do not present the
synthetic 2 mm cheek fixture as a scanned portrait.

Review the input assumptions in `modeling/character/README.md`. One
anthropometric cohort supplies sparse dimensions, not a full head surface.
The single effective interior uses measured arm coefficients with a
modeled pigmented outer layer. Shaft diameters and group distributions
use regional measurements on a reduced population of guides. Dedicated
iris and pupil materials assume a separate optical shell. A matched
alternate-integrator trial failed to reduce bright outliers and was discarded.

Five guided portrait revisions and ten blinded comparisons using the signed-in
Sandbox SDK preferred revision three at the original distance and five at
inspection distance. None cleared photographic review. Bright outliers on
the close skin probes fell from 86 to 2 in 20,016 pixels. Retained and
rejected comparisons both reopened without new calls. This is a source
study with a host renderer and a guest reviewer. No installed UI claim.

### Portrait-08 registered scan

Use a separately licensed adult head and co-registered maps as a control.
Keep raw assets and likeness out of distribution. Check attribution, source
hashes, topology, texture orientation, relighting and off-axis appearance.
The scan is a new subject. Preserve the earlier winners. Attribute what
came from capture separately from procedural work. No generative identity,
animation or hair acceptance from a static scan.

The study used *Infinite, 3D Head Scan* by Lee Perry-Smith via the
Three.js distribution
<https://github.com/mrdoob/three.js/tree/4ce9a10145779c844d6c25c65c9c02a2e5fb81ea/examples/models/gltf/LeePerrySmith>
under CC BY 3.0 <https://creativecommons.org/licenses/by/3.0/>. The local
adapter converts vertical texture coordinates, estimates staging scale,
interpolates the capture, maps color, relief and specular response, adds
individual fibers and relights the result. The optical prior remains a
separate sample. No subject-specific absorption measurement was available.

After rejection of the vertically mirrored registration, six directed
revisions were compared blind with the then-retained frame. Three reverse
comparisons used an identical scene at a second angle and light against
the original baseline. Revision six won against five and against baseline
from the reverse camera. Both judges still saw synthetic cues. All nine
comparisons failed photographic review. Resolve ear topology and light
transmission, grain across regions and lash spacing. Neither the 3D guide
placement nor the design of regional fields was autonomous. The source
study uses the signed-in guest SDK, host renderer and source director.
The installed product has no capture importer from this study.

### Portrait-09 regional transport and scan detail

Keep the licensed Portrait-08 capture and its registration. The control
keeps the film bytes and 192-sample shot fixed and changes only regional
transport. At least two levels of mean RGB change occurred at 2,114 ear,
2,400 cheek and 1,299 eyelid pixels. None changed in the 16,200-pixel
background sample. These differences confirm that the field affects the
render. They include sampling variance and cannot measure likeness.

The offline bridge samples smooth local scattering and absorption
multipliers on a posed grid, with an optional UV map for entry into
the medium. The regions and scale are estimates. Legacy settings keep
their uniform medium. The volume path currently requires a rigid mesh.
The geometry pass uses local millimetres and shared displacements along
UV seams. The first attempt stopped on a triangle inversion. Replaying
the existing author decision with local sliver protection preserved the
surface. Fold profiles can share landmarks between shape and UV relief.

The earlier closed-lid groom sent nine lash tips more than four pixels
upward in the near-eye region at the reverse camera. Rooting in the
displaced mesh and separating contact from shaft direction reduced
that count to zero. This projection check cannot establish realism or
rule out every contact defect. Guides, anatomical landmarks and optical
fields were manually placed. Astra selected controls and judged rendered
pairs in separate signed-in guest sessions. The host ran the source
director and native renderer. No installed import path was exercised.

Eight proposed revisions yielded two front-view promotions, two ties
and four losses. The first clear front winner lost against the old
baseline in reverse. Revision five won in front against that winner and
in reverse against the old baseline. Retain it. The denser 768-sample
revision lost in front but won in reverse. The eighth transferred scan
heights to the mesh, with residual shading and seam reconciliation.
A failed triangle check halved the added anatomical field on replay.
It changed 28,616 original vertices by more than 0.01 mm at estimated
scale, tied from the front and won in reverse against revision five.
The original view governs retention. No single pair establishes
which parameter caused a preference. The opposite view also changes
the lighting. None of the thirteen comparisons passed as photographic.

For the next trial, register higher-detail inner-ear and closed-eye
references for this subject. Check the inner ear silhouette, lid margin
thickness, hair direction and regional stubble spacing against those
observations. A high sampling rate cannot replace missing reference
geometry. Keep the existing comparison and both camera controls.

### Portrait-10 local reconstruction and registered growth

Use the Portrait-09 contact winner as the unchanged control at both
cameras. Refine ears, eyelids and lips with shared edge splits, transition
triangles and the registered displacement residual. Check orientation,
UV agreement and closure after sculpting. Check tangent orientation and
handedness separately. The head grew from 282,944 to 722,512 triangles
in the last two variants. Median local edge lengths roughly halved in
those three regions. Forehead edge length stayed within one percent.
More samples cannot recover anatomy absent from the capture.

The extra color source is the same Infinite scan prepared by Morgan
McGuire and Guedis Cardenas, with adaptation by Keijiro Takahashi.
See the source credits and CC BY 3.0 terms at
<https://github.com/keijiro/InfiniteScan/blob/150b6c46ebb6a011b93ed2e0fee9b612df78281b/Assets/InfiniteScan/License.txt>.
The study sampled 4K fine contrast and used a 2K color bake. The relative
squared registration error was 0.00545. Both digests are pinned locally.
No scan, render or likeness is included in the package.

Count roots near a stricter green-channel dark mark on the original
color map, within an estimated 0.18 mm. For the face, 313 of 7,787
control roots and 2,836 of 3,953 retained roots met the diagnostic.
On the shaved scalp only 92 of 3,674 retained roots did. The diagnostic
reuses the capture, so it measures registration with a proxy. It cannot
establish real follicle locations. Revision seven redistributed
closed-lid roots using registered contrast along hand-placed guides.

For revision eight every 2 by 2 source average matched the approved
specular proxy. The lobe map now survives as 1,024 samples per
side on closed, texture-mapped skin. The previous path averaged the
chart to 512 and repeated this limit at the native texture writer.
Other surfaces keep the old limit. The physical scale, follicle
positions and skin optical parameters remain estimated. Two thin
areas near the tragus needed reduced displacement. Local attenuation
allowed the rest of the cartilage to keep its proposed strength.

The signed-in guest supplied Astra proposals and blind judgments.
The host ran the source director and CUDA renderer. Each camera used
1,280 by 720 pixels, 384 samples per pixel and a separate review.
The second camera reopened the same geometry and changed the light.
The front result controls retention. The reverse comparison is recorded
independently. Region masks and landmark placement were directed by
hand. This exercise did not update the installed application.

Revisions two, five and six won both comparisons. Seven won the
front comparison only and was retained. Eight tied at both angles.
None of the sixteen comparisons classified the candidate as photographic.
Comparing seven and eight in the original camera, the 95th percentile
of the largest absolute channel difference was 4 of 255 on the forehead
and scalp, 19 on the ear and zero on the sampled background. The test
changed multiple controls and includes sampling variance. It cannot
attribute the effect to one map. The remaining gaps are spatial skin
response, ear occlusion and closed-lid and lash variation. Seek matching
macro and cross-lit reference views before interpreting additional
procedural variation as measured detail.

### Portrait-14 refractive eyes and scalp

The source study kept the same adult scan and credits as Portrait-12.
It used the retained Portrait-13 fringe setup as a control at two fixed
camera positions. Each UHD frame was traced at 3840 × 2160, 48 samples
per pixel, with additional local samples on the new optical surfaces.
A native frame has about 7.44 pixels/mm at the eye in this shot. A
68 micrometre strand is still only about half a pixel across.

The optional cornea and aqueous volumes use dielectric boundaries with
outward normals and a recessed iris. A scalar transport probe exercises
both surface laws. The geometry is schematic, with no individual
corneal topography, spectral dispersion or accommodation measurements.

The registered skin region keeps its continuous scattering surface.
A UV mask replaces the baked hair colour with estimated scalp albedo.
A fitted envelope constrains root geometry independently of the colour
boundary and the coverage used to grow new strands. A layer-off render
tests the residual scan, including contamination along the forehead.
The opt-in retry in scan-fit.mjs measures excess radius only in the
fully registered region and retries from the original within the caller's
allowance. This diagnostic cannot certify strand visibility or realism.

The guest model directed edits and compared pairs. The host selected
techniques, fitted this subject, rendered and coordinated second views.
The retry was verified separately by replay of the last registration.
The source experiment does not provide unattended end-to-end capture
or an installed desktop workflow. The original assets remain separate.

### Portrait-13 independent eyes and hair

The experimental source entry point in
`modeling/character/scan-anatomy.mjs` fits either region or both
to an approved closed capture. The source usage notes in
`modeling/character/README.md` describe the eye measurements,
scalp registration, units and save contract. Registration remains
manual. The neutral head needs a sidecar for strand curves and optical
roles. A proxy model alone cannot reproduce the offline render.

We reused the licensed subject and sources credited under Portrait-12.
The study added two local levels of detail at the eyelids and fitted
separate optical surfaces to the original gaze estimate. Root placement
and hair flow remain procedural. The photographed scan still contains
clumps, occluded areas and highlights. Real follicle coordinates, skin
polarization measurements and a bare scalp are unavailable.

At the same framing, the earlier 720p shot gives 2.48 pixels/mm at
one eye. A new 1080p render gives 3.72. A typical 68 micrometre shaft
is still only about a quarter pixel wide. A separate close lens
inspection exposed aliasing and the transition into the scan. It was
excluded from the paired votes.

The host used Foundry CUDA and the local director. The guest used
Astra for controlled revisions and randomized visual comparisons.
The study used the individual functions with fitting scripts. The
convenience entry point was exercised separately on the real capture
and a closed fixture. No packaged integration or automatic registration
has been shown. A GPU illegal address occurred on two scenes. Local
recovery reused the saved proposals. The initial 384 versus 192 sample
comparison is exploratory. Later comparisons match the base sample
count at 192 with optional extra optical sampling.

### Portrait-12 calibrated photographs

In an external study we used one adult from Digital Reality Lab's
HSRD-100 <https://huggingface.co/datasets/digitalrealitylab/HSRD-100>
under CC BY 4.0 <https://creativecommons.org/licenses/by/4.0/>.
The HSR0040-Body-004 head and jacket were cropped, remeshed, textured
from calibrated cameras, groomed and relit. Original assets and
derived portraits stay outside the package.

We checked 112 photo and XMP pairs. The OBJ and rig needed a
coordinate alignment. We fit four cameras against the provider mesh.
Of five other cameras, four had 38 matches within five pixels, including
32 unique sites counted per view. The fifth yielded one such match.
This tests registration on a subset. The scan's diffuse atlas may
already include these views. This is not independent reconstruction
ground truth. The study did not run the synthetic sparse adapter on
unqualified measurements.

The standalone study used actual render geometry, projected textures,
strand curves, and regional surface response. The artist supplied new
controls between rounds. The signed-in guest SDK selected parameter
edits and reviewed pairs with randomized order. The local experiment
required a win at both camera angles for retention. Its primary-view
director receipt remains intact even when the other angle disagreed.

The NIST reflectance dataset <https://catalog.data.gov/dataset/reference-data-set-of-human-skin-reflectance>
was inspected separately. Nadia El Kadi's regional trichoscopy table <https://data.mendeley.com/datasets/6tty57wpvg/1>,
Table 3, 2026, CC BY 4.0, informed a density prior. It describes a
different population. The subject lacks measured reflectance, direct
follicle locations and independent strand geometry. Keep those checks
open. The study qualifies neither the installed editor nor autonomous
data acquisition.

### Portrait-11 sparse calibrated reconstruction

The local adapter accepts independently pinned master bytes, an
undistorted camera rig, pre-matched tracks and registered pixel buffers.
See `modeling/character/README.md` for conventions. Intersect viewing
rays and reserve one camera for reprojection. Check the delivered
surface after local smoothing. Reject occlusion, invalid baselines,
out-of-bounds data, duplicated cameras, unregistered data and inconsistent
skin or root masks. This is sparse normal displacement on a registered
mesh. It does not solve unknown camera parameters or match raw photos.

A synthetic two-camera fit recovered a 0.4 mm change with a third
validation camera. A separate fixture passed calibrated 16-bit pixel
buffers, rejected altered bytes and ignored conflicting inline claims.
The 48 landmark projections on the licensed head used virtual cameras.
Their agreement tests numerical consistency only. The live head study
has no original calibrated camera set, paired lighting measurements or
annotated follicles. Never identify the live fallback as measured.

Use a bounded texture to mix two specular strengths on the outer skin
layer. Preserve the original single strength without a map. Keep lobe
width and tissue entry separate. Directional contrast at the scale of
a fine streak guides short shafts. The shaft profile can change width
and length independently of the embedded root. These estimates cannot
determine the subject's actual skin optics or hair anatomy. The source
remains the same licensed scan credited in Portrait-08 and Portrait-10.

### Portrait-15 regional reconstruction

Use an approved scan and an independently pinned file of registered positions
and unit normals. After scalp and orbital assembly, subdivide only the chosen
regions, respecting shared edges across texture charts. Fit along local normals
using nearby compatible observations. Limit displacement by the caller's
authority and the thinnest incident triangle. Check the fit on every fourth
unique observation withheld from the solver. All regions must improve with
sufficient coverage. The numerical check measures average absolute offset
at supported sites using the same scan. It cannot establish likeness, recover
missing anatomy or replace a visual review.

A two-camera native UHD study reduced the two ear regions' mean offsets from
0.200 to 0.169 mm and 0.188 to 0.161 mm on the assembled portrait. All 92,191
original positions outside those regions were unchanged. A blind detail review
tied and neither view passed. Keep the prior portrait. Check the matching
surface colors at chart seams before spending another geometry iteration.
The seam audit reports locations and sampled differences, including no-data
cases. It does not authorize repainting a texture. Registration, reference
selection and initiating that review were supervised. No installed qualification.

### Portrait-16 surface color

The previous ear geometry candidate tied at native pixel size. The next
experiment held geometry, material response, hair, cameras and lighting
fixed and changed registered skin color alone. The first candidate reduced
the conspicuous stripe. The second used a separately registered area
including the lower fold and gentler correction, starting from the same
source. Two randomized signed-in detail reviews preferred the successive
changes. Neither candidate passed as a photograph.

In the second registration the edited side's sampled median RGB distance
fell from 15.10 to 8.47 and its peak fell from 131.06 to 56.05. The other
side was restored. An independent triangle versus bilinear footprint check
found no changed texel shared with any of 182,307 protected triangles.
These figures cover the study mesh and atlas, not all faces or all cameras.

Keep the notch and lower fold definition open. Check measured roughness
and cartilage detail with an alternate angle before attributing these
defects to the color map. A smoother surface can hide authentic anatomy.
The source study required a registered scan, supervised region selection
and a separate review. See the registered repair controls in `modeling/character/README.md` in the source checkout.

### Portrait-17 contact and pigment

Keep the previous portrait, previous profile, and the original atlas for
each candidate. The source study evaluates changes to a registered scan
of one adult. It uses the Foundry offline tracer at 3840 × 2160, 48 samples
per pixel and twelve bounces. A supervised source harness supplies matched
cameras and local proposals. The Syncore director records independent,
randomized image comparisons from the signed-in reviewer. The installed
app did not select the regions, generate the alternatives or run these
trials autonomously.

The initial tone adjustment and a second variant allowing registered
shared texture footprints both won their successive ear comparisons.
The latter reduced the profiled ear's median sample distance to its skin
reference from 53.99 to 33.30 in RGB code units relative to the untreated
source. This measure describes the atlas and cannot establish actual skin
reflectance. A separate polygon clipping check of 176,529 protected
triangles found no touched texture samples outside the authorized tissue.
The combined front view with the original eyes also won with low confidence.

A third registration moved the correction toward the lobe within the
same authorized envelope and passed the same protection check. The
reviewer preferred its profile with high confidence while flagging a
residual warm patch. Its coverage differs from the second registration.
Compare on a fixed set of 12,949 projected horizontal neighbor pairs
in the lower fold. The 99th percentile RGB difference in the sampled
texture was 56.09 for the previous profile, 46.13 for the second repair
and 35.46 for the third. The 95th percentile increased from 19.03
to 22.24 between the previous profile and the third repair. Agreement
did not improve uniformly. These are projected atlas estimates.
The last full-frame comparison tied. Keep the second repair for the
front portrait and the third as a separately reviewed profile study.

Both eye trials lost to the original at native crop resolution. A clear
meniscus and a second variant with underlying tissue each produced a
dark outline. The new opt-in intersection solver sampled 324 junctions
across the two eyes. The maximum absolute axial residual was below 0.001 mm
relative to the analytic surface in this model. This is a numerical
fit, with no measured anatomical ground truth. Replaying the saved
controls reproduced the geometry, materials and optical settings.
Retain the original eyes. Keep the experimental treatment opt-in.

A warm area above the lobe remains visible. No photographic qualification. Investigate the separate
contributions of iris structure, tear reflection and eyelid shading
before retrying. The skin, hair and clothing also need further work.

## Implementation assignments

Each section supplies the first failing fixture, the production path, the integration boundary and a concrete exit. All twelve gates still apply.

### H1 · Anatomical foundation and persistent identity

**A · 6–10 person-weeks.** Start from the character controls in `modeling/character/README.md`, `modeling/character/anatomy.mjs`, `surface.mjs` and `index.mjs` in that directory. Supply H2–H7 with a versioned identity fixture.

1. Freeze a neutral clothed adult, face profile, skull landmarks, jaw pivot, lip margins, canthi, eye centers, scalp, shoulder anchors and joint axes. Record uncertainty and scale. Map authoring millimetres to scene metres exactly once. Store reference pose, handedness, UV convention and correspondence version.
2. Define an editable master with immutable identity ID, stable part IDs, revisions, morph basis, protected regions, surface bindings, rig and groom references. Separate identity, expression, clothing, shot and renderer controls. Ensure a shared asset can be edited on one actor without mutating another.
3. Add anatomically constrained regional sculpting and subdivision. Preserve edge flow around mouth and eyelids, continuous surface normals, paired landmarks and intended asymmetry. Use seam checks and calibrated profile overlays before accepting new topology. Migrate the two existing profiles without rewriting original masters.
4. Exercise two independently authored proportions, save, reorder components, switch detail and reopen. Challenge duplicate IDs, changed topology, inverted faces, wrong units and missing correspondences. Reject unsafe remapping. Report deviations from declared anchors and exact untouched-region hashes.

**Exit probe.** Edit lip fullness on actor A. Inspect neutral, smile and profile before and after. Actor B, A's eyes and both clocks survive. A stale edit based on the old topology fails without aliasing another region. Repeat on a third unseen identity during H11.

### H2 · Facial rig, correctives and speech

**D · 6–10 person-weeks.** Consume H1 anchors. Extend `modeling/character/performance.mjs`, `anatomy.mjs` and [rigging](RIGGING.md). Feed H4 lid response and H7 timed controls.

1. Capture lips sealed, jaw relaxed, smile, purse, blink, asymmetric squint and combined movements. Include difficult transitions such as a closed-lip consonant within a smile. Freeze samples before, during and after contact.
2. Bind jaw, cheeks, lip roll, corners, brow and eyelids to explicit semantic channels. Model the upper bow, lower cushion, inside of the mouth and occlusion by teeth where exposed. Preserve thickness through seal and release. Establish a shared deformation field across skin boundaries.
3. Add nonlinear corrective shapes for interacting channels, resolve conflicts deterministically and expose per-region controls to the editor. Support time-aligned visemes, anticipatory blending and pauses. An explicit silent shot must remain silent.
4. Test closures, asymmetric speech, opposing modifiers, incompatible shapes and in-between overshoot. Check both projected gaps and signed distances in profile, including when the camera cannot see the mouth. Record any speech timing or coverage the backend cannot represent.

**Exit probe.** A held-out phoneme sequence survives an expression change and retiming. Detect a seeded one-frame split in the lip seal. A natural local correction preserves identity, eye direction, audio clock and unaffected expressions.

### H3 · Skin and light transport

**B · 4–6 person-weeks.** Begin with planar and curved swatches. Bind H1 UVs and H2 expression channels through `modeling/character/materials.mjs`, `paint.mjs`, `tools/offline/surfaces.py`, `bridge.py` and `film-plan.mjs`.

1. Freeze neutral, oblique and backlit poses. Save raw linear, neutral display and final graded views. Repeat the same shot with independent seeds and higher sampling. Separate fixed texture, geometry, temporal shimmer and stochastic variance before choosing an edit.
2. Author calibrated skin regions for undertone, capillary color, freckles, pore scale, oil, lip moisture and local redness. Separate pigmentation from roughness, fine normals, cavity and displacement. Validate UV orientation, color space, physical scale, mask coverage, seams and changed topology.
3. Support scale-aware subsurface response and two controllable specular lobes with energy checks. Drive compression, stretching and localized blood-flow appearance from expression weights. Preserve variation across complexions and ages. Compare native transport with interactive approximations under the same lighting.
4. Record per-region variance, edge preservation and visible effect, including glancing angles. A face-wide blur, changed exposure or hidden highlight cannot close a material defect. Reject swapped maps, duplicated color conversion and a skin volume assigned to an open sheet.

**Exit probe.** Resolve a cheek artifact while retaining lip texture, eyelid edges and intentional skin variation through a turn. Reopen and relight. Show separately whether an improvement came from sampling, the material or the geometry.

### H4 · Eyes and gaze

**B · 3–5 person-weeks.** Use H1 eye centers, H2 blink and H3 light definitions. Extend `modeling/character/eyes.mjs`, `materials.mjs`, `performance.mjs` and the sampled orbit fixtures.

1. Define cornea, sclera, iris depth, pupil, lid margin, tear line and inner corners. Give both eyes one shared world target and independent rotations. Preserve the target through head motion. Bound pupil response and lid follow.
2. Track closure and sliding contact throughout a blink and glance. Probe raised cheeks, profile view, extreme but supported directions and subframes. Reject globe intersections, disconnected tear edges, incomplete closures and cross-eyed fixation.
3. Relight with a moved area source. Check that corneal highlights move with the light and camera and that lid shadow and iris depth persist. Add a control with a painted highlight and one eye aimed at the wrong target.

**Exit probe.** The watcher can distinguish a shared glance from drift in frontal and three-quarter playback. A gaze edit changes neither skull nor garment. A hidden eye remains unobserved until inspected from another angle.

### H5 · Strand grooming and movement

**C · 5–8 person-weeks.** Start on an isolated scalp patch. Bind H1 scalp coordinates and H2 face motion using `modeling/character/groom.mjs`, `surface.mjs` and the native curve path.

1. Separate guide curves, growth fields, density, root binding, parting, clumping, curl, taper, pigment, fiber response and flyaways. Support scalp, brows, lashes and facial hair with region-specific constraints. Preserve intentional bald areas.
2. Generate child strands deterministically in local surface coordinates. Keep guide IDs stable through local edits and detail changes. Record approximations for mesh fallback. Prevent visible density loss during close-ups or transitions.
3. Add inertia, damping, airflow and contact with forehead, eyes, shoulders and clothing. Exercise stillness, a head turn and wind reversal. Check detached roots, repeated clumps, excessive penetration, flicker and a moving highlight across fibers.

**Exit probe.** Alter one lock and reopen. Neighboring roots and expression stay fixed. A second hair type retains its intended silhouette through motion. Reject a floating root and diagnose visible clustering at delivery distance.

### H6 · Body, weight and garments

**C with D · 6–10 person-weeks.** Bind H1 body and H5 collision surfaces. Extend the controls in `modeling/performance/README.md`, `modeling/performance/motion.mjs`, `props.mjs`, `tailor.mjs`, `measure.mjs` and `projected.mjs`. Reuse [dynamics](DYNAMICS.md).

1. Measure bone axes, joint limits, planted feet, reach, center of mass and support transitions. Couple shoulder girdle, muscle volume, elbow, wrist, palm and opposing thumb to exertion. Distinguish measured force, simulated load and kinematic response in the result.
2. Bind garment panels, seams, pins, fabric properties, thickness and collision layers. Add gravity, bending, friction and recovery. Freeze the solver configuration and cache identity. Invalidate caches after shape, timebase or collider edits.
3. Compare unloaded and loaded lifts on the same action clock. Sample approach, grip, lift, transfer, landing, release and recovery. Measure pad separation, slide, drift, self-contact, ground support, garment clearance and visual effort. Keep both wide and hand views.
4. Inject a rigid loaded clone with perfect contact, a sliding foot, an intersecting sleeve and a one-frame prop jump. Capture a second object and a different body proportion. Distinguish pre-occlusion projection from actual visible evidence.

**Exit probe.** An independently judged performance communicates the load at normal speed while fingers and clothing hold up in close view. Export and restart preserve contact timing and avoid a second simulation when its inputs match.

### H7 · Performance capture and animation

**D · 5–8 person-weeks.** Join H2, H4, H5 and H6 through [motion](MOTION.md), [production](PRODUCTION.md), `src/rig.ts` and `src/motion-check.ts`. Start with a synthetic timed capture before acquiring authorized performance data.

1. Specify a capture adapter for body, facial and speech tracks. Include units, source topology, rest orientation, confidence, timestamp convention, frame rate, dropped intervals, consent and retention. Reject unknown timebases and unauthorized recordings.
2. Retarget to a second identity without leaking its proportions into the first. Blend hand-authored keys, capture, procedural gaze, visemes and secondary motion with explicit priorities. Preserve root motion and deliberate pauses. Flag gaps that cannot be reconstructed.
3. Inspect and edit a single beat. Retain raw channels, editable correction layers and baked output separately. Re-evaluate contacts after retiming. Verify cuts, shutter, interpolation and audio synchronization using decoded playback.

**Exit probe.** Transfer a turn, line of dialogue and prop gesture across two identities. A seeded dropped interval or out-of-sync closure is caught, explained and repaired without duplicating unaffected tracks. Synthetic streams alone cannot qualify real capture.

### H8 · Detail, rendering and resource control

**E with B and C · 4–6 person-weeks.** Measure early. Qualify after H1–H7 using [offline rendering](OFFLINE.md), [passes](PASSES.md), `tools/offline/film-plan.mjs` and `viewer/cinema.mjs`.

1. Establish matched close, medium, wide and moving shots. Record resolution, samples, seeds, renderer and hardware, cold and warm timing, frame latency distribution, peak resident memory, GPU memory, disk, cache hits and cost per accepted second. Mark unavailable counters unknown.
2. Separate the editable master from display, animation, simulation and export derivatives. Select geometry, texture, deformation and strand detail by projected error with hysteresis. Bake fine detail where justified. Preserve silhouettes, lip seals, highlights and landmarks through transitions.
3. Cache by exact source, dependencies, lighting, camera, sampling and runtime. Invalidate only affected derivatives. Exercise CPU fallback, explicit backend refusal, resource pressure, cancellation, interrupted frames and resume. Report reductions and visual losses together.
4. Set budgets from the target device and agreed shot before comparisons. Preserve user limits. A faster build that drops a required effect or silently reduces quality fails.

**Exit probe.** Scrub through a near-to-far-to-near camera move and an export. No visible pop, missing hair, changed timing or damaged master. Replay a verified identical request locally without an extra paid call.

### H9 · Creative SDK and agent access

**E · 4–7 person-weeks.** Start with H1. Extend `tools/workshop/organic.mjs`, `tools/organic/direct.mjs`, `host.mjs`, `session.mjs`, `correction.mjs`, `evidence.mjs` and `blind.mjs`. Use one capability registry. Keep provider credentials and spend decisions outside Foundry.

For each operation publish its ID, version, owner, target kinds, precise units and range, defaults, dependencies, protected scope, resource estimate, required grant, preview differences, failure reasons, undo semantics and examples. Discovery must reflect the installed backend, memory policy and current permissions. Distinguish unavailable, unsupported, disabled, awaiting approval and ready.

| Agent intent | Coarse operation | Precise operation and evidence |
|---|---|---|
| Design a character | Author an identity from an approved brief | Inspect anchors, sculpt a region, compare neutral and posed siblings |
| Change appearance | Specify a skin or grooming direction | Edit one map or guide region, relight, inspect the unchanged regions |
| Direct a performance | Specify actions and emotional beats | Set a gaze target, corrective channel or time interval, scrub keys and subframes |
| Stage the shot | Choose camera, light and quality | Request matched close-ups, masks and alternate angles without replacing the approved shot |
| Repair a defect | Propose one testable change | Check exact target, measure image effect, preview, compare, branch, revert or retain |
| Deliver | Export and reopen | Read supported formats, loss report, frame digests, dependencies, permission and usage receipts |

**Proposed edit envelope.** Map this illustrative data into the existing typed operation and host locks. It is neither a current API call nor an authorization source.

```json
{
  "operation": "character.region.edit",
  "version": 1,
  "master": "actor-A",
  "baseRevision": 7,
  "target": "mouth.upper",
  "field": "roll",
  "unit": "mm",
  "expected": 0.2,
  "value": 0.4,
  "preserve": ["eyeCenters", "jawPivot", "clipClock"],
  "observation": "review-17/frame-14/mouth"
}
```

Bind trusted permissions, identity, source digest, policy, evidence, original brief and stage outside the agent payload. Validate expected values, finite ranges, target uniqueness and topology. Author a copy and verify actual changed regions against the permission scope. Keep the existing material, placement and motion variants readable. Reject unsupported cross-region edits and unapproved host operations.

**Exit probe.** A fresh unhinted request reaches the right operation. Capture discovery, arguments, evaluated diff, evidence returned to the agent, failed alternative and cold replay. Disable one tool and verify truthful recovery. Never infer discovery from a prompt that names the technique.

### H10 · Installed integration and autonomous refinement

**E · 4–6 person-weeks.** Start with the H1/H9 slice. Syncore owns the original ask, open requirements, decisions, permissions, effort, model selection, resource accounting, interruptions and task status. Foundry owns the master, operations, evaluation, rendering and export. Reuse existing orchestration. Keep one record of which version the user approved.

1. In the consumer checkout read its instructions, status, change-assurance workflow and active Foundry film evidence ledger. Verify the checkout actually includes the organic director. Trace ordinary chat or Canvas action through task creation, discovery, admission, pinned host, render, independent review, save and cold reopen. Identify the first missing production edge before changing code.
2. Reuse stable task and requirement IDs across handoff and compaction. Preserve unanswered questions. Ask only where a missing decision would change the result or require authority. Let the agent choose a technique. Keep user-selected effort and authorized budgets separate from the capability list.
3. Store a proposed revision separately from the retained master. Show the user the confirmed result, current attempt, outstanding evidence, spend, rollback and exact pause reason in chat and Progress. Never announce an unreviewed draft as complete.
4. For each defect capture affected region, frame, severity, confidence, hypothesized cause, falsifying measurement, protected wins and the cheapest discriminating experiment. Test source, evaluation, visibility, shading, sampling and delivery in that order as appropriate. Request an alternate angle if the effect is occluded. Avoid repeated reviews of unchanged output.
5. Keep a successful correction on a branch. Combine compatible edits only from a verified common base. Rebuild and independently inspect the combination. Resolve competing edits explicitly. Preserve the previous best after regressions, scope violations or missing evidence.
6. Exercise pause, cancel, denied disclosure, revoked rights, interrupted dispatch, missing usage, crash after write, lost reviewer response and restart before promotion. Deduplicate by task, input revision, operation and settings. Replay completed receipts. Reconcile unknown usage before sending again. Continue unaffected local work.
7. Distinguish a developer invocation from the installed task. Verify actual controls and the installed host pin, not a seeded transition. Export using a supported delivery profile. [GLB](GLB.md) is a derivative with documented limits. Preserve editable source, rig, controls and explicit loss reporting even when an interchange target omits them.

**Exit probe.** In an authorized installed session, start from a new brief with no tool names. Observe Astra choose, inspect, repair and export. Pause after a confirmed authoring receipt, restart and finish the same task without repeating completed work. In a separate clean run require uninterrupted completion. Revoke a grant and prove offline reopening still works within policy while new restricted use is refused.

### H11 · Independent qualification and regression

**Independent reviewer coordinated by E · 3–5 person-weeks.** Prepare cases before implementation. Close only after H1–H10 have complete evidence. Follow [the existing qualification protocol](PHOTOGRAPHIC-IMPLEMENTATION.md#p6-and-p7--qualification-protocol). Freeze the professional floor at 80/100 and exceptional band at 85/100. Respect a higher agreed target. For a photographic claim require all eight checks resolved, an explicit realism pass, full motion playback and independent human screening. Keep optional polish separate from defects. A preferred still is insufficient.

| Criterion | Required question and witness |
|---|---|
| Intent | Does the finished performance express the approved brief and preserve required details and style? Compare against the original decisions. |
| Structure | Do proportions, contacts and anatomy hold through the movement? Inspect profile, neutral and adverse pose. |
| Surfaces | Do skin, eyes, hair and cloth retain plausible local variation? Check relighting and a close view. |
| Light | Are shadows, highlights, scatter and catchlights consistent with visible lighting? Move the source under locked exposure. |
| Cohesion | Does the character belong in the environment at the intended scale? Check ground, reflections and color response. |
| Action | Are gaze, emotion, dialogue, effort and timing legible at normal speed? Include wide presentation and details. |
| Continuity | Do identity, silhouette, features, materials and contacts survive cuts, resampling and detail switches? Decode the final movie. |
| Realism | Does the complete result hold up as photographed motion? Record a specific giveaway or an affirmative verdict. Evaluate deliberately stylized briefs against their stated intent separately. |

**Trial order.** Preserve the environment report, including unresolved forest, meadow and coastline results. Obtain the unseen environment independently. Then exercise two different portraits, an unloaded and loaded full-body transfer, an unfamiliar action, and a character in an unfamiliar environment. Include different ages, complexions, hair structures, garments, angles and lights, with authorized clothed adult subjects. Run a stylized control to catch unwanted realism enforcement.

**Blind protocol.** Separate author and reviewer context. Randomize retained, candidate and deliberately flawed control. Give the reviewer the approved brief and evidence, withholding scores, proposal history and which control was altered. Record the actual model family and runtime. Require the known flaw in its intended interval. Each finding needs frame or interval, region, observation, confidence and actionable remedy. Treat low confidence, missing playback, a missed negative or contradictory views as unresolved. Separate human, same-family model and independent-model decisions.

**Failure routing.** Send identity drift to H1, mouth contact to H2, noisy or waxy skin to H3, gaze to H4, repeated fiber shapes to H5, load and clothing to H6, timing to H7, detail or resource loss to H8, missing tools to H9 and lost state to H10. Add the failing example to regression coverage. Rerun the changed path plus affected adjacent shots. A different failing subject stays open even when the average rises.

## Reproduction and handoff

Use Node 22 or newer from a clean source checkout. Use the reviewed environment in [offline rendering](OFFLINE.md). Install dependencies only in a fresh checkout. Keep native jobs serial. The following commands are local regression entry points. Run the relevant group, inspect exit status and skips, then repeat through the actual installed consumer when authorized.

```powershell
node tools/humans-status.mjs
node --test test/humans-status.test.mjs test/distribution.test.mjs
# For a clean checkout only
npm ci --ignore-scripts
npm run build
if ($LASTEXITCODE) { throw "Build failed" }
# H1, H2, H3 and H4
node --test --test-concurrency=1 test/photographic-orbit.test.mjs test/photographic-portrait.test.mjs test/photographic-optics.test.mjs test/realism-humanoid-controls.test.mjs
# H5, H6 and H7
node --test --test-concurrency=1 test/realism-humanoid.test.mjs test/photographic-load.test.mjs test/photographic-projection.test.mjs test/photographic-performance.test.mjs test/rig.test.mjs
# H8 through H11
node --test --test-concurrency=1 test/realism-film.test.mjs test/organic-workshop.test.mjs test/organic-review.test.mjs test/photographic-correction.test.mjs
```

**Evidence per checkpoint.** Extend the [existing handoff format](PHOTOGRAPHIC-IMPLEMENTATION.md#assignment-rules). Keep raw material in the consumer's private evidence store. Hash the exact bytes of a saved manifest and enter that SHA-256 in the log. Include these fields so a different agent can verify the work.

- Assignment, gate IDs, owner, date, invariant, prior handoff digest, task and requirement IDs, next action and unresolved decisions.
- Repositories, exact source revisions, local diff digests, changed paths, runtime pin, installed build, dependencies, hardware and permission scope.
- Brief and asset references, calibrated units and tolerances with derivation, fixture versions, target IDs, base and candidate hashes, protected regions and actual edits.
- Exact reproductions and commands, pre-fix failure, assertions, results, skips, error logs, measured resource use and unavailable counters.
- Model and reviewer identities, SDK request IDs and usage receipts, pending operations, clock and camera locks, image and movie digests, eight verdicts and negative control results.
- Retained decision and reason, rollback location, independent sign-off, replay evidence and next experiment. Include only data relevant to the gate and state why other fields are absent.

**Checkpoint discipline.** One owner appends an event after a verified slice, a failure, a blocked dependency or a handoff. Preserve older rows. Use a comma-separated list of gate IDs with no spaces. Use `*` only to open or reopen a whole milestone. For example, append `| 2026-12-22 | H1 | G01,G04 | active | - | Reproduce stale remapping on actor B. |` with the actual date and task. States are `open`, `active`, `blocked` and `verified`. A verified event needs the digest of the reviewed manifest. A blocked event must say how to clear it. Never put private locations or provider data in this file.

When an edit invalidates earlier evidence, append an open event for every affected gate, including downstream integration and qualification. Reopen all twelve if impact is unknown. Retain earlier evidence for comparison. If the source or grant no longer matches, do not rely on the historical status. When merging concurrent logs, reconcile conflicting receipts and actions explicitly. The tracker replays rows in order. It checks structure and reports the latest action for each unresolved gate. It cannot authenticate receipts or authorize release. Missing progress is open by default.

## Anatomy integration A–H · 28 December 2026

This sequence extends H1–H11. It does not change their twelve evidence gates. Keep v53 immutable. First actor is the fictional adult shipwright. The second must have independently sourced proportions and grooming. Public sources contain only generic implementation and synthetic tests. Keep private captures, licensing receipts and fitted identities outside the package.

### A · identity, ownership and reuse (H1, H9, H11)

Freeze the original master, registration, source digests, units, axis, topology, stable surface sites and scale basis. Record code, coefficients, captures and asset rights independently. Unknown or research-only material stays private. Keep the authoritative record separate from editable proposals. Each specialist owns one namespace and submits a revision against the current record. Compose disjoint work on the same frozen base. Reject conflicting, out-of-date or rebound edits. Reopen from the source and compare exact fingerprints. Reproject sites only with explicit correspondence for topology changes. Test swapped master, altered calibration, malformed coordinates, missing permission, parallel edits and replay. A digest detects drift and does not establish permission by itself.

### B · provider articulation (H1, H2, H11)

Use GNM Head v4 with the exact published weight digest. Keep the original bind comparison. Recover joint transforms, gaze, dental and tongue regions, expression channels and editable keys. Separate canonical eye separation from subject measurements. Compare per-vertex positions to the upstream solver in neutral and posed views. Test wrong weights and animation reopening. Compare with MakeHuman from the same cameras. Do not imply a measured skull from a frontal reference.

### C · follicles (H5)

Bind roots by triangle and local weights. Separate grouped density, shaft caliber, curl, growth, pigment, weathering and style. Keep unrelated roots stable through changes. Account for scalp, eyebrows, eyelashes, beard and loose fibers separately. Verify a thick/sparse and thin/dense pair, silhouette, self-contact, gravity, wetting, wind, tie motion and root drift through motion and detail changes. Compare shading against cleared reference swatches. Store seed and evidence, never infer health or ancestry.

### D · skin (H3)

Use stable rest-space sites shared with C. Split estimated illumination from color. Store pigment, roughness, microrelief and expression fold response separately. Test relighting in both directions, pore stability and compression under motion. Compare unlit, clay and shaded crops. Audit sampled CIE and hemoglobin data independently of source notices. Hold redistribution pending provenance. No invented reflectance measurements.

### E · supporting tissue (H1, H2)

Preserve landmarks and distinguish observed points from estimated depth. Use local skull support, ear and nasal cartilage, fat and jaw-relative deformation with continuity across neck seams. Inspect side, underside, asymmetric smile and jaw opening. Measure inversion, silhouette error, contact and boundary drift. Withhold anatomical accuracy claims when held-out views are absent.

### F · eyes and mouth (H2, H4)

Coordinate lid motion with gaze and lash sites. Keep corneal reflections light-dependent. Author blink and lip compression with a jaw-relative oral boundary. Exercise complete blink, near gaze, bilabial closure, release and open mouth. Probe between keys for lid gaps, exposed tooth or tongue intersections and unstable corners. Retain neutral geometry and verify mouth interior separately before speech claims.

### G · body biomechanics (H6, H7)

Start from the existing vessel transfer. Record support, wrist, finger, shoulder, torso and shoe witnesses. Compare two proportions and distinct loads. Add breathing and pad contact, then test unsupported release, overhead reach, gait changes and incline. Distinguish authored corrections from dynamic forces. Benchmark GNM Body and pose correctives on a separate branch before swapping rigs. Keep optional solvers out of runtime requirements.

### H · integration and verification (H8–H11)

After A, B/C/D/E/F/G may work against frozen interfaces. Reconcile B and E before F contact qualification. Rebind C and D after deformation. Run G independently, then verify neck compatibility. Require exact-candidate evidence for each specialist. Keep the retained take if any required check regresses. Use identical front, oblique, profile, reverse light and clay passes plus temporal probes. Record guest build, master, controls, timings, request ID and usage when supplied. Require an independent visual decision and a second identity before promotion. Separate SDK-directed standalone guest testing from an installed product test. Restart and compare without issuing another generation call. A missing or stale receipt stays open.

### Execution journal

- A started with v53 as frozen comparator. Existing GNM import is a clay comparison. The registered viewer and vessel transfer are separate consumers. The scope includes these paths and the private guest study. No package or release authorization inferred.


- A implemented for local studies in `modeling/character/anatomy-master.mjs` and `tools/anatomy-take.mjs`. Run `node tools/anatomy-take.mjs <immutable-source-folder> <scalar-controls.json> <new-folder>`, then `python tools/portrait-review-file.py <new-folder>` under the private capture layout. This consumes an already registered, single-view comparison master. The operator must authenticate the source manifest and verify SDK receipts before using controls. 2,093 sampled sites on the shipwright were bound to the frozen topology. Changed topology requires explicit re-registration. All source study assets remain private. No rights were granted by the run.
- B and E tested independently in `test/humans-gnm-performance.test.mjs`. Real provider parity at two keys within 0.000076 mm per coordinate. Three support regions preserve contact in isolated edits. The SDK kept the face shape unchanged. No GNM animation export or measured profile qualification.
- C, D and F reached the registered viewer. Guest v54 over-brightened hair and lost all three comparisons. The legacy random silver population overlapped explicit greying. v55 separates them and varies roughness and pigment loss. Both takes use the same 13 author controls. Strand thickness controls optical coverage. Full wet and contact dynamics, measured reflectance, tear film and speech remain open.
- G verified separately on two vessel transfers with 463 contact samples, including regional breathing envelopes. No full-body or physiological claim for the portrait.
- H inspected three blinded pairs per revision through `inspectAnatomyViews` using independent same-model calls and verified inputs. No view passed the photographic criterion. Keep the preferred draft for further editing. No acceptance, new identity, installed consumer integration or release. Focused run SHA-256 6ad77a353755e54ab0d9444b6d6088ad7816848904286380dc504ca4d1a34201, 65 passed without skips.

### Registered portrait and provider replay, 28 December 2026

- B. The optional GNM clip stores seven editable keys, joint and expression changes, 17 regions and 11 material slots. Independent playback of the registered GLB matched the sampled positions within 0.00001 mm. This measures serialization error. The GLB uses diagnostic swatches. The textured MakeHuman study uses a separate head. Do not treat a provider swap as verified.
- C/D. Track scalp and posterior locks by site and seed, with a clearance envelope around each pinna. Rest coordinates carry weathering, broad illumination removal, pigment, pore variation and regional roughness through movement. Inspect hair against both light directions. The ear envelope cannot establish strand self-contact or wet dynamics. Front-derived color remains an estimate.
- E. The cartilage, cheek and nasal controls are local deformations. Recompute the oral strip, cheek response and garment visibility from the revised geometry. Reject inverted triangles, changes to resting contacts and ear edge crossings. Test two neutral shapes. The viewer interpolates one sampled cheek response with the jaw. Live simulation and measured profile agreement remain separate qualifications.
- F. Pose the lid loops and their lash anchors from registered rest at each gaze. A curved refracting shell and lower tear margin respond to the light. The mandible moves the lower arcade and tongue. Contact pressure overrides opening. Exercise 41 blink positions and 40 midpoints in four gaze states on two heads. Maximum observed gap was 0.046 mm centrally and 0.344 mm near the canthi. Direct pose sampling passes. One coarse 5% linear interpolation interval was unsafe in upward gaze. Recheck all interpolated intervals before exporting any baked animation. Probe enamel separation and tongue clearance at 21 openings. Vertex sampling does not establish continuous collision freedom.
- Reproduce with the private capture paths in FOUNDRY_GNM_STUDY, FOUNDRY_GNM_NUMPY, FOUNDRY_REST_STUDY, FOUNDRY_CLAY_ASSETS, FOUNDRY_REGISTERED_TAKE and FOUNDRY_BLINK_MASTER (the edited aperture.json). Run the jaw, pinna, blink-orientation, cheek-response, lock-flow, regional-skin and GNM clip tests with node --test --test-concurrency=1. A skipped asset test is missing evidence.
- H. Exclude the invalid v57 attachment. Preserve the v53 master. Only the separate SDK refinement requests choose the numeric controls. Subsequent shader, tissue and groom changes were engineering interventions. The same settings can produce different geometry and views after renderer changes. Compare the viewer digest, registered witness and per-frame hashes separately. A preference alone cannot count as a photographic verdict.

## Checkpoint log

| Date | Milestone | Gates | State | Evidence SHA-256 | Next action or unresolved reason |
|---|---|---|---|---|---|
| 2026-12-21 | H1 | * | open | - | Freeze two masters and reproduce the first missing identity guarantee through Workshop. |
| 2026-12-21 | H2 | * | open | - | Record neutral, smile and closed-lip contact across the same poses. |
| 2026-12-21 | H3 | * | open | - | Preserve the 64 and 256 sample comparison and isolate one cheek region under relighting. |
| 2026-12-21 | H4 | * | open | - | Build a two-eye world-target and moving-light negative control. |
| 2026-12-21 | H5 | * | open | - | Bind guide roots to a scalp patch and seed one detached strand. |
| 2026-12-21 | H6 | * | open | - | Render the wide and close grip controls and measure what is visible after occlusion. |
| 2026-12-21 | H7 | * | open | - | Freeze a synthetic action clock and define a dropped interval. |
| 2026-12-21 | H8 | * | open | - | Measure the current wide and detail shots before optimization. |
| 2026-12-21 | H9 | * | open | - | Pair with H1 and verify discovery and authorization for one mouth edit. |
| 2026-12-21 | H10 | * | open | - | Trace installed authoring to the first missing link in the pinned developer path. |
| 2026-12-21 | H11 | * | open | - | Have an independent reviewer seal two unknown briefs and seeded negatives before authoring. |
| 2026-12-21 | H1 | G01,G04,G07 | active | - | Freeze two Workshop portraits and test cross-actor, stale-target and cold-reopen behavior. |
| 2026-12-21 | H9 | G01,G02,G04 | active | - | Bind one region edit to a verified portrait and exercise host authority through discovery. |
| 2026-12-21 | H1 | G01,G04,G07 | active | 6e36b50c39fb3ac646d4e5d08a525a03e2361c24848a5e01741623c610e414ab | H1-01 passed local identity and cold replay checks. Next test named lip margins across detail changes and prove safe remapping or refusal. |
| 2026-12-21 | H9 | G01,G02,G04 | active | 6e36b50c39fb3ac646d4e5d08a525a03e2361c24848a5e01741623c610e414ab | H1-01 passed restricted discovery and regional editing. Next connect the consumer to scoped inspection and revision edits. |
| 2026-12-21 | H1 | G01,G04,G07 | active | d2a0510c8f9c27949f617f501cee7cb1a9d060f71a27c7880aa67955aaa5fce9 | H1-02 preserved 21 surface points across two detail levels on two portraits. Next qualify calibrated profile silhouettes and additional head shapes. |
| 2026-12-21 | H2 | G01,G06 | active | d2a0510c8f9c27949f617f501cee7cb1a9d060f71a27c7880aa67955aaa5fce9 | Shared lip contact and sampled jaw release checked. Next verify between-key movement, lip roll and tissue transition at the border. |
| 2026-12-21 | H9 | G01,G02,G03,G04,G07 | active | d2a0510c8f9c27949f617f501cee7cb1a9d060f71a27c7880aa67955aaa5fce9 | Signed-in Astra chose one shape control from scoped discovery. Next vary the allowed tools and test denied selection in the consumer. |
| 2026-12-21 | H10 | G03,G08,G09 | active | d2a0510c8f9c27949f617f501cee7cb1a9d060f71a27c7880aa67955aaa5fce9 | Source director and guest SDK retained the blind preference after restart. Next exercise an installed portrait route. Both stills failed photographic review. |
| 2026-12-21 | H1 | G01,G05 | active | - | Portrait-03. Run the H1 still probes in the portrait realism pass against the H1-02 baseline. |
| 2026-12-21 | H3 | G01,G05 | active | - | Portrait-03. Run the H3 still probes in the portrait realism pass against the H1-02 baseline. |
| 2026-12-21 | H4 | G01,G05 | active | - | Portrait-03. Run the H4 still probes in the portrait realism pass against the H1-02 baseline. |
| 2026-12-21 | H5 | G01,G05 | active | - | Portrait-03. Run the H5 still probes in the portrait realism pass against the H1-02 baseline. |
| 2026-12-21 | H11 | G01,G05 | active | - | Portrait-03. Run the H11 still probes in the portrait realism pass against the H1-02 baseline. |
| 2026-12-21 | H1 | G01,G05 | active | 84f37f8007e17e1748b6a7bb6599dbe04a4633cf625039fb91f5989262b24678 | Portrait-03. Planes and cloth response exercised. Anchor regression corrected after review. Establish a continuous orbital transition and inspect the ear profile. |
| 2026-12-21 | H3 | G01,G05 | active | 84f37f8007e17e1748b6a7bb6599dbe04a4633cf625039fb91f5989262b24678 | Portrait-03. Regional roughness and lip pigment rendered. Compare sampling variance with skin detail under changed light. |
| 2026-12-21 | H4 | G01,G05 | active | 84f37f8007e17e1748b6a7bb6599dbe04a4633cf625039fb91f5989262b24678 | Portrait-03. Blink and gaze regressions passed. Glassy eyes and lid edges remain visible. Recheck the shared rim at every blink phase. |
| 2026-12-21 | H5 | G01,G05 | active | 84f37f8007e17e1748b6a7bb6599dbe04a4633cf625039fb91f5989262b24678 | Portrait-03. Reopened both grooms. Restore temple irregularity without wire-like ends and inspect motion. |
| 2026-12-21 | H11 | G01,G05 | active | 84f37f8007e17e1748b6a7bb6599dbe04a4633cf625039fb91f5989262b24678 | Portrait-03. 37 focused checks passed. Four signed-in source comparisons, two preferred, zero photographic. Reopen reproduced the decision. Require blind detail, second identity, motion and installed proof. |
| 2026-12-21 | H4 | G01,G05 | active | - | Portrait-04. Replace overlapping lids with a closed continuous orbital surface. Preserve named landmarks, animation, legacy recipes and retained take. Check both identities, blink, oblique lighting and blind stills before qualifying. |
| 2026-12-21 | H4 | G01,G05 | active | ca3256823e7f2679ce25398c9f5337e95ff18cd6b7fd9e90479d6a7c27dd3389 | Portrait-04. Moving skin and rim passed both identities. Blind close preference improved. Test moisture, reflection and blink under moving light. |
| 2026-12-21 | H1 | G01,G05 | active | ca3256823e7f2679ce25398c9f5337e95ff18cd6b7fd9e90479d6a7c27dd3389 | Portrait-04. Regional contour exercised. Preserve tip, gaze and chin silhouette through profile and expression sweeps. |
| 2026-12-21 | H11 | G01,G05 | active | ca3256823e7f2679ce25398c9f5337e95ff18cd6b7fd9e90479d6a7c27dd3389 | Portrait-04. 41 checks passed. Retained revision three. Five guided source-study comparisons, zero photographic passes. Require optical, alternate subject, motion and installed proof. |
| 2026-12-21 | H4 | G01,G05 | active | - | Portrait-05. Isolate ocular reflections, dermal variation and irregular rooted locks. Check still-air replay and animated loose-strand response independently. Preserve Portrait-04 and require matched blind comparison. |
| 2026-12-21 | H3 | G01,G05 | active | be8cdeca72d219a8b25602f5b59905a7c67cbebf78c9a330e1c54b8341627a4f | Portrait-05. Regional surface response and bright impulse suppression. Check proximity and light sweeps. |
| 2026-12-21 | H4 | G01,G05 | active | be8cdeca72d219a8b25602f5b59905a7c67cbebf78c9a330e1c54b8341627a4f | Portrait-05. Extra optical sampling and moving lid detail passed focused checks. Stiff lid contact remains visible. |
| 2026-12-21 | H5 | G01,G05 | active | be8cdeca72d219a8b25602f5b59905a7c67cbebf78c9a330e1c54b8341627a4f | Portrait-05. Root coverage, separate knot guides and local wind response. Test contact and collisions in motion. |
| 2026-12-21 | H11 | G01,G05 | active | be8cdeca72d219a8b25602f5b59905a7c67cbebf78c9a330e1c54b8341627a4f | Portrait-05. Retained revision five. Zero of nine blinded comparisons met photographic acceptance. Recheck alternate identity and installed path. |
| 2026-12-21 | H4 | G01,G05 | active | - | Portrait-06. Preserve the fifth portrait and its matched close view. Check new geometric contact, nasal and lip anatomy, individual follicles, moving fibers, legacy replay and blind comparison before claiming a visual pass. |
| 2026-12-21 | H1 | G01,G05 | active | e0331d35bc5907a18df41ee5bc20fe2a861b53d629aa0f7651913887b88aad32 | Portrait-06. Nasal shape preserves tip and seal. Check the profile under independent lighting. |
| 2026-12-21 | H2 | G01,G05 | active | e0331d35bc5907a18df41ee5bc20fe2a861b53d629aa0f7651913887b88aad32 | Portrait-06. Lobes and paired cushions retain double peaks. Assess the visible vermilion transition during speech. |
| 2026-12-21 | H3 | G01,G05 | active | e0331d35bc5907a18df41ee5bc20fe2a861b53d629aa0f7651913887b88aad32 | Portrait-06. Regional relief and roughness still show smooth cheek shading. Compare registered material measurements. |
| 2026-12-21 | H4 | G01,G05 | active | e0331d35bc5907a18df41ee5bc20fe2a861b53d629aa0f7651913887b88aad32 | Portrait-06. Both frames preferred the fifth gaze. Check wet corneal reflections under another light. |
| 2026-12-21 | H5 | G01,G05 | active | e0331d35bc5907a18df41ee5bc20fe2a861b53d629aa0f7651913887b88aad32 | Portrait-06. At 583 ms all 9115 native fibers and 48 temple guides moved between calm and gust with roots pinned. Check for contact misses during a faster turn. |
| 2026-12-21 | H11 | G01,G05 | active | e0331d35bc5907a18df41ee5bc20fe2a861b53d629aa0f7651913887b88aad32 | Portrait-06. Ten blind pairs yielded no photographic acceptance. Reopened the fifth revision without another SDK request. |
| 2026-12-21 | H1 | G01,G05 | active | - | Portrait-07. Use measured geometry, optical coefficients and follicular distributions. Preserve the previous shot, review both camera distances and check replay. |
| 2026-12-21 | H1 | G01,G05 | active | 22d5a96f347368b2efeee3db1feb95f2a1a6dc80e4d1ba89bcb42d93652f3a89 | Portrait-07. Sparse reconstruction and reference calipers. |
| 2026-12-21 | H3 | G01,G05 | active | 22d5a96f347368b2efeee3db1feb95f2a1a6dc80e4d1ba89bcb42d93652f3a89 | Portrait-07. Skin optics and relief. |
| 2026-12-21 | H4 | G01,G05 | active | 22d5a96f347368b2efeee3db1feb95f2a1a6dc80e4d1ba89bcb42d93652f3a89 | Portrait-07. Eyelid and eye response. |
| 2026-12-21 | H5 | G01,G05 | active | 22d5a96f347368b2efeee3db1feb95f2a1a6dc80e4d1ba89bcb42d93652f3a89 | Portrait-07. Regional follicular units. |
| 2026-12-21 | H11 | G01,G05 | active | 22d5a96f347368b2efeee3db1feb95f2a1a6dc80e4d1ba89bcb42d93652f3a89 | Portrait-07. 15 SDK receipts. All photographic verdicts negative. |
| 2026-12-21 | H1 | G01,G05 | active | - | Portrait-08. Compare an attributed adult scan with matching texture maps in the native film renderer. |
| 2026-12-21 | H1 | G01,G05 | active | 335eb14ed3691c96fa22216e2e619d74bf9aa62b51ad73f43f1006ce6dbc7545 | Portrait-08. Closed scan, preserved original position and UV arrays. |
| 2026-12-21 | H3 | G01,G05 | active | 335eb14ed3691c96fa22216e2e619d74bf9aa62b51ad73f43f1006ce6dbc7545 | Portrait-08. Registered surface response and measured transport prior. |
| 2026-12-21 | H4 | G01,G05 | active | 335eb14ed3691c96fa22216e2e619d74bf9aa62b51ad73f43f1006ce6dbc7545 | Portrait-08. Closed eyelids only. Gaze not exercised. |
| 2026-12-21 | H5 | G01,G05 | active | 335eb14ed3691c96fa22216e2e619d74bf9aa62b51ad73f43f1006ce6dbc7545 | Portrait-08. 620 lash and brow curves plus 10190 short shafts. Invalid radiance on initial short splines. Swept geometry recovered the saved edit. |
| 2026-12-21 | H11 | G01,G05 | active | 335eb14ed3691c96fa22216e2e619d74bf9aa62b51ad73f43f1006ce6dbc7545 | Portrait-08. Six refinements and nine reviews reopened without new SDK calls. No photographic verdict. |
| 2026-12-21 | H3 | G01,G05 | active | - | Portrait-09. Regional tissue coefficients and actual surface relief against Portrait-08 sixth. Preserve the scan, camera, two views and prior evidence. |
| 2026-12-21 | H1 | G01,G05 | active | 4d70a179da0748582d3e79e730a278684cb139cf2912f956a3a03f5875a09720 | Portrait-09. Shared UV seam displacements, asymmetric landmark curves and actual scan height transfer. Rigid adult head only. |
| 2026-12-21 | H3 | G01,G05 | active | 4d70a179da0748582d3e79e730a278684cb139cf2912f956a3a03f5875a09720 | Portrait-09. Region-specific RGB volume plus surface entry. Registered skin capture, unknown absolute scale and estimated regional optics. |
| 2026-12-21 | H4 | G01,G05 | active | 4d70a179da0748582d3e79e730a278684cb139cf2912f956a3a03f5875a09720 | Portrait-09. Two camera stills with closed lids. Contact improved. No blink or gaze qualification. |
| 2026-12-21 | H5 | G01,G05 | active | 4d70a179da0748582d3e79e730a278684cb139cf2912f956a3a03f5875a09720 | Portrait-09. Separate short growth and vellus layers, grouped closed-lid lashes. Nine upward projections reduced to zero. Stipple remains. |
| 2026-12-21 | H11 | G01,G05 | active | 4d70a179da0748582d3e79e730a278684cb139cf2912f956a3a03f5875a09720 | Portrait-09. Eight signed-in proposals and thirteen independent comparisons. Two front promotions, no photographic acceptance. Reopened with no new calls. |
| 2026-12-21 | H1 | G01,G05 | active | - | Portrait-10. Preserve the registered scan and two retained contact shots. Check closed local refinement and reference-based density with independent reviews. |
| 2026-12-21 | H1 | G01,G05 | active | 8813c218627a67d992b675b7b07205b50380cc97d9be5a0de3b1c3fd545cf643 | Portrait-10. Adaptive splits and seam checks. 722,512 triangles on the retained head. Ear, lid and lip median edges roughly halved. |
| 2026-12-21 | H3 | G01,G05 | active | 8813c218627a67d992b675b7b07205b50380cc97d9be5a0de3b1c3fd545cf643 | Portrait-10. Verified relief, normals and higher-resolution color. Variant eight preserved a 1024-square specular proxy through the native material path. No measured skin optics for this person. |
| 2026-12-21 | H4 | G01,G05 | active | 8813c218627a67d992b675b7b07205b50380cc97d9be5a0de3b1c3fd545cf643 | Portrait-10. Both closed-lid paths used scan contrast in revision seven. Front preference and reverse regression. No blink or gaze evidence. |
| 2026-12-21 | H5 | G01,G05 | active | 8813c218627a67d992b675b7b07205b50380cc97d9be5a0de3b1c3fd545cf643 | Portrait-10. Retained 3,953 facial and 3,674 scalp roots. Correspondence with dark marks on the same capture is weak on the scalp. No measured root positions. |
| 2026-12-21 | H11 | G01,G05 | active | 8813c218627a67d992b675b7b07205b50380cc97d9be5a0de3b1c3fd545cf643 | Portrait-10. Eight signed-in proposals, sixteen blind reviews. Four front promotions. Seven retained, eight tied twice. No photographic pass. Offline reopen verified. |
| 2026-12-21 | H1 | G01,G05 | active | - | Portrait-11. Preserve seven, require registered camera calibration, cross-view geometry, explicit reflectance and root evidence. Synthetic controls separate from real capture and guest judgments. |
| 2026-12-21 | H1 | G01,G05 | active | b7096e9c3405ca4a857a0e156f969e465ac38d2721f0d205b874d058ed7af6f5 | Portrait-11. Three-camera fixture and projected landmark verification. No independent camera files for the subject. |
| 2026-12-21 | H3 | G01,G05 | active | b7096e9c3405ca4a857a0e156f969e465ac38d2721f0d205b874d058ed7af6f5 | Portrait-11. Two-lobe blend and mapped width remain independent of volume entry. Guest comparison used the specular proxy. No calibrated live reflectance claim. |
| 2026-12-21 | H5 | G01,G05 | active | b7096e9c3405ca4a857a0e156f969e465ac38d2721f0d205b874d058ed7af6f5 | Portrait-11. Prepared root masks exercised on synthetic pixels. Directional streak and jaw shaft estimates used in live comparisons. No actual follicle mask for the subject. |
| 2026-12-21 | H11 | G01,G05 | active | b7096e9c3405ca4a857a0e156f969e465ac38d2721f0d205b874d058ed7af6f5 | Portrait-11. Three directed trials, six blind comparisons. Regional reflection retained. No photographic acceptance. Reopened offline. |
| 2026-12-21 | H1 | G01,G05 | active | - | Portrait-12. Verify same-subject capture provenance, licensing and available modalities before qualifying reconstruction. |
| 2026-12-21 | H1 | G01,G05 | active | c022fed35ecb00f6d982ef90f1c90e12a893178fa1cc0021b190fb66c3e538ca | Portrait-12. 112 calibrated photo records. Four views used for alignment. A fifth holdout had insufficient matches. No matched polarized skin or follicle captures. |
| 2026-12-21 | H5 | G01,G05 | active | c022fed35ecb00f6d982ef90f1c90e12a893178fa1cc0021b190fb66c3e538ca | Portrait-12. 40,407 modeled scalp fibers in the retained render, with estimated density and locations. Scan shell still visible. |
| 2026-12-21 | H11 | G01,G05 | active | c022fed35ecb00f6d982ef90f1c90e12a893178fa1cc0021b190fb66c3e538ca | Portrait-12. Eight guided refinements, 16 blind comparisons and 24 verified guest receipts. Four revisions won both views. Fabric retained. No photographic acceptance. Offline replay passed. |
| 2026-12-21 | H3 | G01,G05 | active | - | Portrait-13. Isolate capture-specific independent eye and hair reconstruction and measure definition. |
| 2026-12-21 | H3 | G01,G05 | active | 9690d1c0c42b415c7d6bc41838323387709a527a5fa14a9d37a5e09ef5b41f82 | Portrait-13. Fitted separate optical parts and refined lid mesh. First two front wins reversed on the other camera. None of five combined proposals improved both. Retain original eyes. |
| 2026-12-21 | H5 | G01,G05 | active | 9690d1c0c42b415c7d6bc41838323387709a527a5fa14a9d37a5e09ef5b41f82 | Portrait-13. Hair alone with 42,290 strands won only the front. Tapering to 34,399 won both angles against the matched control. Estimated root locations. Original volume remains. |
| 2026-12-21 | H11 | G01,G05 | active | 9690d1c0c42b415c7d6bc41838323387709a527a5fa14a9d37a5e09ef5b41f82 | Portrait-13. Five supervised directions and 14 blind guest judgments reopened offline. Zero photographic passes. New views, independent references and deployment unqualified. |
| 2026-12-27 | H11 | G01,G05 | active | - | [Editable portrait](HUMANS-PORTRAIT.md) A–F. Fresh adult, reference measurement, biological response, tissue, microrelief and GPU strands. |
| 2026-12-27 | H11 | G01,G05 | active | - | [P0–P9 production gates](HUMANS-PORTRAIT.md#portrait-production-gates-p0p9) shipwright matched replay. |
| 2026-12-27 | H11 | G01,G05 | active | c06455c22e40ea3fd1e991c09ca71c562e86e9a8288fc83366f0fa063b4da873 | P0–P9 shipwright retest. Both comparisons preferred the revision and rejected photographic acceptance. Next inspect clay lids and neck. |
| 2026-12-27 | H11 | G01,G05 | active | c11a042b771c025c803b140921aa223f235ab5c85cc13a7957525c5b1cff823b | P1 and P2 reopened. Optional external clay study, frontal redetection only. Profile and lip anatomy pending. |
| 2026-12-27 | H11 | G01,G05 | active | 0eb0d7ae910f4a9e89348b680b4fec90204d6830a4d184b77eb72263d3bf57cf | Subtle clay candidate only. Detector ranking varies with shadow settings. Original retained. |
| 2026-12-27 | H11 | G01,G05 | active | c417bef317b34d978f0067ecce373f1c10357c978db7734c57f4ce308a2a0046 | Neutral contact candidate. Geometry improved. Both sculpt variants lost frontal alignment. Profile likeness still open. |
| 2026-12-27 | H11 | G01,G05 | active | c26168a2927eacdc0528d3383f471143787adea4abf1aa86d6120a9990ef468c | Rest shape study. Seven candidates, retained baseline. Regional and profile evidence pending. |
| 2026-12-27 | H11 | G01,G05 | active | - | Optional FLAME Open linear adapter. Synthetic numeric import and GLB replay only. Official model qualification pending. |
| 2026-12-27 | H11 | G01,G05 | active | f8e494007b92ed1eae2b7480b36af283f85e16144e505222d01a32190d776e94 | GNM v4.0 real head, 70 captures. MakeHuman retained. Profile depth and artistic acceptance remain open. |
| 2026-12-27 | H11 | G01,G05 | active | 10cd9551c615f7fb68e8d9b27efbb7fe179e9a20a8849af9dd4b1af34f8c4f9d | Optional Google GLR/GMR head prediction. Shipwright Prediction.html, 84 comparisons. MakeHuman retained. Profile accuracy unverified. |
| 2026-12-27 | H11 | G01,G05 | active | 3516738887991ede64b03003ba44ee7198df23c7d91d730913bbd13bd57d915d | Shipwright Hybrid.html. Orbit and cheek composition, 28 comparisons. Retain MakeHuman. |
| 2026-12-27 | H11 | G01,G05 | active | 78281c4ba24aa73bc49dce1534081f04320276af911aea9f27806597cf513447 | Shipwright v10 private WebGL viewer. Real orbit, relight, zoom, reset and 19 tests passed. Single-view texture and estimated profile. Eyes and groom open. |
| 2026-12-28 | H11 | G01,G05 | active | 609b6a25bf7d1681450d06055494e81be125af6a00680cd5446dc59daecd22f4 | Shipwright v13 private viewer. Relaxed lids, shared fixation and virtual corneal refraction. Orbit, light, gaze, zoom and reset verified. 21 tests passed. Artistic acceptance open. |
| 2026-12-28 | H11 | G01,G05 | active | 18ecdc068968f824e1183ec5960adef2860aad7a7934b0b100badad178d5e2ae | Shipwright v18. Scalp-bound posterior roots, swept ear clearance and light-responsive tangent shading. 23 tests and offline controls passed. Artistic review open. |
| 2026-12-28 | H11 | G01,G05 | active | 369f858d7baaddb03aa6dff9fd1cceaaecafa391d4eeddef7ee9f818a1ec3e28 | Shipwright v22 local tissue visibility and editable estimated profile. 25 tests and offline viewer checks passed. Single reference pigment and profile remain estimates. |
| 2026-12-28 | H11 | G01,G05 | active | 2be40310470969b0b1a3601d20ddc650b8519fd04b22f29288804c844f4aebf6 | Shipwright v27 private viewer. Rolled knit mesh, fiber tips and cross-mesh neck visibility. 27 tests and offline viewer checks passed. Artistic review open. |
| 2026-12-28 | H11 | G01,G05 | active | 080075faef7f6e05666ab4cac3540c14f83bd8c302f1f3766253511e004ed0ab | Shipwright v32 private viewer. Editable ear relief, temple roots and side skin transition. 29 tests and offline controls passed. Artistic acceptance open. |
| 2026-12-28 | H11 | G01,G05 | active | 17f09ea99395dd3bbb104572b13c079fb17a62e0d96e7b10736dc6262ae64aa0 | Shipwright v37 private viewer. Registered medial corners, lid relaxation, illumination and gaze. 31 checks plus offline controls passed. Artistic acceptance open. |
| 2026-12-28 | H11 | G01,G05 | active | bd26c1427e5067a45b18dee77e92f921516ccda6d5d957eb676bc95e3e2300e7 | Shipwright v44 private viewer. Recessed oral mesh and analytical microrelief, seven native 2160 square views. 33 checks plus offline controls passed. Artistic acceptance open. |
| 2026-12-28 | H11 | G01,G05 | active | 06307debefad0fcaf96f608419de60c914a7d82680a9ec5419c2deb8dfed46a4 | Shipwright v49 private viewer. Eyelash follicles on fitted skin triangles, smoother tied hair. 35 tests plus offline controls passed. Artistic acceptance open. |
| 2026-12-28 | H11 | G01,G05 | active | dbf188fff7576cb2428756603c80f234dd5a9ddd0a9b40df1fc1d30c9ac073ec | Shipwright v53 private viewer. Nine native 3840 square captures including two clay skin diagnostics. 37 focused checks, orbit, clay, gaze, light, zoom and exact reset passed. Single synthetic reference limits realism. |
| 2026-12-28 | H11 | G01,G05 | active | 8787b707b795236cf3d29bba68dc9ebab9d227ede3671de0dd4c4ddd36c6b5e7 | A–H private standalone Windows guest. v55 preferred in three views, zero photographic approvals. Keep v53 as control. Next verify corneal reflections and wet lid margin. |
| 2026-12-28 | H11 | G01,G05 | active | 48fce7f83d1be50113c454eae51e50c6a1046088abbca5195c644637cb4626ef | Private shipwright v58 through v64. Verified 21 Astra paired reviews across seven edits. No photographic approvals. 81 focused checks passed on v64. Exact guest reopen for v61 through v64. Keep v53. Next use separate calibrated views and reflectance for a licensed subject to test profile and surface errors. |
