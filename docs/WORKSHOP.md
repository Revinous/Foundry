# Foundry agent workshop

## Local organic authoring

Read the [photographic production runbook](PHOTOGRAPHIC-PRODUCTION.md) and [ecology operations](ECOLOGY.md). The private source adapter in tools/organic/direct.mjs connects the same Workshop operations to scoped libraries, named placements and hash-addressed source bakes. tools/organic/host.mjs accepts a trusted parent process policy over stdin for a verified native still. Neither file exposes a network endpoint. The caller is responsible for admission, review and consent. The reference and derivative grants are distinct.

The source host can expose a separate scoped authoring session for the [realism builders](ORGANIC-REALISM.md#local-implementation-and-evidence). Use the adapter only after the host resolves the brief and reference permissions. A private database, the exact brief and its reference lock bind every candidate. Missing visual context is reported separately. An edit never grants a review verdict. The default MCP server does not expose these operations.

```js
import { openOrganicWorkshop } from "./tools/workshop/organic.mjs";
import { resolveReferences, releaseReferences } from "./tools/organic/review.mjs";

const references = await resolveReferences({ scope, brief, supplied });
const host = openOrganicWorkshop({database, scope, brief, references, allowModeling:true});
try {
  const options = await host.call("discover", {query:"water"});
  const first = await host.call("create", {
    id:"inlet", base:0, request:"take1", builder:"environment", params:{wind:.3}
  });
  await host.call("parameters", {
    id:"inlet", base:first.revision, request:"take2", params:{wind:.17}
  });
  const {film,world,receipt} = await host.bake("inlet",2);
} finally {
  host.close();
  releaseReferences(references);
}
```

The host owns the film and world strings. Reuse the request ID for an exact replay. Start a new revision for a different edit. The source checkout guide in `tools/organic/README.md` describes granting scoped lookup, inspecting takes and restoring a retained candidate.

## Studio workshop

For [cinematic films](PRODUCTION.md#p7--direct-the-light-and-lens), inspect the director catalog and storyboard first. A direct operation such as `{"op":"look","shot":"shot-1","look":[{"frame":0,"keyYaw":-38,"rim":1.1,"aperture":0.01,"shutter":60}]}` replaces the whole lighting track for that shot. Retain existing keys you still need. Send an empty track to restore legacy lighting. Review the updated dailies and check the production digest, device and number of cinematic frames before delivery. The number counts draws with a look, so mixed cuts may have fewer cinematic frames than total frames.

See the [engine runbook](ENGINE-IMPLEMENTATION.md) for milestones and remaining limits. In dev.11, discover with query `program` for a working Creative SDK example. Pass its example as `program` instead of `recipe` to create, or instead of `parts` to add. Use `source` to inspect the saved definitions. Choose a generated part and supply `id` and `params` in a separate edit. This updates the whole group and refuses changes to membership, rig, material bindings or a conflicting hand-edited shape. Raw Studio and GLB representations store the evaluated result. Only the authoring journal preserves those controls.

For opted-in CUDA on a verified host, supply `--cuda` after the optional modeling flag and before the database, with a trace interpreter and private cache. Request `device: "cuda"` through trace. Default tracing stays on CPU. See the checkout's [diagnostics](../tools/workshop/RENDER.md).

The workshop is a local, source-only MCP server for an editable 3D draft. Ask for a technique by name or intent, apply a stroke, inspect an assembled pose and go back to a previous revision. Each server owns one scratch workspace. The host explicitly exports a chosen revision. Nothing in this server scores work, publishes a draft or configures an account.

## Film direction · source checkout

Enable this explicitly for an approved local workspace. Flags precede the absolute database path in the following order. Add the host's absolute preview interpreter after the database. Omit write grants for inspection. Keep the original asset and use a separate private workspace per production.

```text
node tools/workshop/mcp.mjs [--allow-modeling] [--film] [--video-pixels N] [--cuda] DATABASE [PREVIEW_PYTHON] [TRACE_PYTHON CACHE]
```

- **--film** exposes storyboard inspection and film discovery. With the preview worker it also provides dailies. **--allow-modeling** is required for direct edits. A launch without film keeps the old tool catalog.
- **--video-pixels N** is a separate host grant for delivery. Requires modeling, film, a file-backed database and the preview worker. N is the maximum width × height × frames per movie, not an aggregate spending limit. A 144-frame 1280 × 720 movie needs 132710400. The host still controls total work, time and storage. Session arguments never come from a tool. Host transport bounds currently include 48 MiB requests, 64 MiB encoded media, 60 seconds for dailies and ten minutes for movie generation.
- The private batch adapter accepts a trailing **--film** for direction and frame sampling. The caller owns the exact ordered snapshot history and renderer configuration. Only the durable MCP workspace can deliver a movie. No consumer is opted in by this change.

Call **history**, **discover** with query film, then **storyboard** to see bound clips, source, shot spans and the saved brief. Use the actual head for each write and a fresh idempotency key. Example argument objects for **direct** on an existing model at revision 1 follow.

```json
{"base":1,"request":"first","edit":{"op":"create","brief":"Reveal the turning globe and settle into a still portrait.","fps":24}}
```
```json
{"base":2,"request":"orbit","edit":{"op":"key","shot":"shot-1","frame":0,"camera":{"yaw":45,"pitch":10,"lens":48}}}
```

Pass an edit as **propose** to storyboard for a read-only diff. Changed spans use exclusive ends. Camera frames are local to a shot. Use append for a full new shot, revise for a partial replacement, move with a zero-based index and split for a cut. Splitting an eased interval bakes the interrupted curve into local keys to retain sampled framing. Replace that shot's keys for a new continuous move. Invalid patches and stale heads leave the journal unchanged. Use restore to branch from an earlier revision. A model change explicitly detaches the prior cut, which remains recoverable at the reported revision. No automatic rebinding.

**dailies** takes one to six distinct absolute frame numbers in requested order. The PNG sheet is read left to right, top to bottom, with two columns for multiple frames. Receipts include scene, film, frame numbers, image digest, device, camera and a hash of world matrices for mesh nodes. A matrix change is not proof of visibility. Use storyboard with frames and part for the named world matrix. Inspect the actual frames. This is author feedback, never an independent artistic score.

**render_film** takes base, request and width (640, 1280 or 1920). Repeating the exact request reuses the confirmed MP4. The same request with changed intent or another key for the same revision and size is refused. An interrupted reservation remains unresolved for host inspection. A confirmed worker rejection with no published bytes can be retried. Movie receipts reuse the same production hash as the storyboard. No argument sets a destination.

Collect with the host CLI. The first command saves an editable scene and cut for the [Film editor](PRODUCTION.md). The second copies the exact confirmed bytes, never re-encodes them. Both refuse existing destinations. Keep the journal for the original brief, source programs and prior edits.

```text
node tools/workshop/export.mjs DATABASE REVISION project.film.json
node tools/workshop/export.mjs DATABASE REVISION delivery.mp4 1280
```

### Stage an ensemble

With **--film**, use **storyboard** before staging. Source bounds use meters and the Y axis points up. Material IDs refer to the original asset, with color in linear RGB. This example assumes an animated model with a material named bronze. Choose the separation from the source bounds.

```json
{"base":1,"request":"duet","edit":{"op":"create","brief":"A duet in warm and cool metal.","instances":[{"id":"left","transform":{"translation":[-0.1,0,0]}},{"id":"right","transform":{"translation":[0.1,0,0]},"overrides":[{"id":"bronze","baseColor":[0.08,0.24,0.52]}]}]}}
```

Use **direct** with edit `{"op":"stage","instances":[...]}` to replace the placements while keeping the camera keys and compatible shot timings. Each instance references the current model. Choose a source clip by ID, omit it for the first clip or use an empty string for a rest pose. Animated copies share the **assembly** clip. Each can retime its source with an optional `clock`. Travel and visibility use stage time. Workshop limits the combined actor count to the Studio mesh-part budget. The [assembly library](ASSEMBLY.md) also accepts multiple different assets.

To have a partner wait for half a second, give that instance `"clock":{"phaseMs":-500}` on a non-looping clip. For a looping clip, use keyed holds instead. Compare source times and local pose fingerprints for matching actor IDs on the same frames in dailies. Confirm the action in the images as well. An actor can be enabled and still fall outside the shot.

History and edit receipts identify the source model. The staged storyboard, dailies, movie and cut revision identify the evaluated scene. The storyboard includes both digests. The original recipe and GLB exports remain source-only. Export a separate editable stage alongside the cut with the same revision.

```sh
node tools/workshop/export.mjs draft.db 2 duet.stage.json
node tools/workshop/export.mjs draft.db 2 duet.film.json
```

In Playground, choose **Stage** on any model or **Open** a saved stage. Duplicate an actor, move it in meters, adjust its finish, scrub the animation or add another local GLB, Studio recipe or scene JSON. **Save stage** keeps shared assets and placements. **Direct film** opens an evaluated snapshot in the timeline. Save the film separately to keep camera edits. Changing placements creates a different scene revision. A cut never follows changes to an incompatible stage automatically.

## Quick start

Use a Foundry checkout with Node 24, or Node 22.13+ with built-in SQLite. Run `npm ci --ignore-scripts` and `npm run build`. In your MCP client, choose the stdio transport and set the command to `node`. Supply the following as separate arguments.

1. Absolute path to `tools/workshop/mcp.mjs`.
2. For an explicitly approved modeling session only, add `--allow-modeling`. Omit it to inspect an existing draft read-only. A client must obtain a new decision before relaunching with write access. Never save this flag in a shared client profile. Ending the process ends its grant.
3. Absolute path to one private SQLite file in a host-controlled directory. Only a modeling session can create a new file. Reuse this path to reconnect to the draft. Keep separate files for unrelated agents and projects.
4. Optionally, an absolute Python interpreter with Playwright and local Chromium for interactive WebGL images. Use `-` to omit the preview worker when enabling tracing only.
5. Optionally, both the absolute interpreter from the [pinned offline setup](OFFLINE.md) and a dedicated absolute cache directory for Mitsuba.

A read-only session has no draft mutation tools and opens the file read-only in SQLite. Anyone granted read access can inspect the full recipe. Rendering can create temporary files and the optional tracing cache outside the draft. A privileged user configuring this local developer server is responsible for the approval decision. Nothing from a tool response, model argument or saved draft can elevate the session. Missing renderer arguments remove those tools from the list. A configured worker can still be unavailable. Errors do not grant permission to substitute different evidence. Restrict process lifetime, workspace disk use and supported interpreters at the host. The server expects a trusted owner of the local database. It cannot authenticate remote users and does not open a network socket. Use Node's standard SQLite implementation only in this standalone scratch editor. Syncore owns its run state, receipts, admission and promotion.

## First interaction

Call `history` first. Read the current revision before editing a saved draft. The following sequence assumes a new workspace and uses the actual arguments from the MCP client check. Every instruction that writes requires a base revision and a request key. Retry with the same ordered JSON and key after a lost response. A stale base, changed request or bad operation cannot supersede a draft. Branching appends a new revision and keeps the old branch readable. Use `history` to reconcile a completed edit with a newer head.

| Tool | Arguments or action |
|---|---|
| discover | `{"query":"ellipsoid"}` returns an editable example. Use an empty query for the index or `recipe` for the complete language. |
| create | Pass the returned example as `recipe` with `base: 0` and `request: "start"`. |
| inspect | `{"id":"piece"}` returns bounds, mesh topology, assigned finish and motion. |
| sculpt | `{"base":1,"request":"dent","part":"piece","brush":"inflate","points":[[6,10,8]],"radius":4,"strength":0.15,"symmetry":"x","refine":true}` |
| preview | `{"revision":2,"part":"piece","isolated":true,"yaw":35,"pitch":10}` |
| trace | `{"revision":2,"samples":16,"size":256}` returns a six-view image with a backend receipt. |
| restore | `{"revision":1,"base":2,"request":"back"}` creates revision 3 from the initial recipe. |
| pattern | `{"base":3,"request":"pair","id":"piece","copies":["twin"],"offset":[25,0,0]}` preserves separate part IDs. |
| edit | `{"base":4,"request":"tint","id":"twin","finish":["#0e3156",0.8,0.3]}` keeps the other part's finish. |

Use `add` to append new part rows, materials and joints. Use `animate` to bind static components or revise a joint's keys. The compiler checks timing, motion closure and rig membership. `pattern` accepts a rotation, linear increment, cubic displacement curve and alternating materials. `sculpt` supports symmetric rest-space inflate, carve, pinch and smooth with optional local refinement. Inspect posed bounds separately from rest-space brush coordinates. `discover` with `physics` provides examples including a tumbling tile. Scrub from the original revision using `simulate`, then save a selected pose using `bake`. Use `source` only when the complete recipe is needed. See the source checkout for [render settings](../tools/workshop/RENDER.md) and [simulation and export limits](../tools/workshop/PHYSICS.md).

## Host handoff and verification

Run these from the repository. The Python test client additionally uses the Python MCP SDK. Interpreter paths for the optional trace worker are local to the host. Outputs require fresh names. The last command builds a scripted example in a new directory, exercises ten edits and verifies export after reconnecting.

```sh
node tools/workshop/export.mjs draft.db 5 draft.glb
node tools/workshop/export.mjs draft.db 5 draft.json
node tools/workshop/export.mjs original.db 1 drop.glb rigid-spec.json
python -B tools/workshop/check.py
python -B tools/workshop/iris.py iris-output
```

Both Python clients accept `--trace PATH_TO_PINNED_PYTHON`. These examples run without an AI provider. The rigid timeline is an export of an original revision with a simulation spec. Baking a pose alone does not export a timeline. Cloth supports pose baking and scrubbing. The rigid solver supports translational motion of spheres and axis-aligned boxes against static obstacles. Planar box tumbling uses spinZ and the floor only. General 3D rotation and cloth self-collision remain open.

## Delivery plan

A capable agent should be able to discover a technique, try it on a working copy, inspect a close-up, evaluate an alternative and recover the exact earlier scene. The application retains control of permissions, budget and publication. A developer demo qualifies only its own configuration. Use the table to track what still needs a live consumer test.

| Phase | Capability | Depends on | Evidence required to mark it working |
|---|---|---|---|
| A | Persistent interactive session | Studio v1 | Reopen exact source and motion, branch, restore, reject stale and concurrent writes and survive a bad operation. |
| B | Agent MCP | A | A real stdio client initializes, lists and calls tools, receives errors and an image, reopens across processes. No user paths or executable code in tool input. |
| C | Tool discovery | Studio guide | Search by artistic intent, fetch signature and working examples, and execute a returned example against the compiler. |
| D | Art direction and GPU preview | Existing viewport | Agent chooses framing, pose, lighting and component isolation. Check changed pixels, renderer identity and actual hardware separately from software. |
| E | Sculpting and experimentation | Existing geometry compiler | Localized sculpting, symmetry and refinement on a copy. Preserve unselected parts, animation and materials. Roll back a failed stroke. |
| F | Procedural modeling | A and C | Compose, reuse and vary geometry through bounded structured operations. Inspect generated parts. Preserve explicit IDs, attached motion and edit history. |
| G1 | Path tracing | Existing offline adapter | Verified independent CPU capture accessible through the same session. Distinguish configuration, backend and geometry in receipts. No simulated GPU claims. |
| G2 | Cloth and rigid bodies | Existing geometry compiler | Reproducible time samples, pinned constraints, collisions and settled motion. Bake a selected pose to an editable scene and inspect the GLB. State solver limits. |
| H | Syncore integration | A through G | Give only scoped workshop operations to the artist, keep independent reviews blind, reconcile receipts and prove a restarted installed run with live Astra. |

## Mediated full workshop access

The developer adapter in `tools/workshop/batch.mjs` uses the same tool implementations as the standalone MCP server. A trusted host owns the history, supplies request identifiers, authorizes writes and validates returned image receipts. The adapter accepts one host request over standard input in a fresh process by default. Add `--persistent` after the modeling flag to exchange newline-delimited requests with one private worker for the lifetime of a single invocation. Always supply the full acknowledged history, including binding envelopes. Matching prefixes are reused, divergent tails are replaced, and the renderer configuration remains fixed until exit. EOF releases resources. Never expose the launch options or the raw request to a model. The artist supplies just the sequence of tool names and arguments. Use `discover` with `{"query":"tool:animate"}` in this adapter to see the actual installed argument schema without host-owned fields. Request one image at the end of a batch so the next turn can inspect it.

Syncore's local native Studio is the first consumer. **Full workshop** allows building from the first draft and later refinement for one approved run. Standard remains the default. A paused build requires a new choice. Agent previews can guide the next edit. The consumer owns independent review, retention and export. A developer checkout with both optional renderers exposes all 15 operations. A separate operator must provide a verified runtime. Installed distribution and live provider qualification remain open.

## Inspect animation and repair contacts

With film enabled, call `clearance` with the cut revision and groups of source mesh node IDs. A group checks every A against every B across all actors. The result includes scene and production hashes, frame count, actor IDs, and each touching pair with first and last frame, affected frame count and one world-space witness in metres. For example:

```json
{"revision":7,"groups":[{"a":["handle"],"b":["lid","rim"]}]}
```

For a targeted look, request `dailies` in the desired playback order. The optional view isolates the specified parts across matching actors, with stable framing for that sequence. Angles are in degrees. The view in the receipt describes the inspection. The cameras in the sample metadata still describe the original shots.

```json
{"revision":7,"frames":[18,19,20,21],"view":{"actor":"west","parts":["handle","rim"],"wireframe":true,"yaw":35,"pitch":15,"zoom":1.3}}
```

Use `direct` with `edit.op` set to `reshape` and `parts` containing source IDs and complete replacement shapes of the same kind. Changes apply to all instances of the shared source. Keep `base` current and supply a fresh request ID. Review the new revision without an inspection view before export.

The library equivalent is `inspectClearance(scene, timeline, groups)` on the evaluated scene and a timeline compiled from that scene. Use the expanded node IDs there. Checks include deformed and hidden triangles at integer frames. They report surface contact, including touching faces. They cannot certify containment, positive minimum distance or swept motion between frames. Missing parts, incomplete scans and resource overruns must block a required check.

## Shared boundary

Independent work can begin on C/E, D/G1 and G2 alongside A/B/F. The workspace host owns persistence and authority. Adapters receive sanitized data and return a candidate or image. Validate every candidate with the real Studio compiler before changing the draft. Keep separate immutable revision, geometry and render identifiers. Agent inspection never grants permission to change the retained best. Keep experiments out of the npm runtime until the distribution inventory is reviewed.

## Quality and comparisons

Use archived recipes and independent fixtures to test mechanics without a provider. For live qualification, keep the same briefs, score thresholds, reviewer isolation, preference tests, renderer identity and usage accounting. Compare both reviews, duration, calls, token use, failure counts and the actual tools exercised. Additional creative camera angles are exploratory. Keep the paired comparison views equivalent. Treat software fallback, a single attractive still and reviewer disagreement as distinct outcomes. Professional and exceptional acceptance remain separate. Claim extensive coverage only after demonstrating varied subjects, difficult cases, recovery and repeatability.

## Qualification for autonomous use

A listed operation is available for experimentation within its grant. Autonomous completion requires seven checks per operation, exact implementation digest and model. Different controls on one builder cannot inherit each other's proof.

| Required stage | Verified fact in one run |
| --- | --- |
| implementation | Rebuild the pinned implementation from source inputs. `source` and `rebuilt` equal the implementation digest. |
| discovery | A live model selected the operation without a supplied edit. Bind the returned `catalog` and `selection` digests and verify `unaided`. |
| understanding | Verify the same `selection`, its `rationale` and observed respect for `limitations` against the actual schema. |
| execution | A valid `grant` allowed the same `selection` to produce different `before` and `after` artifacts. Require `isolated` attribution. |
| observation | Bind the exact `after` artifact to its `render` and the model's `inspection` of that render. |
| refinement | Bind `before`, `after`, `render`, `review` and `retained`. Verify an `independent` verdict of `improved`. Ties and losses keep the predecessor. |
| persistence | Verify that `reopened`, `restart` and `handoff` reproduce `after` with zero `duplicateCalls`. |

Call `integrationStatus({capability, implementation, model}, receiptHashes, resolve)` in `tools/qualification.mjs`. The synchronous host resolver must authenticate the original receipts, their lineage, authority, grant, provider usage and independent subject provenance. Return a normalized fact with `receipt` matching the requested digest, the three binding fields, `run`, `subject`, `stage` and the stage fields above. Use lowercase SHA-256 for the receipt IDs and all artifact identifiers. Keep the rationale and limitations as text. Only the host can attest the three boolean predicates. Reject unsupported conclusions before projection. Never pass an agent-authored summary as the resolver's output.

One complete run still needs generalization. Require all seven gates for another independently sourced subject in a different run. A second angle or a different file digest does not prove a second subject. Inspect `outstanding` for the best individual run and `generalized` before reporting progress. Use `fully_integrated` as the sole completion result. Still preferences do not establish photographic quality or motion.

Use `releaseScope({claims, implementation, model, resolve})` for a private catalog check. Each claim has one `capability` and its `receipts` digest list. Unknown, repeated and unsupported claims fail. Operations absent from claims stay open. The inventory covers the source Workshop and its advertised controls, including separately granted builders. It does not grant permission, infer installation or certify hidden provider features. The public release check supplies no private verifier, rejects package-level `autonomousCapabilities` claims and records zero autonomous passes even when packaging succeeds. Keep private receipts outside the public repository.

Read-only tools can contribute to a parent task. Verify that the returned information enabled an attributable improvement to that task without mutating the inspected source. A discovery response on its own cannot qualify a tool. A trial report's legacy `autonomous` count measures runs accepted without human intervention only. Neither it nor a completed Humans log can replace a capability receipt. Both expose a separate `qualification` record with all gates open until an evidence-bearing host evaluates them.

Where the private engine is present, `privateCanvasScope()` verifies its authority inventory and applies the same gate to the advertised creative controls. Its implementation binding covers that registry including source digests. Keep that report local. A public source release excludes the private inventory entirely.

### Registered capture builder

The opt-in `capture` builder consumes a host-owned `capture.json` in the private Workshop folder. Use the decoded mesh, texture and registered response maps described in `modeling/character/scan.mjs`. The host pins the exact bytes in `capture.master`, matches `capture.scope` to the session, sets a UTC expiration in `capture.expires` and separately grants `derive` and `disclose`. Only an approved derivative and structured controls are intended for the model. Keep source paths, scans and grants private.

The builder fits a fixed camera and exposes material controls. An optional digest in `capture.registration` pins a local `registration.json` with the original capture digest and registered eye or color data. Omit unsupported measurements. The model cannot supply its own registration or edit the source. A registered repair may still fail because of insufficient evidence. Rebuild from the original and compare with the retained revision.


### Mechanical timepiece

Discover the **timepiece** builder with a query for “mechanical”. Use a modeling-enabled Workshop session to create a dial and inspect the baked film at different times.

```js
await host.call("create", {
  id: "chronometer", base: 0, request: "first", builder: "timepiece",
  params: { dial: "ivory", finish: "steel", elapsed: 36632, speed: 10 }
});
const {film} = await host.bake("chronometer", 1);
const {scene} = JSON.parse(film);
const pose = samplePose(scene, "movement", 1000);
```

Import `samplePose` from the Foundry entry point. The four-second, 24 fps shot starts at 10:10:32 by default. The `elapsed` control sets the starting second on a 12-hour dial (0–43200). The `speed` multiplier (0.1–60, default 1) drives all three hands and both visible wheels. The 12-tooth pinion follows the seconds hand and drives the 24-tooth wheel in reverse at half speed. Motion is kinematic. The exposed gears illustrate the drive ratio and do not simulate a complete escapement or predict manufacturing tolerances.

Use `diameterMM` (18–600, default 52) to scale the whole assembly. Choose `midnight` or `ivory` for the dial and `gold` or `steel` for the finish. Use `polish` (0–1) for satin through mirror highlights, `oblique` (−60 to 60 degrees) for yaw and the shared grade controls for the shot. Change any of these via `parameters` against a saved base revision.
