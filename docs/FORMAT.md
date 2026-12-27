# Foundry v1 draft

Foundry takes plain JSON data. [Type declarations](https://github.com/Revinous/Foundry/blob/main/src/types.ts) define every required property. [The balance fixture](../examples/balance.mjs) constructs a complete scene. The v1 draft is experimental. Persist the source recipe separately if a downstream tool will need its editor history.

```json
{
  "version": 1, "units": "m", "up": "Y",
  "nodes": [], "materials": [], "meshes": [], "clips": []
}
```

### Representation

- IDs are case-sensitive ASCII strings. The first character is alphanumeric. Remaining characters can also contain period, hyphen or underscore. IDs are unique per table. Callers assign and retain IDs through edits. An optional string `name` on any table row carries a display label. Names, array offsets and colors do not establish identity.
- A node has an ID, a parent ID or null, and a local transform. A drawable node also references both a mesh and a material. A group omits both. Parent order is arbitrary. Several instances may reference the same mesh or finish. For a local override, add a material and replace just the intended node's material ID in a single transaction.
- Each mesh contains flat XYZ positions and zero-based triangle indices. Optional normals are XYZ per vertex and optional UVs are pairs per vertex. Mesh validation checks layout and references. It does not certify topology, winding, normal length, clearance, watertightness or artistic quality.
- Material properties are linear RGB base color, metallic and roughness. Components range from 0 to 1. An optional `baseColorPng` holds the bytes of an embedded opaque RGB PNG and requires UVs on all bound meshes. UVs use the glTF top-left origin. Optional `emission` uses linear RGB in [0,1] with a nonnegative `emissionStrength` multiplier. `clearcoat`, `clearcoatRoughness`, `transmission` and `anisotropy` are factors in [0,1]. Clearcoat roughness requires a coat. Positive anisotropy requires UVs for directional highlights. `opacity` is independent alpha coverage. External references and other texture types are unsupported. See [interchange](GLB.md).
- All numbers must be finite. Units are metres. Coordinates are right-handed with +Y up. Positive local scale is required. Quaternion order is XYZW with a unit-length tolerance of 0.000001.
- World matrices are column-major. Apply to column vectors as `parentWorld × T(translation) × T(pivot) × R × S × T(-pivot)`. A child inherits all ancestor transforms. A pivot is in local coordinates.

### Playback

An optional `motion` field on a clip stores [versioned joint definitions and constraints](MOTION.md). Its deterministic bake must agree with the tracks. Legacy clips can omit the field.

A clip owns a positive duration in milliseconds, a loop flag and tracks. Each transform track targets one node and one of translation, rotation or scale. Times must increase strictly within the closed duration range. Values are absolute local transforms. Missing channels retain rest values. A track holds its outer values before its first and after its last key. Step interpolation switches at the exact key. Linear rotation uses shortest-path spherical interpolation with a normalized linear approximation for near-identical orientations.

An optional `visibility` track uses stepped boolean values on a unit-scale node without a scale track. False hides the node and all descendants. Hidden poses carry `hidden: true` and retain their transforms. The [assembly API](ASSEMBLY.md) adds dedicated wrappers so actors can animate their own scale. Older readers may reject this new channel. GLB carries a stepped zero/unit scale fallback and Foundry metadata.

`compileSampler(scene, clipId)` validates once and captures a snapshot. Seek using arbitrary finite times. Loop time wraps into `[0, duration)` including for negative input. Non-loop time clamps. The host authors matching endpoints if continuity is needed. Use a null clip ID for the rest pose. `samplePose(scene, clipId, timeMs)` is the one-shot equivalent. Both return effective time and local transforms and world matrices in document order. Recompile after each accepted revision.

### Transactions

```js
import { applyEdits, sceneDigest, parseScene, serializeScene } from "@revinous/foundry";

export async function recolor(scene, id, baseColor) {
  const finish = scene.materials.find(m => m.id === id);
  if (!finish) throw new Error("Unknown finish");
  const result = await applyEdits(scene, {
    base: await sceneDigest(scene),
    edits: [{ op: "replace", table: "materials", value: { ...finish, baseColor } }],
  });
  return parseScene(serializeScene(result.scene));
}
```

`add` and `replace` take a full row and use its ID. `remove` takes an ID. A batch may touch each table and ID pair once. Adds append, replacements retain position and removals do not cascade. References resolve after all operations. Duplicate, stale, empty, no-op and invalid proposals fail. `ConflictError.actual` contains the current digest. `SceneError.path` identifies the affected field or row. Invalid JSON syntax throws `SyntaxError`.

`serializeScene` sorts property names and preserves array order. `sceneDigest` computes lowercase SHA-256 hex over the UTF-8 serialization using Web Crypto. Object key order does not affect identity. Array reorder or a numerically different generated mesh can change a digest. Compare saved documents across runtimes instead of rebuilding floating-point recipes. The digest identifies content, never the author or transaction.

Apply returns `{scene, parent, digest}`. Validate the host revision and digest again at commit. A host must retain a sequence number and operation ID to prevent replay after undo or concurrent writes. Keep previous snapshots for undo. This package performs no disk writes and owns no clock or database.

### Sampled deformation

An optional clip `meshSamples` array binds each cache to a mesh ID. Each entry has ordered `timesMs` and one local XYZ `positions` array per sample, in the original vertex order. Playback interpolates samples on fixed topology. Keep the editable film for these caches. GLB export rejects unsupported mesh animation to prevent silent loss. See [rig baking](RIGGING.md) and [dynamics](DYNAMICS.md).

### Trust boundary

Use plain JSON records and arrays from trusted sources. The library accepts in-memory data. Limit serialized size and structure before parsing external input. JavaScript object accessors, proxies, resource exhaustion and malicious programs are outside the validation contract. Do not execute arbitrary authoring scripts in the application process. The local demo binds to loopback and serves an allowlist of bundled files.
