# Measured local specimens

Development adapter in `library.mjs`. The trusted application supplies a project-scoped catalog and byte limit. Catalog search and metadata only return the fields allowed by [the review adapter](README.md). Keep records, original bytes, private grants and media outside the checkout.

## Placement

Start with a model entry as in `test/organic-library.test.mjs`. It requires a known world-space extent in metres, axis index and tolerance. Optional capture metadata adds a second survey and diagnostics. This example describes the synthetic asymmetric wedge in `test/photographic-specimen.test.mjs`.

```js
entry.specimen = {
  version:1, basis:"fixture", units:"m", up:"Y",
  method:"constructed wedge", coverage:"closed", holes:[],
  reference:"known height", uncertainty:.000001,
  held:{
    reference:"independent edge",
    a:{nodeId:"sample",vertex:0}, b:{nodeId:"sample",vertex:3},
    metres:Math.sqrt(.05), tolerance:.00001
  }
}
const catalog = library({scope, entries, byteLimit})
const report = await catalog.inspectSpecimen(entry.id)
if (!report.accepted) throw Error(JSON.stringify(report.losses))
const staged = await catalog.stage(placements)
const receipt = staged.measure(reopenedScene)
```

The basis must be `fixture`, `catalog` or `measured`. For measured inputs the host must independently substantiate both measurements with distinct provenance. Capture uncertainty is in metres. Foundry checks compatible values, transformed bounds and vertex separation. It cannot independently authenticate a calibration or prove what the scanner saw. A recorded catalogue dimension alone proves no physical calibration. Two measurements derived from the same model cannot establish it either.

For a derived model include `specimen.derivative` with `master` (digest), `method`, `losses` (array), and either `repairs:false` or a `repairMask` digest. Store all referenced inputs privately. Any declared loss requires explicit `rights.diagnostic` and prevents export or disclosure through the staging authorization method. Static GLB only. Unsupported source materials, animation, broken winding, reversed faces, degenerate topology and collapsed UV triangles require separate source work. UV island counts refer to indexed connectivity. A valid seam can split vertex IDs. No automatic UV unwrap, repair, baked-light separation or photo reconstruction.

`stage.authorize("export")` or `stage.authorize("disclose")` re-reads the staged assets and checks each purpose grant. Call immediately before that specific use. Verify the returned lock against the saved receipt. Do not deliver bytes through a different entry point without its own grant check. A replacement preview is never permission. Keep the preview with the host. Once approved, pass that exact record to `applyReplacement`. It returns a new stage and new placement list. Persist the returned list in a candidate configuration, rediscover and bake it, then obtain separate technical and visual review. These methods are for the trusted host and do not enforce external application permissions on their own.

## Preview detail

`await catalog.previews(id,{triangles:[middle,distant]})` runs the existing geometry reducer on a single untextured mesh without UVs. It rejects ambiguous simplification. Its `select({pixelsPerMetre,errorPixels})` consumes a conservative upper bound on projected pixels per metre over the entire object and candidate error region. Pass a positive worst-case scale from the host optics. Use the full source at unknown distances, in the near clip, or when lighting and silhouette require it. The reported upper bound covers bidirectional surface separation using triangle-to-vertex envelopes in transformed space. It does not bound material error, visibility, changing silhouettes or temporal flicker. Level selection is available to host previews and is not automatically applied to exported films.

For a frontoparallel reference at one known camera depth, `projectedLandmark` in `specimen.mjs` converts the signed distance residual and tolerance to pixels using `focalPixels / cameraDistance`. A depth-varying edge needs calibrated projection of each endpoint.

## Local checks

From the built source root, run `node --test --test-concurrency=1 test/photographic-specimen.test.mjs test/organic-library.test.mjs test/photographic-correction.test.mjs`. A local real specimen requires separately approved sources and the native renderer.
