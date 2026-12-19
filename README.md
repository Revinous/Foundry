# Foundry

Foundry is a small TypeScript library for editing 3D scenes and sampling animation. The core runs in a browser or Node.js without runtime dependencies. The optional interactive viewport uses Three.js.

Change a finish, move a pivot or replace a clip. A transaction checks the scene it started from and proposes a new revision. A renderer can sample that revision at any time without asking an AI model to recreate the object.

![Balance, an editable mechanical sculpture with a copper counterweight, playback controls and three finishes](docs/balance.png)

## Open the model inspector

Use Node.js 22 or newer and npm.

```sh
git clone https://github.com/Revinous/Foundry.git
cd Foundry
npm ci --ignore-scripts
npm test
npm run demo
```

Open the local address printed by the server. Try the included Balance sculpture or choose **Open GLB** for a local model. Click a part, inspect its material, isolate it or focus the camera. Drag the timeline to seek an animation. See [viewport controls and integration](docs/VIEWER.md). The demo requires WebGL 2 and honors reduced motion. Stop the server with Ctrl+C.

Choose **Motion** to create a hinge or slider, change its pivot, travel limits and easing, and save the result. Try **Part selection** on the Balance hinge, then select the arm and clear it to see a round trip. The [motion guide](docs/MOTION.md) covers simultaneous joints, application events, replay and clearance checks.

For a headless example, run `npm run example`. It changes the counterweight finish, serializes and reopens the scene, verifies the digest and measures the counterweight’s travel while the base stays fixed.

## Sample a scene

Run this from the repository after `npm run build`.

```js
import { compileSampler, sceneDigest } from "@revinous/foundry";
import { balance } from "./examples/balance.mjs";

const scene = balance();
const at = compileSampler(scene, "rock");
const weight = at(1500).nodes.find(node => node.id === "weight");
console.log(await sceneDigest(scene), weight.worldMatrix);
```

## Round-trip a model

After building, run `node tools/check-glb.mjs path/to/model.glb` to verify supported geometry, material bindings and sampled animation with the Khronos validator and Three.js. The check reads the file without overwriting it. See [GLB interchange and recovery](docs/GLB.md) for the archive API, precision limits and unsupported features.

## Create and revise geometry

The [modeling adapters](docs/MODELING.md) support approved scene snapshots, local mesh resizing and strict solid generation using a separately supplied mmcad WebAssembly module. Use `node tools/check-modeler.mjs /path/to/forma.wasm` after building to exercise generation, one-component revision and motion retention.

## Scope

This development snapshot includes an editable scene format, indexed meshes, material bindings, hierarchy, revision checks and transform animation with GLB 2.0 interchange. The viewport supports the same GLB profile as the library. Additional formats, offline rendering and installed client integration are future work. The npm package is unpublished.

Syncore is the first intended consumer. Its private orchestration, storage, model access and acceptance policies stay in the host. Foundry can also be used on its own.

- [Scene format and API](docs/FORMAT.md)
- [Implementation runbook and acceptance criteria](docs/IMPLEMENTATION.md)
- [Verification status](docs/STATUS.md)
- [Contribution guide](CONTRIBUTING.md)
- [Licensing checklist](docs/LICENSING.md)

Licensed under [Apache 2.0](LICENSE).
