# Creative tool research • 20 upstream projects

The [source post](https://x.com/jackmudr/status/2137348304140665295) supplied the discovery list. The post, [secondary article](https://x.com/i/article/2135319159462318080) and [video](https://x.com/cryptowluha/status/2136937897651773559/video/1) could not be fetched directly. The review used the supplied extract and linked upstream documentation. Popularity, model performance and cinematic quality claims from social media remain unverified. No new third-party packages, skills, weights or assets were installed or executed.

## Read by production stage

- [World generation, light and materials · 8](world.md) covers Three Geospatial, Infinigen, Blosm, HunyuanWorld, MoonRay, Filament, Poly Haven and Dream Textures.
- [Reconstruction, generated geometry and cleanup · 5](geometry.md) covers TRELLIS.2, TripoSG, VGGT, Depth Anything 3 and MeshLab.
- [Interaction, motion and agent tools · 7](workflow.md) covers Babylon.js, Spark, Kimodo, Mesh2Motion, MCP for Blender, Blender Skills and Open 3D Skills.

## Decisions for Foundry Humans

1. Keep the editable mesh, follicle binding and rig authoritative. Use calibrated photographs for held-out views when the subject and license permit. Depth inferred from the same render cannot demonstrate correct unseen anatomy. A splat or generative reconstruction can serve as a reference if separately labeled.
2. Test one lighting change at a time. A licensed HDR environment shared by skin, cornea and hair is the first reference experiment. Compare the same asset, pose and exposure at matched front, oblique, profile and reversed key. Include eye movement, blink and a hair silhouette against a contrasting background. Recheck with the environment removed. Use Filament as a real-time comparison and MoonRay as an offline comparison only after material conversion is verified. The renderer alone cannot reconstruct missing reflectance data.
3. Audit deformation and attachment before motion generation. Require a reproducible local round trip of meshes, named materials, skeleton, transforms and animation. Check hidden intersections, identity drift and export units. Reject an attractive frame if the edited model breaks when posed.
4. Record the actual renderer, device, installed versions, model and asset hashes, rights, peak memory, elapsed time and review evidence. Require paired comparisons with swapped sides and a separate photographic judgment. Keep the prior version whenever a light or angle regresses. A tie does not establish improvement.
5. Separate workflow instructions from executable permissions. Prefer a read-only review of scripts before exposing optional workers. Pin dependencies and weights, isolate file and network access, require installation consent, and test denial and rollback. Record code, model, asset, API and output obligations independently before any distribution.

## Local feasibility screen

The test workstation had a 10 GiB RTX 3080, about 32 GiB of system memory and an i7-13700K. Sandbox software WebGL and host GPU performance are separate measurements. TRELLIS.2 exceeds the documented local GPU capacity. TripoSG's published 8 GB minimum leaves little margin alongside the renderer. At inventory the GPU had only 7,096 MiB free. Check actual headroom before a separate worker trial. These are capacity checks, not measured throughput.
