# GLB interchange and recovery

Foundry reads and writes a subset of binary glTF 2.0. Use an editable snapshot for subsequent edits. Keep the original recipe or input file separately so the authoring tool can reopen it.

```js
import { readFile, writeFile } from "node:fs/promises";
import { createArchive, openArchive, importGLB } from "@revinous/foundry";

const bytes = await readFile("input.glb");
const { scene, report } = importGLB(bytes);
const archive = await createArchive(scene, { engine: "glTF", version: "2.0", bytes });
console.log(report, archive.manifest.derived.report);
await writeFile("derived.glb", archive.glb, { flag: "wx" });
const reopened = await openArchive(archive);
console.log(reopened.scene.nodes.map(n => [n.id, n.name]));
```

Persist all four values separately. Store `original` and `glb` as bytes, `snapshot` as canonical UTF-8 and `manifest` as JSON. The manifest records engine and version, SHA-256 for each artifact, the GLB indices for resource IDs, and the export report. Keep the import report alongside it for input provenance. Source bytes are opaque. The caller supplies engine details and owns source-to-scene provenance, immutable storage and access control.

`openArchive` checks canonical serialization and regenerates the derivative and identity map before returning the saved scene and copied source. A caller can recover a missing derivative with `exportGLB` from a separately verified snapshot and compare its hash to the trusted manifest. Pin the exporter version when retaining archives. A changed derivative never replaces a snapshot. Hashes alone do not authenticate a manifest. Restoring a recipe requires its own compatible engine.

### Supported profile

| Area | Contract |
|---|---|
| Space | Metres, right-handed Y up, counterclockwise front faces, UV origin at top left. No automatic axis, unit or winding repair. Bake reflections into positions, normals and winding before export. |
| Structure | One scene, group and drawable nodes, positive TRS, XYZW rotations, indexed triangle meshes with one primitive per binding. Material variants share accessors. A pivot uses ordinary joint and inverse-offset child nodes. |
| Appearance | Float32 positions, optional unit normals and UV0, linear RGB factors, metallic and roughness, optional opacity (BLEND) and emission. Optional embedded 8-bit RGB base-color PNG with default sampling. PNG checks cover chunk ranges, CRC, header and layout. Pixel decoding stays with the host. |
| Motion | Translation, rotation and scale with STEP or LINEAR interpolation. Times in seconds. An explicit final hold key preserves duration when needed. Foundry stores loop policy and original millisecond values in extras and checks time values against the samples. External players control looping. An optional `animation.extras.foundry.motion` record retains the [joint specification](MOTION.md). Import rechecks the bake. Removing extras loses editable bindings and event behavior. |
| Identity | Display names may repeat. Foundry IDs live in `extras.foundry`. Untagged inputs get new IDs scoped to that import. Keep the snapshot across revisions. An editor that strips extras can preserve playback but lose IDs, pivot grouping or exact timing. |

`exportGLB(scene)` returns `{bytes, identities, report}`. `importGLB(bytes)` returns `{scene, report}`. Reports include field paths, float32 precision changes and metadata boundaries. A failed conversion throws `InterchangeError` with a path and report ending at the blocking issue. No partial scene is returned. Unsupported features include external resources, matrix transforms, multiple scenes, skins, morphs, arbitrary textures, cubic curves and unknown extensions. The supported material extensions are `KHR_materials_clearcoat`, `KHR_materials_transmission`, `KHR_materials_anisotropy` (strength only) and `KHR_materials_emissive_strength` with numeric factors only. Export includes `extensionsUsed`. Readers that ignore those extensions see the base PBR surface. No filesystem or network resolver runs.

Run `npm run build` followed by `node tools/check-glb.mjs path/to/model.glb` or pass a scene JSON file. The check validates the derivative with Khronos glTF Validator, compares the restored scene at documented precision, requires a byte-identical re-export, then independently loads with Three.js and checks geometry, materials and world transforms at rest, keys and midpoints. Threshold for each matrix element is an absolute error below 0.00001. This is a local test tool for trusted files. Budget memory for both representations, decoded images and sampled poses. No topology, physical scale calibration or artistic grade is implied.
