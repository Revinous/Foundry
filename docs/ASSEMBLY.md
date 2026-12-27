# Assemble a stage

One source asset can drive several actors. Each actor has its own placement, parent, clip,
finish overrides and visibility. This TypeScript API runs locally with no asset loader or network.

```js
import { createAssembly, openAssembly, createProduction } from "@revinous/foundry";
import { balance } from "@revinous/foundry/examples/balance";

const stage = await createAssembly({
  assets: [{ id: "mobile", source: balance(), provenance: "Foundry balance example" }],
  collections: [{ id: "foreground", visibility: [
    { timeMs: 2000, visible: false }, { timeMs: 2500, visible: true }
  ] }],
  instances: [
    { id: "table", transform: { translation: [0, .85, 0] } },
    { id: "west", parentId: "table", assetId: "mobile", clip: "rock",
      transform: { translation: [-.25, 0, 0] } },
    { id: "east", parentId: "table", assetId: "mobile", clip: "rock",
      collection: "foreground", transform: { translation: [.25, 0, 0] },
      overrides: [{ id: "copper", roughness: .1 }] }
  ]
});

const reopened = await openAssembly(stage.save());
const production = await createProduction(reopened.scene());
const cut = production.start("assembly", 24);
const still = production.compile(cut).sample(48);
const east = reopened.paths.find(item => item.id === "east");
console.log(east.path, still.pose.nodes.find(n => n.id === east.nodes.weight).hidden);
// table/east true
```

## Source changes

```js
const replacement = reopened.draft().assets[0];
replacement.source.materials[0].metallic = .4;
replacement.provenance = "Balance example with brushed copper";
const review = await reopened.previewUpdate(replacement);
console.log(review.affected, review.before.source, review.after.source);
// Review both actors before applying the exact proposal.
const revised = await reopened.applyUpdate(replacement, review);
```

The review binds both assembly revisions, affected instance IDs, source and derivative digests,
and provenance. Application validates the proposal again and returns a fresh assembly.
Invalid or stale updates leave the earlier stage intact. The host decides who may approve.
The caller provides provenance and any usage rights. SHA-256 checks detect mismatched
content and are independent of author identity. Keep the saved assembly alongside the
[film project](PRODUCTION.md). Film and GLB contain the evaluated scene. Editable source
clips, including original joints, and links between copies live in the assembly.

## Direct independent movement

Keep a single editable source. Let the first actor lead and its partner pause,
then catch up, without changing the camera, joints or material bindings.

```js
const duet = reopened.draft();
const west = duet.instances.find(i => i.id === "west");
const partner = duet.instances.find(i => i.id === "east");
west.clock = { phaseMs: 250, speed: 1.2 };
partner.clock = { keys: [
  { timeMs: 0, sourceMs: 0 },
  { timeMs: 600, sourceMs: 0 },
  { timeMs: 6000, sourceMs: 6000 }
] };
partner.travel = [
  { timeMs: 1500, translation: [.19, .03, 0] },
  { timeMs: 3000, translation: [.25, 0, 0] }
];
const performance = await createAssembly(duet);
console.log(performance.actorTime("east", 500)); // 0
console.log(performance.actorTime("west", 500)); // 850
```

- A clock maps stage milliseconds into one actor's source. Speed defaults to
  one and phase to zero. Zero speed freezes the source. A negative phase
  wraps for looping sources and holds the starting pose for a one-shot clip.
- For exact beats, use `keys` instead of phase and speed. Begin at stage zero.
  Increase stage time, and keep source times level for a hold or increasing
  for movement. The actor holds at its last clock key. A looping source can
  repeat beyond its duration. Keep source times unwrapped. Reverse movement
  requires an authored reverse clip. Linear tracks must meet at a wrap.
- `travel` is independent linear translation on stage time, in parent-space
  metres. A later first key implies a starting key at the instance's placement.
  The final position holds. A group or a still prop may also travel.
- Adding a clock or travel gives the stage a finite playback interval. Its
  duration defaults to the longest actor clip. Set `durationMs` explicitly
  for a different duration or a static cast. Visibility and travel keys stay
  on the stage timeline. Playback bakes the crossed source keys, rate changes
  and holds into the scene. Times that collide in GLB precision, and clock
  expansions above 250,000 output track keys, are rejected before delivery.
- Workshop takes these same instance fields on `direct` create and stage edits.
  `storyboard` and `dailies` samples give each actor's ID, source time, local
  transform digest, root translation and visibility gate. Compare the local
  digest at several beats and check the actual images. Local hashes exclude
  placement, finish and camera, and do not measure visual salience or occlusion.

## Boundaries

- IDs use the [scene format](FORMAT.md). An instance without an asset is a transform group.
  Use `paths` for actor paths and evaluated node IDs. Sibling reordering leaves identities
  intact. Reparenting changes the enclosing path. Mesh arrays are shared per asset ID.
- Use `draft()` to get a detached document for intentional stage edits and `createAssembly(draft)`
  to validate it again. Use the guarded update API when replacing a source. The guard rejects
  removal of an embedded texture or detachment from a painted node. It cannot assess image quality.
- `scene("render")` is the default. `"source"` and `"proxy"` are also available. Provide complete
  mesh sets keyed by source mesh ID for proxy or render substitutions. Missing variants use
  source geometry, reported by a null digest in `catalog`. The caller supplies these meshes.
  All variants and overrides undergo validation, including required UV bindings.
- Each actor opts into one clip by ID. Omit it for rest. Without travel or a clock,
  actors share the original duration and loop setting. The stage exposes a single baked
  `assembly` clip, or none if static. Set stage `durationMs` for visibility-only animation.
  Visibility starts true and changes on exact step keys. Actor, parent and collection
  visibility must all be true to draw. `sample(timeMs)` evaluates the same clip as film playback.
  GLB players use stepped zero/unit scale on dedicated wrappers. Foundry reconstructs the
  visibility track and keeps actor transforms invertible while hidden.
- `test/assembly.test.mjs` exercises update, reopen, GLB validation and independent Three.js
  playback. These are local engine checks. They do not establish installed host support,
  artistic acceptance or independent authoring of rigs and simulations.
