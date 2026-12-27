# W25 path authority audit

## Observed failure and remediation

In the 30-project dunes, adjacent compass landings appeared along the boardwalk. [worldEngine](../canvas-engine/src/worldEngine.ts) used to create a cylindrical pad at every interior path vertex and repeat the saved hub asset regardless of branch count. The joint needed support. Neither a circle nor a compass was necessary.

- [bridgeGrades](../canvas-engine/src/bridgeGrades.ts) and [landscape](../canvas-engine/src/landscape.ts) own physical continuity. Shared exit sectors now meet at a common center. Constrained corners taper inside their angular sector. Flat shoulders still reserve room for a pad, even when the pad is hidden. Shared spans count once, including reversed links. Splitting does not modify the dependency graph.
- [buildJunctions](../canvas-engine/src/worldEngine.ts) reads the saved art. Missing controls mean flush joins without ornaments, even for an old world with a hub asset. Explicit round and all requests the former circular treatment. Square chooses a separate geometry. Branches restricts ornaments to three or more distinct physical exits. Authored ornament meshes are borrowed only when present. The landing radius is bounded by nearest-neighbor spacing. Where half a path width cannot fit, omit the pad and ornament but retain the deck. The engine does not synthesize a substitute ornament. This is a visual migration for older unconfigured worlds. Their source is unchanged.
- [footTraffic](../canvas-engine/src/footTraffic.ts) uses actual deck triangles including connected level faces and the chosen pad footprint. [journeys](../canvas-engine/src/journeys.ts) retains ownership of event timing and freshness. Ornament meshes have no independent collision geometry. They should remain shallow inlays.
- [routeClearance](../canvas-engine/src/routeClearance.ts), [wallClearance](../canvas-engine/src/wallClearance.ts) and [landmarkAccess](../canvas-engine/src/landmarkAccess.ts) enforce separation and measured approach. Existing access naming conventions and detour preferences are implementation constraints. No generated ornament should be required for reachability. A landmark's private entrance spur is not counted as another dependency.
- [pathConstruction](../canvas-engine/src/pathConstruction.ts) exposes module, finish, trim, spacing and wear. Its board bevel profiles, grain formulas and concrete patterns remain procedural approximations. [cinematicExport](../canvas-engine/src/cinematicExport.ts) traverses the live scene meshes including instances, but does not execute the interactive finish shader. This audit does not establish pixel parity, measured accessibility of every possible narrow bend, or physical interaction with imported decorations.

## Evidence

[Authority tests](../canvas-engine/test/junctionAuthority.test.mjs) call the actual renderer helper with an available hub. They check no implicit geometry, opposite-traffic deduplication, selective branches, square and circular shapes, intersecting seams, short elbows and boot support. A sweep first found folded panels on constrained angles. After sector clamping, all 66 angle and distance combinations in the sweep passed. Existing circular contact tests now explicitly request that style. TypeScript and 30 tests passed across junctionAuthority, junction, footTraffic, pathConstruction, pathFinish, landingLighting, gradedConstruction and cinematic. Installed scene verification is separate in the Syncore W25 ledger.

## W26 individual joins and deck clearance

The renderer exposes `junctionCatalog` after network construction. Each row contains an anonymous geometry address, world X and Z, physical exit count and space for a landing. The address depends on the center and adjoining spans. Reordering or reversing links preserves it. Changing an approach retires the address until the same geometry returns. New edits must match the measured graph. Saved `art.junctionCraft` entries override shape and ornament independently at that address. Missing entries inherit the world policy. A crowded join keeps its deck and suppresses pads and ornaments.

The offline dunes replay reconstructed the saved source and verified its SHA-256 digest `93ef63815af68fb9731c50af9f56515efb1ccbad66ea64f23264c80dad03414c` before loading geometry. The scene declared one meter per world unit. Its 30 placements and nine links yielded 39 unique spans, 29 junctions (27 with room), and a separate landmark approach. Only bitmap decoding was stubbed.

