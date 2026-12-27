# Film reference passes

Use these buffers to inspect occlusion, estimate screen motion or guide offline compositing. They sample each visible surface at its pixel centre before grading, lens blur and shutter integration. The regular player and exporter do not need to allocate them.

```js
import { createFilmPasses, openProduction } from "@revinous/foundry";

async function inspect(savedFilm, frame, x, y) {
  const { production, cut } = await openProduction(savedFilm);
  const timeline = production.compile(cut);
  const passes = await createFilmPasses(production.scene(), timeline, 1280, 720);
  const p = passes.sample(frame);
  const i = y * p.width + x;
  return {
    object: p.ids[p.mask[i]],
    metres: p.depth[i],
    normal: p.normals.slice(3*i, 3*i + 3),
    pixelsMoved: p.valid[i] ? p.motion.slice(2*i, 2*i + 2) : null,
  };
}
```

Reuse the reader to sample other integer frames of this cut in any order. Create a new reader after a cut edit. Supply the evaluated production scene when working with staged actors. A different scene revision fails before rasterization.

## Output contract

Rows run from top to bottom. Columns run from left to right. All buffers are newly allocated for each call. Off the model, each channel is zero.

| Buffer | Per-pixel values |
| --- | --- |
| `mask` | One unsigned 32-bit node index. Zero resolves to `null`. Positive indices resolve through `ids` to scene node IDs, distinguishing instances that share a mesh. |
| `depth` | One 32-bit float giving axial eye depth in metres. Divide by the ray's forward cosine for distance along the ray. |
| `normals` | Three 32-bit floats giving a unit geometric face normal in world XYZ, including deformations and nonuniform scales. Shading normals and normal maps are excluded. |
| `motion` | Two 32-bit floats giving current minus previous pixel position. Positive X moves right and positive Y moves down. Subtract from the current pixel centre to reproject. |
| `valid` | One byte. A value of one means the previous sample saw the same surface point. A stationary point can have a valid zero vector. Never reuse history for an invalid pixel. |

## Interpretation

The CPU rasterizer uses the viewport's transformed rest boxes, orbit camera, focal length and clipping planes. It evaluates triangle depth with perspective-correct barycentric weights. It follows each visible point back through the previous frame's animated mesh and camera, then checks visibility at the exact projected subpixel position. This detects reveals behind other objects and self-occlusion. The first frame of every shot has no history.

Only the nearest front-facing surface with nonzero material opacity contributes to these geometric passes. Transparent layers have a surface mask but do not yield a multilayer optical composite. Hidden parts, fully transparent materials, shadow receivers added by the viewer, reflections and image effects are excluded. Thin edges can differ from antialiased colour pixels. A velocity vector measures displacement across two frame centres and does not replace subframe sampling for curved motion.

The reader accepts 16:9 images through 1920 × 1080. Cost scales with the number of instances, geometry, projected triangle area and depth complexity. Oversized geometry, raster work beyond the reader's budget, invalid frame indices and unrepresentable depth fail without returning partial evidence. Store the cut identity alongside the scene revision when caching results.

After building, run `node --test test/passes.test.mjs` to compare against independent Three.js ray intersections and check motion, cuts, visibility and camera clipping.
