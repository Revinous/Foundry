# Canvas art direction audit · 0.4.8

## Scope and acceptance

This inventory follows the active Systems world from Astra's brief through the Foundry Canvas package, live WebGL, inspection and cinematic transfer. It also identifies decisions in the separate asset viewer. A feature in the modeling library does not establish that the Systems author can use it. A setting in a prompt alone does not count as a renderer control.

The frozen .391 dune control shows dark repeated lines across the land. The shore shader used a repeating function of a field value, with a fixed 14% maximum darkening. These are stylized lines, not a geodetic elevation measurement. Zero is now the default. A previously saved unmarked recipe changes appearance on upgrade. Restore the old rendering explicitly with `{"version":1,"art":{"contours":0.14}}` on the Art direction scope. Leave source and archive identities intact during comparison.

## Artist controls

The initial .392 audit exposed 17 keys. Revision .393 extends the same control with four additional settings based on the first live material review. Use 21 keys in total. A previous scene without these four values keeps its .392 behavior.

Use `environment.art` on a fresh environment. A scoped `@art-direction` revision merges only supplied keys. Omit unchanged values. The implementation accepts a nonempty object. Zero is a real value where allowed. Numeric controls are 0–1 unless specified. Values below are fallbacks.

| Area | Keys and defaults | Effect in the interactive renderer |
|---|---|---|
| Soil | contours 0, granules 1 | Shore land contour ink and natural mineral detail. Fine grain is filtered at distance. Does not flatten ridges or change the physics query. |
| Sediment | grainSize 1, rippleStrength 1 | Multiply mineral size by .15–3 independently from overall texture frequency. Ripple contrast 0–3 follows visible wind ridges on formed surfaces, without changing contact geometry. |
| Waterline | wetMargin 0, wetWidth .16 | Darken and polish shore sand with strength 0–1. Fade to dry sand over .02–.45 in the existing shore density field. This is a pigment and roughness treatment, not hydrology. |
| Shore | waves 1, foam 1, waterRoughness .23 | Wave shading, shoreline foam and water finish. Roughness spans .05–1. No fluid dynamics. |
| Fabricated ground and routes | deckSeams 1, routeJoints 1, routeRoughness .55 | Panel lines, expansion joints and span material. Roughness spans .05–1. Does not remove rails or detach stairs. |
| Structures | masonry 1, footingBlend .47 | Course shading on procedural facade panels and edge-to-route palette blending on terraces. Custom mesh textures remain authored. |
| Vegetation | leafVeins 1, ambientPlants 1, plantShade 1 | Leaf shading, retained fraction of seeded ambient scatter and local ground tint. Explicit bands and station gardens keep their separate controls. |
| Frame | exposure .76, horizon #c8deef | Film exposure .1–3 and visible sky/fog tint. Light colors and the reflection probe still use the lighting rig. |
| Work indicators | signal #62ffe7, selection #6bffdc | Light and highlighted link colors. The event source, labels and direction do not change. Check contrast manually. |

## Decisions retained and gaps

- **Assembly** — compiler, graph, worldPlacement, environment, worldModels and index. Authored station points, family, craft, palette, custom geometry, texture, glazing, layout growth, focus and camera remain available. Fallback grid spacing, placement transforms and admission checks stay deterministic. Fallback shape grammar, default joinery, roof proportions and material constants on generated detail remain opinionated. No arbitrary shader or scene script.
- **Surface** — landscape, formation, terrainDetail and siteDetails. Existing wind, moisture, impression, slope, planting, region and finish controls complement the new values. Noise spectra, ecology response curves, shelf profiles, grain distribution, water palette falloff and shadow footprint shapes still use fixed algorithms. The ground model has no fully simulated moving sand or water.
- **Structure and work** — worldDetail, landmarkAccess, bridgeGrades, routeClearance, bedInspection and journeys. Keep actual stair detection, protected grades, clearance, support, direction and motion evidence. Fixed bridge construction, procedural leaf forms and default worker body are remaining style limits. The artist cannot manufacture task events.
- **Lighting and motion** — worldEngine, skyRadiance, worldSpatial, worldFrameBudget and worldInspection. Existing sun, fill, indirect light, atmospheric depth, framing and authored motion remain available. Shadow bias, device budgets, selection geometry, camera safety, LOD, sample views and the shared ACES transform are renderer policy. Probe falloff and default drone styling remain fixed. Inspection must use the same authored appearance.
- **Cinematic path** — cinematicExport carries evaluated geometry, vertex colors, exposure, light transport inputs, material finish and fog information. Screen-space lines, fine normals and marks implemented by WebGL shader injection have no general Mitsuba equivalent. The two modes are not artistically identical. The shore wet mask and water roughness also reach cinematic per-vertex data. The export samples the underlying field while the live shader adds filtered variation. Changes to scatter and explicit geometry can affect both. Verify each offline channel separately before claiming parity.
- **Standalone model viewer** — viewer/resources.mjs, three.mjs, cinema.mjs and motion.mjs provide a separate asset inspection context. Studio key, rim and hemisphere colors, ground opacity and wireframe defaults exist independently of Canvas. Viewer exposure, reflections and camera settings do not automatically drive Systems. No changes to the asset viewer or Native Canvas in this revision.

