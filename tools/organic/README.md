# Organic review adapter

Use this source-only host for the [R11, R19 and R20 checks](../../docs/ORGANIC-REALISM.md). Run from the repository root after the TypeScript build. The trusted host supplies local paths, authenticates authors and reviewers, controls disclosures and resource use, and supplies the technical and usage receipts. Keep the private journal and all media outside the repo. The CLI has no network, credential or model client.

## Inspect existing output

```powershell
node tools/organic/review.mjs inspect ../inlet.film.json ../inlet.world.json ../inlet-frames ../inlet-video
node tools/organic/review.mjs compare ../control.json ../challenger.json
node --test test/organic-review.test.mjs
```

The last argument to inspect is optional for frame studies. Use a dash in the world slot for default studio lights. A take document for compare is a JSON object like this.

```json
{"film":"../inlet.film.json","world":"../inlet.world.json","frames":"../inlet-frames","video":"../inlet-video"}
```

Inspection checks the saved production and sidecar, renderer identity, time samples, native execution markers, frame and movie hashes against the trace and delivery receipts. It reports sample cost. Comparison flags changed camera, lighting, timeline, runtime, world or quality policy. Changed pixels indicate only that output changed. A host must separately validate playback, physical checks and content. These are integrity checks on trusted local files, not signatures. Receipts do not prove the reviewer saw pixels.

## Ask for permitted visual context

The three reference roles are scale and illumination, close surface appearance and motion. Scope each grant to the project and purpose. The host should remove incidental metadata and filter disallowed content before supplying bytes. Hash the actual approved media. Rights apply to visual context and independent review only. No identity transfer, training, asset reuse, export or sharing with other services follows from this approval.

A local example reads one already authorized file. The two missing roles stay open.

```js
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolveReferences, contextFor, releaseReferences } from "./tools/organic/review.mjs";

const brief = "A misty morning at the shore", scope = "my-project/reference-review";
const bytes = await readFile("../my-own-shore-photo.png");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const supplied = [{
  role:"scale", id:"shore", source:"my photo", terms:"private viewing",
  camera:"35 mm equivalent", uncertainty:"exposure unknown", bytes, sha256,
  rights:{scope, context:true, review:true, retention:"session",
    receipt:"host-grant-177", expires:"2030-01-01T00:00:00Z"}
}];
const refs = await resolveReferences({brief,scope,supplied});
console.log(refs.missing);
const approvedImages = contextFor(refs,scope,brief);
// Attach approvedImages only within the authorized context. Drop copies after use.
releaseReferences(refs);
```

For the local references command use the same JSON fields, replacing each bytes property with a trusted local file property. Call `node tools/organic/review.mjs references ../refs.json`. Without a matching grant, the tool abstains from using the material.

A connected consumer can supply two explicit hooks. Supply only approved queries. No original brief or scene is sent to these hooks. Requests use opaque catalog IDs. The host resolves them within its own allowlisted collection. No URL returned by a search is opened by Foundry.

```js
const refs = await resolveReferences({brief,scope,supplied,
  permission:{scope,lookup:true,request:true,receipt:grant.id,expires:grant.expires,
    queries:{surface:"wet granite close-up",motion:"small sheltered lake waves"}}},
  {
    lookup: ({scope,role,query,receipt}) => catalog.lookup(scope,role,query,receipt),
    request: ({scope,id,sha256,receipt}) => catalog.readAuthorized(scope,id,sha256,receipt)
  });
```

Lookup returns records just like supplied items, excluding bytes. Request returns Uint8Array. An unauthorized supplied item never triggers a replacement lookup. Missing permission, ambiguous results or uncertain rights leave the role pending. A hash mismatch refuses the data. Records keep the digest, provenance, scope, assumptions and grant IDs. The adapter does not persist reference media. Release the context after the session and reauthorize when reopening. Changing the reference grant or plan requires a new review folder. Old independent verdicts remain intact.

## Freeze and refine

The runnable synthetic integration [test](../../test/organic-review.test.mjs) includes a minimal plan, controls, correction and reviewer host. It simulates media headers, logs, provider responses and costs. It exercises actual Foundry validation, source editing, time sampling, hashing, admission, restoration and replay. It cannot establish photographic realism.