- Cast upward rays from below the deck at intervals of at most 10 cm along each centerline. Subtract the terrain sampler height from the first underside hit. Across 43 deck shells, 2,166 of 2,194 valid clearances exceeded 0.01 mm. Median clearance was 28.06 cm and the maximum was 61.82 cm. Five exact edge rays missed and were excluded. Moving those rays 0.001% toward the span midpoint recovered contact.
- All 78 support posts reached both deck and terrain. The 1,560 sampled upper vertices entered the underside by at least approximately 1 cm. The 1,560 lower vertices were buried by at least 58.4 cm.

This replay found raised, supported decking. The measurements cover the sampled geometry and terrain function only. They do not establish structural load capacity, sand transport, or installed visual appearance.

### 0.4.62 scoped authoring and film
The art direction patch may use runnerBuild to alter the existing rig (torso, breadth, limbs, hairLength, pack and scarf). It does not spawn a character or change the route. The optional atmosphere controls Rayleigh and aerosol terms, anisotropy, zenith and haze. The sky uses analytical single scattering, tracks the directional light and leaves the main draw before geometry export. This is not a volumetric weather model. Existing horizons retain their tint.

Cinematic capture uses GPU samples from registered surface programs before lighting. The materialBake report distinguishes unsupported surfaces, scalar finishes, view-dependent coats and missing devices. Film interpolates samples at triangle vertices. Repeated instances may share a mean finish. Independent film lighting, reflections and sky can differ. The live and cinematic captures should be reviewed separately.

### 0.4.64 wind transport and persistent impressions

Request this in a new world or as an Art direction edit. For example, "Let wind carry loose material across the paths and keep a trail of footprints behind the runner." The author must preserve any unrequested composition. No scene name, palette or landmark switches this on.

A complete art.sediment setting replaces the previous one. Supply enabled, footprints, windMps (world X,Z travel vector, each -50..50), supply and retention (fractions 0..1). Omission preserves a prior setting on a sparse edit. To turn off this behavior request disabled sediment. Enabled transport needs natural terrain formation. Footprints also require an active terrain runner. The temporary trackEffects flag separately controls dust.

* Each marked span or landing samples the exposed, upwind surface. Moisture, loose material, height, occlusion, wind, supply and retention affect equilibrium thickness. At or below 3 m/s the transport model has no lift. Diagnostics are estimates at receiver sites. They are not volume or mass budgets.
* The live material reads the evolving field for pigment and roughness. Piles, walls and rails are excluded. The loose source is maintained. This model does not excavate upwind terrain, create collision geometry on top of planks or simulate individual grains.
* Touchdown events stamp a metric relief and shading field on loose ground along the course. Repeated contacts compact it with diminishing additional relief. Seeking backwards reconstructs the earlier field. A paused scene does not advance.
* Save the world to retain its simulation time. The host binds playback to a recipe digest and topology. Restoring a different recipe or layout starts at zero. This cursor never advances live work. A design export is a recipe, not a saved workshop session.

### 0.4.65 finite sediment transport

Ask for wind to reshape loose ground and conserve the available material. The complete sediment object may opt in via conserve. Older scenes keep surface deposition unless explicitly revised. Dry terrain can move with no paths or runner. An enabled runner is still required to request footprints.

* bedTransport works on the original projected triangle areas, allowing wet or protected places and boundaries to remain fixed. Finite loose soil, wind velocity, terrain slope, exposure and available deposition space constrain a downwind transfer. Each simultaneous pass pairs losses with gains.
* The exposed upper envelope of walkable triangles supplies deposition requests. Local upwind donors fund the deck layer before the remaining loose soil moves. A common delivery fraction prevents drawing more than is available. Infeasible demand can suppress deck delivery, even elsewhere.
* Without a weather schedule, movingBed applies a single finite wind episode to the private base mesh. Remaining time to equilibrium is represented by an exponential response, sampled every 100 ms of the decorative clock. The same fraction applies to deck thickness. Rewinding or replaying never spends the reservoir twice. A different creative revision starts from its authored terrain.
* Frame statistics integrate current Float32 base heights against the original surface. Volumes are cubic metres at equal bulk density. Check erosion against ground gain plus deck volume and allow for rounding. The mass budget excludes view-dependent ripple relief, track compaction and independent water rendering. Wind does not excavate foundations or change the protected substrate. Deck drifts affect materials rather than contact heights.

