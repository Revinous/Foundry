# Inspect a model

**Try a local sculpt.** Open **Mochi** in the local Playground and choose **Sculpt** with Celadon body selected. Drag on the forehead, then release to apply a single stroke. Adjust Radius and Strength, try Mirror X, or use Refine to add triangles locally. Alt-drag orbits and Shift-drag pans. Escape on the canvas cancels an active stroke or exits the tools. Undo works on the component’s stroke stack. Redo lasts until you make a new stroke or leave sculpt mode.

Playback pauses for sculpting. `surfaceHit(u, v)` takes normalized viewport coordinates from the upper left. It returns the closest visible part ID, the intersection in that part’s local coordinates and horizontal local units per CSS pixel, or null on a miss. A circular cursor estimates the radius on unevenly scaled surfaces. Shared mesh bindings require a separate mesh before editing. See [organic shapes and brushes](GEOMETRY.md#organic-shapes-and-brushes) for the recipe format and limits.


Launch the [Playground](https://revinous.github.io/Foundry/) in a modern browser with WebGL 2 and gzip decompression support. Or run `npm run demo` after installing development dependencies. Open the printed loopback URL. **Open GLB** accepts the [supported GLB profile](GLB.md) or a Foundry scene JSON file. Use trusted local inputs. The browser decodes embedded images and samples animation in memory. It never runs a recipe. Keep the source and snapshot separately. **Save GLB** downloads a derivative of the entire scene, including hidden parts and every clip.

### Controls

| Action | Pointer | Keyboard |
|---|---|---|
| Orbit and pan | Drag, Shift-drag or right-drag | Arrow keys, Shift + arrows |
| Zoom | Wheel or + and − buttons | + or − |
| Select and clear | Click a surface or empty space | [ and ] on the canvas, Escape to clear |
| Find a component | Filter by name or ID and select a row | Tab to the list, arrow between rows |
| Frame a part | Focus or double-click | F |
| Restore the camera | Reset view | Home |
| Check a material | Inspect the color, texture indicator, metallic and roughness values | Tab to Isolate to hide other components |
| Play or scrub | Play, pause or drag the timeline | Space on Play, arrows and Home on the slider |

The list contains drawable components. Display names can repeat. The ID below the name distinguishes instances. Material colors are sRGB previews of linear factors. Exact numeric factors are available in tooltips. Lighting changes affect the view. Click the color swatch or adjust the metallic and roughness sliders to edit the selected part. If other parts share that material, the first edit detaches a copy. Balance also has three quick presets for its counterweight.

**Shape** opens the [native geometry editor](GEOMETRY.md) on a selected mesh. The Iris example builds from a procedural recipe. Other models retain their original mesh as the starting point. The editor disables shape edits on shared geometry to prevent accidental changes to other components.

**Code** produces a JavaScript replay function. Supply the same original scene that was open before your edits. For the public examples, the source repository includes the [two compressed GLBs](https://github.com/Revinous/Foundry/tree/main/examples/models) and [Balance generator](../examples/balance.mjs). Decompress the GLB before calling `importGLB(bytes).scene`. The snippet describes scene changes and samples the current time. It excludes editor-only settings such as camera position and lights.

Imported clips start paused. Static files offer motion authoring. Animated gallery models start paused under reduced motion. Select a clip when several are present. Low and High seek the most widely separated sampled positions along one axis of a moving vertex. See the tooltips for the part, axis and times. These are sampled observations, with no continuous-extrema guarantee.

The demo remembers a component ID by scene digest and the example finish in local storage when available. Reopen the file yourself after reloading. Switching gallery tabs preserves edits in memory. Reset model discards that model’s edits. Save GLB before reloading, closing the tab or leaving an imported file. No input file is uploaded. A fresh file gets a new camera. The viewer preserves camera and selection across edits of the current revision.

### Host API

The `@revinous/foundry/viewer` entry point accepts the host's Three.js module. The demo uses Three.js 0.187.0 from the local development installation. Core scene, interchange and animation functions remain usable without Three.js. Give the visible canvas an explicit CSS size and reserve its 2D context for the adapter.

```js
import * as THREE from "three";
import { compileSampler, sceneDigest } from "@revinous/foundry";
import { createViewport } from "@revinous/foundry/viewer";

const view = createViewport(THREE, canvas, { onStatus: console.log });
const sample = compileSampler(scene, scene.clips[0]?.id ?? null);
if (await view.replace(scene, await sceneDigest(scene), sample(0), { preserve: false })) {
  const selected = view.pick(0.5, 0.5);
  view.show(sample(500), { selected });
}
// Call view.dispose() on teardown.
```

- Keep the input scene and sampled poses immutable. Use `replace` for a new revision. It resolves to false on failure or supersession. The previous frame stays visible. The error callback includes the retained revision. On WebGL context loss, playback stops in the demo and the adapter rebuilds resources on restoration.
- `show(pose, patch)` presents a sampled pose. Omit the pose for camera changes. `state` returns a copy of view preferences. Angles are radians. `pan(dx,dy)` uses CSS pixels. `pick(u,v)` uses fractions of viewport width and height from the upper left. `focus(id)` frames a drawable. `reset()` resets framing and isolation. A host owns input, playback time, resizing, status and persistence.
- `sampleMotion(scene, clip, sample)` checks keys, midpoints and 64 uniform intervals using extremal mesh vertices along each local axis. Sampling cost grows with the time count and part count. It does not traverse every vertex for each frame.
- `capture(id, clipId)` performs synchronous readback of a clean frame and a depth-tested ID mask. Use only for diagnostics. `compareMotion(a,b)` checks revision, clip, target, view, timing, frame progression, visibility, transform and pixel changes. One matching pair establishes visible change in that view. Test more angles separately. A static component, unchanged image, offscreen target or unavailable renderer cannot establish motion. This is a diagnostic, not an artistic verdict or a signed receipt.

### Reproduce the browser checks

With the demo running and Python Playwright plus its Chromium browser already available, use `python tools/check-viewport.py --frames 30`. Optionally append paths to supported local GLBs. Match the demo port with `--port`. This separate check uses software WebGL, imports local assets in memory and blocks requests outside the demo origin. Expect an intentional shader compilation failure and a context loss during the recovery checks. Inspect [verification status](STATUS.md) for measurements and limitations.