1. Freeze a plan with trial ID, scope, brief, style, action, author, protected material or node IDs, decisions, constraints, unresolved questions, checks, native frame numbers, target, budget and initialUsage. Map each of the eight exported criteria to its brief-specific question in rubric. Set target to at least 80. Exceptional work requires 85 and every required answer. Supply the initial take as base, and a distinct matched control as negative with take, criterion and first and last affected frame. Include complete video receipts. One trusted writer owns each folder.
2. Run `node tools/organic/review.mjs freeze DIR PLAN.json REFS.json`. Status takes the same arguments. The ledger is append-only and hash-linked. Reference gaps allow local proposals but block live evaluation. The local host must protect the directory, prevent truncation, authorize access and reserve its own resources.
3. Run `node tools/organic/review.mjs propose DIR PLAN.json REFS.json REQUEST.json`. Request contains defect, edit and estimate. Defect requires take ID, criterion, severity required, first and last frames, evidence PNG digest for first, target material ID, observation, cause and expected visible change. A single edit has field and value, for example `{"field":"roughness","value":0.42}`. Supported fields are baseColor, clearcoat, clearcoatRoughness, roughness, anisotropy and metallic. Shared, missing, protected or unsupported targets are refused. The proposed film and new world binding are separate files. The retained master is unchanged.
4. Use the host API below for independent evaluation. Review is deliberately unavailable as a CLI self-approval command. On failure, investigate the returned blocker or choose a different bounded correction. To roll back to the original pointer run `node tools/organic/review.mjs restore DIR PLAN.json REFS.json "reason"`.
5. For a predeclared matrix run `node tools/organic/review.mjs report MATRIX.json`. Supply matrix as an array of unique trial IDs and runs as an array of objects with id, folder, plan and refs paths. Preserve the matrix digest before generating results. Missing trials remain in the denominator. Distinct IDs should encode separate seeds and briefs. The host is responsible for holdout secrecy, independent seeds and enforcing the preregistered digest.

```js
import { openReview } from "./tools/organic/review.mjs";
const session = await openReview(directory,plan,refs);
const proposal = await session.propose(defect,edit,estimate);
const decision = await session.evaluate(proposal.op,host);
const summary = await session.inspect();
```

The host exposes an authenticated identity different from the author. Methods are asynchronous.

For a locked matrix, set matrixDigest in each plan before freezing it to the SHA-256 of compact JSON for the ordered array of trial IDs. The report refuses any changed order or membership for those plans. Omission keeps exploratory reports possible, without a preregistration claim.

- render(draft) returns frames and video directories plus usage. Use the existing trace and delivery workflow on draft.film and draft.world. Keep old folders intact.
- verify(candidate, checks) returns take equal to candidate.proof.id, receipt as an external report SHA-256 and checks keyed by requested technical test names. Independently verify all requested tests, including actual decode and contact evidence. Never copy a generator assertion into this result.
- screen(packet, remaining) shows three unlabeled shuffled movies at full speed. Return items with token, fullSpeed true, frame and motion. Do not give the reviewer the host-only budget, role mapping, previous scores, generator identity or original filenames. The host must strip identifying metadata.
- assess(packet, remaining) receives screens with full-resolution image bytes at the selected times, previous motion observations and granted reference bytes. Return items with token, score and eight answers with criterion, verdict, confidence, frame, observation and remedy for failures. Verdict is pass, optional, block or unobserved. Confidence is high, medium or low. Missed seeded failures, weak evidence, regressions and unobserved criteria keep the previous revision. Optional suggestions alone do not block.

Budget and estimate use elapsedMs and tokens. Every render, screen and assess result includes usage with a distinct receipt ID, elapsedMs, tokens, interventions and optional peakRam, peakGpu and temporaryBytes in bytes. Include failed work in the measured totals. Charge setup, independent technical checks and encoding to render or the initial receipt. The consumer enforces spending during external operations. The adapter checks admission and receipts between stages. An interrupted operation blocks replay. Use `session.reconcile(op, aggregateReceipt, reason)` only after the host establishes the complete actual usage. This abandons that attempt. It cannot silently trigger another call. A completed replay reads verified evidence. Only retained accepted work has a cost per accepted second.



## Pinned still workflow

The local host owns files and may call `direct(root, settings, request)` from direct.mjs. This reuses the organic Workshop database. Start with a private directory owned by one study. Keep the database and hash-addressed results there. Supply the brief, scope, builder and explicit authoring permission as host values.