### Changing sediment weather

Ask for a repeating schedule of wind and rain. With conserve enabled, art.sediment.weather can hold one to eight ordered phases. Each supplies seconds (1 to 86400), windMps ([east, south] in metres per second, each -50 to 50) and rain (0 dry through 1 saturated). The schedule overrides only sediment wind. Omission preserves the single-pulse simulation.

Each phase solves a conservative ground and deck distribution against the original substrate. The shared clock approaches that distribution from the previous state at a rate proportional to (1 - rain) squared. Full rain and wind at or below 3 m/s hold the current distribution. The clock sums repeated cycles analytically, so pausing, rewinding and reopening never require a second simulation history or another generation. This is a reduced-order model. It does not track individual grains, recompute shelter from the evolving dunes, or change cloud, water or character animation.

To verify reversal, compare changes in the reported XZ first moment of volume (m³ × m) between observations. A positive X difference indicates net eastward movement. A positive absolute value alone can reflect an earlier wind. Compare against the mesh elevations and mass budget at the same simulation times.

### Coupled weather in interactive worlds

A direction can opt into any combination of these effects by including all four boolean fields under art.sediment.effects. This requires an authored weather schedule and conserve enabled. As before, disabled sediment leaves the weather simulation off. The previous single pulse and existing schedules without effects retain their original behavior.

* storm builds a drifting cloud bank from the rain history and attenuates the current sun. This is an analytic transition with a three-second response time, independent of playback cadence.
* rainfall draws depth-tested streaks whose direction follows the weather wind. Rain and storm overlays are drawn in the main above-water view.
* runoff routes recent rain to the steepest lower cardinal neighbor on the changing terrain. Protected areas are excluded. The model maps full rain to 72 mm/hour and evaluates 24 seconds of history in half-second increments. The wet surface uses the shared terrain material at all detail levels. Inspect rain input against retention, infiltration and outflow in cubic metres over that window.
* shelter corrects the final downwind transfer using horizon exposure measured on the predicted moving dune surface. It preserves the donor limit and equal-volume transfer. The diagnostic compares moved volume against the fixed-shelter solution. Earlier hops and initial boardwalk funding use the reference surface.

The clock remains the saved scene clock. Three additional boolean fields on the same effects object enable more detailed local weather. Omitted fields preserve the behavior above.

* `atmosphere` drives a terrain-aware 16 × 16 grid with three vertical levels. The repeating schedule supplies boundary wind and rain. Pressure, temperature, transport, condensation and humidity affect the cloud layer, wind, rain distribution and evaporation. Enable at least one of storm, rainfall or hydrology.
* `hydrology` requires runoff. It replaces the sliding window with a mass balance since scene time zero. Flow follows the current bed. Phase-mean forcing and analytical reservoir sums account for past cycles without storing each frame. Compare cumulative rain against surface retention, soil, groundwater, evaporation and outlet discharge. Infiltration and baseflow are intermediate transfers.
* `drainage` requires hydrology. The upper envelope of each station model in its rest pose feeds inferred gutters. Rain intercepted above active ground is deducted from direct rain before it reaches the outlet. Report the connected building count, outlet count and roof throughflow separately.

These are interactive approximations. The atmosphere repeats under the supplied forcing and cannot forecast storms. The roof raster does not model pipe capacity. The water model reconstructs routing on the current terrain rather than recording every past slope or solving groundwater pressure. Sediment and water are not coupled in both directions.
