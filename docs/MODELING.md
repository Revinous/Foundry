# Modeling adapters

The optional Node.js entry point `@revinous/foundry/modeling` creates **proposals** for a host to inspect and commit. The host supplies an adapter, an application-private operation directory and approved recipe bytes. Model requests contain opaque IDs and an exact edit scope. The browser demo can inspect the resulting GLBs. Modeling runs separately.

## Reproduce the checks

Run `npm ci --ignore-scripts` and `npm test`. The default suite exercises the non-executing reference adapter, revision checks and journal recovery. For real solids, supply the [pinned mmcad Wasm module](https://github.com/Mediocre-Maker/mmcad/blob/5285aff305ff97807f040987886af33ce59b3682/wasm/forma.wasm) locally. Foundry never downloads it.

```sh
node tools/check-modeler.mjs /path/to/forma.wasm
```

The check creates an original two-piece assembly twice, adds a host-owned clip, changes only the arm, compares all other properties, verifies the GLB in independent readers, reopens the journal and exercises cancellation and resource limits. It removes its disposable journal. See [verification status](STATUS.md) for the separate local benchmark models.

## Integrate

Use an existing private directory owned by your application. Treat the adapter code and allowlist as trusted. Authorize the exact source, base digest, operation type and target before adding an entry. Use immutable scenes and plain data.

```js
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createModeler, mmcadAdapter } from "@revinous/foundry/modeling";

const adapter = mmcadAdapter(await readFile(wasmPath));
const grant = { capability: "create", base: null, target: null };
const source = Buffer.from('units(m)\nBlock = box(1,2,3) | mat("Clay",color=(0.8,0.5,0.1))');
const assets = new Map([["block", { ...grant, source }]]);
const client = createModeler({ directory, adapter, assets, enabled: ["create"] });
const command = { ...grant, asset: "block", operation: randomUUID() };
// Save the operation ID before submission. Retries must use the same ID.
const { scene, receipt, glb } = await client.run(command, null, { signal });
```

Use a fresh approval entry with `capability: "revise"`, `target` equal to the selected node ID, `base` equal to `receipt.manifest.snapshot` and the complete revised recipe. Enable `revise` and call `run(nextCommand, scene, { signal })`. Compare the current host revision and operation ID again before installing the result.

| Adapter | Capability | Approved input |
|---|---|---|
| `geometryAdapter(limits)` | create | UTF-8 [native design](GEOMETRY.md) JSON with recipes in place of mesh arrays. |
| `geometryAdapter(limits)` | revise | UTF-8 JSON with `version: 1` and either `geometry` containing the replacement recipe with the original mesh ID and name, or `modifiers` applied in order to the approved mesh. |
| `sceneAdapter()` | create | Canonical Foundry scene JSON. Loads existing geometry without running a program. |
| `sceneAdapter()` | resize | JSON with positive XYZ `scale` and a local XYZ `center`. Rewrites positions and transforms normals by the inverse transpose. |
| `mmcadAdapter(bytes)` | create | UTF-8 Forma-Pipe recipe. Strict scene evaluation with explicit finishes and full-scene GLB export. |
| `mmcadAdapter(bytes)` | revise | Re-evaluates a full recipe and accepts a geometry change on only the approved drawable. |

Every edit passes through the existing scene transaction. Mesh IDs, labels, component bindings, ordering, transforms, pivots, material values, images, motion tracks and other geometry must survive. The engine can return static geometry for a host-animated scene. Only the target mesh is applied to the existing scene. An incompatible clip, new binding, disappearing attribute or second modified mesh blocks the result. Split a shared mesh explicitly before editing one instance. A changed component order or newly introduced object requires a separate mapping or a new scene. Foundry never matches by color or chooses the nearest name.

## Execution and recovery

The `foundry-model-1` contract pins adapter name and version, source hash, asset, operation, target, capability and base. `run` returns the candidate, derivative, replay status and a receipt. The operation directory retains the exact recipe, request, canonical snapshot, derived GLB and outcome. Keep the base archive as well, especially for delta recipes. The host controls retention. Treat this folder as sensitive and do not expose it through a web server.

- Concurrent duplicates on one client share a job. A second process finds either an existing receipt or a pending operation. Repeated delivery of a committed request verifies the stored bytes and returns the prior result. The same ID cannot be reassigned to a different input.
- Completed failures remain recorded. Correct the input and obtain a new approved operation for an intentional retry. A missing outcome after an interruption is ambiguous. Reconcile the retained files with the host before authorizing further work. No automatic replay or promotion occurs. File flush and rename protect against process interruption. This is a single-machine journal, without distributed leasing or power-loss certification.
- Use `reopenModel(directory, operation)` to check an archive and recover its source, scene, receipt and GLB without enabling execution. Disable a capability by excluding it from the next client's `enabled` list. Signal in-flight work separately. Aborts are honored before publication starts. An already publishing job must be reconciled by ID.
- The trusted Node bootstrap starts a fresh child using an empty supplied environment, a private temporary working directory, script read permission, no native addons and a fixed argument list. It sends the pinned binary and the recipe over stdin. The guest runs without WASI, imports, network functions, filesystem functions or inherited environment access. Its writable scratch space is private linear memory. After strict evaluation, the parent checks the acknowledgment and output digest before GLB import. A reserved name is a recipe error. A failed solid check is a geometry error. There is no relaxed fallback.
- The host may override `timeoutMs` (30000), `memoryMiB` (256 for Wasm linear memory), `sourceBytes` (256 KiB) and `outputBytes` (32 MiB, also bounds the evaluation summary). The child uses a 96 MiB V8 old-space ceiling. The wall deadline kills the worker. CPU time and peak resident memory are measured, with no hard process-wide CPU or RSS quota. The isolation boundary for the model is the import-free Wasm instance. Arbitrary native tools, untrusted JavaScript adapters and multi-tenant hostile workloads are outside this profile.
- Receipts record the module and upstream lock hashes, runtime versions, strict mode, resource measurements, output count and hashes, material count, preserved fields and clip channel inventory. Measurements are per worker process. Wall time includes host verification through archive creation. The in-process reference adapter reports no external worker usage.

For external generation, only the local mmcad build profile in [the engine inventory](LICENSING.md) is enabled. Zender and GeoMeshy remain candidates for separate qualification. No engine binary ships in this repository.
