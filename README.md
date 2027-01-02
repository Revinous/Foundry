[![Foundry — Editable 3D for TypeScript. Open Foundry Studio.](docs/foundry.svg)](https://revinous.github.io/Foundry/)

[![Verify](https://github.com/Revinous/Foundry/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Revinous/Foundry/actions/workflows/ci.yml) · **[Launch Foundry Studio ↗](https://revinous.github.io/Foundry/)** · **[Code examples](#code-examples)** · [API](docs/FORMAT.md) · [Apache 2.0](LICENSE)

# Foundry

[Film production](docs/PRODUCTION.md) · Run `npm run demo` in this checkout, open a model and choose **Film**. Direct a camera, cut between shots, save the editable production or render a silent MP4 locally in a browser with H.264 encoding.

[Agent workshop](docs/WORKSHOP.md) · Use the source checkout to sculpt, simulate and inspect a draft over MCP, then reopen the same session.

[Studio authoring guide](docs/STUDIO.md) · Build a model from data, direct edits at individual parts and keep a traceable history of independent reviews.

**Give your app a 3D model it can keep editing.** Change the finish of one part, move a hinge or play an animation when a job finishes. Foundry keeps the parts, materials and motion together in a versioned scene you can save, inspect and reopen.

The TypeScript core runs in the browser and Node.js with **zero runtime dependencies**. Bring your own renderer or use the optional Three.js viewport.

| Build a… | What Foundry gives you |
| --- | --- |
| Product configurator | Address one part by ID, preview a finish and export the result as GLB. |
| Live 3D dashboard | Connect an application event to a clip, then seek or replay the motion deterministically. |
| Tool for AI-assisted design | Let an agent propose a small edit. Check the starting revision before your app accepts it. |

## [Try Foundry in your browser ↗](https://revinous.github.io/Foundry/)

**Foundry Studio** runs locally in a WebGL 2 browser. Start with an interactive study or an editable sample. No sign-in or installation required.

| Workspace | What to try |
| --- | --- |
| [Forms](https://revinous.github.io/Foundry/#forms) | Twist a cobalt vessel, change the flutes and choose **Edit model** to work on its rim independently. |
| [Human Studio](https://revinous.github.io/Foundry/#human) | Shape a procedural bust, try a bronze finish, then swing the key light. Save a PNG or transfer the mesh to Scene. |
| [Hair Lab](https://revinous.github.io/Foundry/#hair) | Shape 1,600 strands, pause the wind and turn the pose into editable solid geometry. |
| [Stage and Film](https://revinous.github.io/Foundry/#kinetic) | Duplicate a moving actor, place a camera, adjust a shot and save a production. MP4 requires browser H.264 encoding support. |
| [Assist](https://revinous.github.io/Foundry/#fox) | Choose a part, copy its finish request and paste an assistant’s JSON response. Try the example to work entirely offline after loading. |

The studies use original procedural geometry. Their standard mesh exports carry the shape and base finishes. The specialized shading, wind and lab controls stay in Studio. **Assist** exchanges text at your direction and never connects to a model provider. **Save scene** inside Assist and **Open** exchange editable JSON with local tools. Keep separate copies of your work before opening another file or refreshing. Photo reconstruction requires a separate local pipeline.

[Studio implementation and testing guide](docs/FOUNDRY-STUDIO.md)

### Sample scenes

| Model | Try this |
| --- | --- |
| [Porcelain Fox](https://revinous.github.io/Foundry/#fox) | Select **Head**, click its color swatch and change the glaze. The body keeps its original color. |
| [Kinetic Sculpture](https://revinous.github.io/Foundry/#kinetic) | Scrub the 12-second swing. Open **Motion**, change the easing and watch the arm move around the bearing. |
| [Iris](https://revinous.github.io/Foundry/#iris) | Open **Shape** on the selected blade. Set **Twist** to 30°, click **Apply shape** and scrub the animation. |
| [Mochi](https://revinous.github.io/Foundry/#mochi) | Choose **Sculpt**, drag across the rabbit’s forehead and release. Try **Undo**, then switch to **Grain** for texture. |
| [Balance](https://revinous.github.io/Foundry/#balance) | Switch the counterweight between copper, jade and cobalt while it rocks. |

**Code** shows the JavaScript to replay your changes on the original scene. **Save GLB** downloads your version. **Reset model** restores the starting point. Local files open in your browser and stay on your device.

## Build a model from scratch

The [native geometry module](docs/GEOMETRY.md) turns curves and profile sections into editable meshes. Sweep a blade along a Bézier curve, bevel a base, cut a hole or twist a single part. Use it in Node.js or a browser without installing a modeling engine.

Explore the source for [Iris’s 24 moving and fixed parts](examples/iris.mjs) or [Mochi’s blended shapes](examples/mochi.mjs). In Studio, mirror a stroke or refine just one patch, then open **Code** to see the [replayable brush recipe](docs/GEOMETRY.md#organic-shapes-and-brushes).

## Run the inspector locally

Use Node.js 22 or 24, npm and a browser with WebGL 2.

```sh
git clone https://github.com/Revinous/Foundry.git
cd Foundry
npm ci --ignore-scripts
npm run demo
```

Open the local URL printed in your terminal. Click the copper counterweight on **Balance**, change its finish and drag the timeline. The same part follows the arm through every pose. Try **Motion** to edit the joint, or **Save GLB** to take a copy with you.

[![Foundry inspector showing the Balance sculpture, material choices, part hierarchy and timeline](docs/balance.png)](https://revinous.github.io/Foundry/#balance)

Prefer a terminal? Run `npm run example` from the checkout to revise, reopen and measure the sculpture without a browser.

## Code examples

The development package is available from source. In the checkout, run `npm run build` followed by `npm pack --ignore-scripts`. In a separate Node project, install the resulting file with `npm install --offline --ignore-scripts /path/to/revinous-foundry-0.1.0-dev.4.tgz`. There is no npm registry release yet.

Each example runs independently. Save one as `demo.mjs` and run `node demo.mjs`.

### 1. Preview a jade finish

The included helper targets the copper material by ID. Keep the original scene until the user accepts the proposal.

```js
import { applyEdits, sceneDigest } from "@revinous/foundry";
import { balance, finishEdit } from "@revinous/foundry/examples/balance";

const scene = balance();
const base = await sceneDigest(scene);
const edit = finishEdit(scene, base, [0.035, 0.46, 0.31]);
const preview = await applyEdits(scene, edit);

console.log(preview.scene.materials.find(m => m.id === "copper").baseColor);
```

### 2. Measure movement without rendering a frame

Sample the same part at two points in the six-second clip. Its vertical travel between these poses is about **63.6 mm**.

```js
import { compileSampler } from "@revinous/foundry";
import { balance } from "@revinous/foundry/examples/balance";

const at = compileSampler(balance(), "rock");
const height = ms => at(ms).nodes.find(n => n.id === "weight").worldMatrix[13];
console.log((1000 * (height(4500) - height(1500))).toFixed(1), "mm");
```

### 3. Export a working animation

Write a new file and read the clip back. Open `balance.glb` in the inspector with **Open GLB**. Keep your editable scene as the master.

```js
import { writeFile } from "node:fs/promises";
import { exportGLB, importGLB } from "@revinous/foundry";
import { balance } from "@revinous/foundry/examples/balance";

const { bytes } = exportGLB(balance());
await writeFile("balance.glb", bytes, { flag: "wx" });
console.log(importGLB(bytes).scene.clips[0].id); // rock
```

## Choose your integration

- **[Scene model](docs/FORMAT.md)** · Validate geometry, apply atomic edits and save revision digests.
- **[Motion](docs/MOTION.md)** · Author hinges and sliders, constrain travel and trigger clips from application events.
- **[Viewport](docs/VIEWER.md)** · Embed picking, material inspection and playback with host-provided Three.js.
- **[Interchange](docs/GLB.md)** · Check the supported GLB 2.0 subset before importing. Skinning and external resources are outside this profile.
- **[Modeling](docs/MODELING.md)** · Resize individual meshes or generate solids with a separately supplied mmcad module.
- **[Offline comparison](docs/OFFLINE.md)** · Compare a viewport pose to an experimental CPU render using source-only tools.

Syncore is Foundry’s first consumer. It uses the library to inspect and revise an animated model while keeping approvals, storage and model access in the host. You can use Foundry independently.

## Develop with us

Start with [contributing](CONTRIBUTING.md), see [what has been verified](docs/STATUS.md) or follow the [roadmap](docs/IMPLEMENTATION.md). Run `npm test` for the suite and `npm run release:check` from a clean commit to test the packed library in an empty project.

Foundry’s original code is [Apache 2.0](LICENSE). Review the [distribution guide](docs/RELEASE.md) and [third-party notices](docs/LICENSING.md) before bundling optional tools.