```js
const config = {scope:"study", brief:"Warm winds across a meadow", builder:"meadow", authoring:true};
const catalog = await direct(root, config, {action:"discover"});
const draft = {identity:catalog.identity, id:"draft1"};
const response = await direct(root, config, {
  ...draft, action:"author", edit:"first", revision:0,
  params:{detail:"production", botanicalDetail:"fine", patchiness:.55}
});
const source = await direct(root, config, {...draft, action:"bake", revision:response.revision});
```

A trusted parent starts host.mjs as a one-shot child and sends the root, config and request on stdin. A separate host-only render policy on bake selects the pinned interpreter and device, exact frame and sampling, a timeout and the installation digest. It does not accept a renderer command from an artist. Inspection rechecks hashes and archived source bindings. A mismatched recipe requires a new revision. A model cannot sign a verdict. The companion director owns admission, protects the prior best and keeps outcomes and pending attempts. Keep paths and rendered data out of public packages.

Catalog entries in library.mjs have an ID, kind, title, publisher, source, content SHA-256, local file, terms, attribution and expiring rights with scope, receipt and explicit uses. A metadata query never opens the file. The host grants a byteLimit per file, supplies referenceIds or a list of placements (id, assetId, translation in metres, optional quaternion), and supplies a physical measurement (axis index, metres and tolerance) for models. Scene imports are static, metric and loss-checked. Two placements of the same model reuse underlying geometry. Original data remains external. Model derivative rights do not authorize SDK disclosure. The host must separately permit and verify that use. A changed catalog must be rediscovered. No network search, extraction of scripts, automatic licensing decisions, arbitrary animated imports or scanned-person entitlement is provided by this host.

See [the runbook](../../docs/PHOTOGRAPHIC-PRODUCTION.md) for remaining qualification. A saved master is distinct from a renderer receipt. Replay an old render from its archived film, world and exact renderer. Never use a new build's output as evidence of old pixels.


## Scoped portrait edits

In the source checkout the trusted host can restrict a humanoid Workshop session to one saved master and a list of controls. A full author can still create and change the entire recipe. Always use a host-owned grant for regional jobs. Do not forward permission fields from the proposal. An authoring grant does not grant disclosure or acceptance.

The example starts with a previously authored, authorized portrait A at revision 1. Discover again when the grant or catalog changes. Use the exact returned control values, including resolved profile defaults.

```js
const base = {scope:"study", brief:"Two clothed adult portraits", builder:"humanoid"};
const readCatalog = await direct(root, base, {action:"discover"});
const prior = await direct(root, base, {
  action:"inspect", identity:readCatalog.identity, id:"A", revision:1
});
const config = {...base, authoring:true, portraitGrant:{
  id:prior.id, master:prior.portrait.master, controls:["fullness"]
}};
const catalog = await direct(root, config, {action:"discover", query:"mouth"});
const request = {
  action:"region", identity:catalog.identity, id:prior.id, revision:prior.revision,
  edit:"mouth-1", target:prior.portrait.target, region:"mouth", control:"fullness",
  unit:catalog.builder.params.fullness.unit, expected:prior.portrait.values.fullness,
  value:1.1
};
const candidate = await direct(root, config, request);
```

The host checks the master, revision, source, current control value, unit, range and evaluated changes. `mouth` exposes `fullness` (ratio), `vermilion` (strength), and on version 2 portraits `bowHeight` and `lowerCushion` (millimetres). `skin` exposes `complexion` (strength). The target is a revision-specific digest. Inspect again after every change. Replay the identical request with the same edit ID for its saved receipt. A new request cannot reuse a stale target. Retain the original revision for undo. Bake and inspect the candidate before seeking review.

Old records do not contain a portrait binding. Inspection first reproduces the old proof to derive one without writing the row. This can take a local build. A changed builder that cannot reproduce the old proof leaves the record unavailable for editing. The character master identifies one saved recipe lineage. Two independent portrait recipes in one Workshop do not constitute a multi-actor film. The developer host currently exposes the regional operation locally. No installed UI, unprompted agent discovery or artistic acceptance is implied.

Use `current:true` on inspection to require the latest revision before proposing a change. Historical inspection remains available without this option. Version 2 receipts include `portrait.correspondence.anchors` with head-local metres and pose samples. Bind by master, name and fresh target. Check the inspected version and values as well as the discovery catalog. Version 1 does not expose the new shape values. Switching detail is a deliberate whole-recipe operation requiring modeling authority, never part of a region grant.