## Integration and verification

Syncore author.ts introduces the controls in generation and targeted edit prompts. SystemsWorld exposes Art direction. The existing revision chain validates the same key ranges in TypeScript and Python. WorldReview and the backend recognize an art finding and its eligible edit target. Keep author and reviewer receipts separate. Do not grant a visual edit layout, project or permission authority. Regenerate the optional signed bundle and host preview together.

Replay the same saved source at Fit, oblique and close views with identical host dependencies and time. Compare omitted values, explicit old ink, and a separate style stress fixture. Check every pose against standalone interactive Foundry. Reject a replay with a changed source digest for the unmodified control. Verify the independent install, all projects, routes and restart. Keep host replay, tester-selected settings, live SDK choices and artistic scores distinct. See the Syncore qualification ledger under Renderer art direction.

## Reference clip capability check

The supplied 15-second clip shows a running character at crest level, a descending view of ruins, then a settlement and water. These are observable effects. The frames do not identify a specific engine, actual mesh counts, the simulation method or texture resolution.

| Visible behavior | What the Systems author can already control | What a director still needs |
|---|---|---|
| Sand silhouette, shadowed slope and wind ridges | Seeded formation, fine detail, relief, sun, haze, grain strength | World-space material layers with visible scale calibration, streaming, stable transitions and high-quality low-angle shadowing |
| Stone blocks and distant city | Procedural families and component geometry, terraces, placement, ambient scatter | Asset-library references and instancing with detailed geometry streaming and biome-scale rule graphs. Compare [Nanite](https://dev.epicgames.com/documentation/en-us/unreal-engine/nanite-virtualized-geometry-in-unreal-engine) and [Blender instances](https://docs.blender.org/manual/en/latest/modeling/geometry_nodes/instances.html). |
| Runner kicks up dust and cloth trails behind | Work-driven travel, object motion, authored impressions and lower-level touchdown sampling | Gait and foot contact exposed to the director, velocity-driven dust, cloth collisions and wind. Compare [Niagara footstep example](https://dev.epicgames.com/documentation/unreal-engine/quick-start-for-niagara-effects-in-unreal-engine) and [Blender cloth](https://docs.blender.org/manual/en/latest/physics/cloth/introduction.html). |
| Camera follows downhill through haze | Opening pose, navigation and atmospheric depth | Target-relative tracking, obstruction handling, shot timing and playback inspection in the same live world. The separate film tools in src/production.ts and viewer/cinema.mjs offer exposure, light rig, warmth, bloom, focus, aperture, softness and shutter. Their fixed light conversion and response curves are separate from the Canvas lighting API. |

For the next proof, use a supported test walker over a crest. Show foot contact, short-lived dust only at contact, persistent impressions, uninterrupted focus, detail transitions, frame time and restart replay. Repeat on another substrate before claiming a generic solution. Do not make flying agents leave tracks.

## Field result

On the same restored dune design, removing default ink left the original station layout intact. A scoped live edit selected six settings and a follow-up changed only wetWidth and wetMargin. The 75-point preview was restored after the second scored 71. Both have an open finish finding. Width currently measures an interval in the field that separates water from land. On a sharp edge, even a large interval covers little ground. A physical reach control would need a world-space shoreline distance field shared by near tiles and cinematic export, with a taper in pigment and roughness and verification at grazing and overhead angles. Judge width separately from specular visibility. Keep surface changes independent of station heights and shoreline shape.
