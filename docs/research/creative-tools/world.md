# Foundry research • environments, rendering and material sources

These are integration recommendations based on upstream documentation. No package was installed or benchmarked. License screening is preliminary. Review the exact release, its transitive dependencies, weights, data and distribution method before shipping. An isolated worker helps with deployment and fault containment but does not waive any license.

## 1. Three Geospatial — try the atmosphere first

[Upstream package matrix](https://github.com/takram-design-engineering/three-geospatial) lists precomputed scattering and volumetric clouds as beta, GIS core and effects as alpha. The WebGPU node API is changing incompatibly. Start with the existing Three.js camera, sun direction, tone mapping and one LUT implementation. Compare sky, cloud shadow, horizon and relighting against Foundry under the same exposure. Measure temporal stability and frame time on actual WebView GPU and software fallback. Earth-scale assumptions need explicit meters, origin and altitude. This is not a terrain or city generator.

The repository is MIT. Ship the [atmosphere](https://github.com/takram-design-engineering/three-geospatial/blob/main/packages/atmosphere/LICENSE) and [clouds](https://github.com/takram-design-engineering/three-geospatial/blob/main/packages/clouds/LICENSE) notices for included code, including third-party BSD and Apache material where applicable. No paid map service is necessary for procedural sky tests. Map providers have separate terms.

## 2. Infinigen — offline procedural generation and evaluation

[Princeton's project](https://github.com/princeton-vl/infinigen) exposes nature, interiors, materials, configurable cameras, ground truth and scene export. Use repeatable seeds for assets or reference scenes. Verify exported scale, semantic IDs, UVs, instancing, materials and polygon budget. Baking can lose procedural editability. This does not provide live weather or human reconstruction.

[BSD-3-Clause](https://github.com/princeton-vl/infinigen/blob/main/LICENSE) covers the project. Preserve notices and non-endorsement terms. Its [installation matrix](https://github.com/princeton-vl/infinigen/blob/main/docs/source/Installation.md) specifies Blender or [GPL-3.0 bpy](https://pypi.org/project/bpy/). Minimal native Windows support is experimental, full CPU and CUDA terrain are listed as unsupported there, WSL2 as experimental. Prefer a separately qualified Linux worker. CPU terrain is supported on Linux, CUDA acceleration is optional. No project royalty identified. Verify external asset licenses independently.

## 3. Blosm — reference for import workflows

[Blosm](https://github.com/vvoovv/blosm) is a GPL Blender add-on. A free base download and paid premium package exist. It imports OpenStreetMap, terrain and Google 3D cities. The roughly 30 m terrain data described upstream cannot resolve local boardwalk contact or individual dunes. A better fit is an independently written data importer that maps buildings and paths to editable Foundry objects, recording origin and source IDs.

[OpenStreetMap data](https://www.openstreetmap.org/copyright) requires attribution and ODbL compliance, including share-alike where applicable to distributed derivative databases. Distinguish databases from rendered images. [Google Map Tiles policies](https://developers.google.com/maps/documentation/tile/policies) restrict extraction, storage, caching and uses beyond visualization. [Google pricing](https://developers.google.com/maps/billing-and-pricing/pricing) is service-dependent. Exclude Google tiles from reusable asset export and training pipelines unless separately authorized.

## 4. HunyuanWorld-1.0 — exclude from a worldwide default

[Tencent's implementation](https://github.com/Tencent-Hunyuan/HunyuanWorld-1.0) generates panoramas and layered 3D scenes. The quantized Lite example names a 4090. That is an example, not a guaranteed minimum. Budget separately for weights, inference and dependencies including Real-ESRGAN, ZIM and Draco. A panorama-derived mesh needs disocclusion, back-side, collision, editable-object and scale checks before use.

The [community license, §§2–5](https://github.com/Tencent-Hunyuan/HunyuanWorld-1.0/blob/main/LICENSE) grants limited royalty-free use subject to conditions. It excludes the EU, UK and South Korea, explicitly extending territorial restrictions to outputs. It restricts improving other AI models with results, requires downstream restrictions, provider disclosures and notices, and requires separate permission above its specified one-million monthly-user test measured at release. A local download does not resolve these limitations. Other versions require independent review.

## 5. MoonRay — optional offline reference renderer

[OpenMoonRay](https://github.com/OpenMoonRay/openmoonray) offers physically based materials, RDL scenes, a USD Hydra delegate, CPU and hybrid XPU rendering. Pilot one export with camera, texture transforms, exposure, color management, curves and animation preserved. Compare against interactive renders and record missing shader translations. Potentially useful for skin, hair and water reference images. It cannot reconstruct missing anatomy.

Apache-2.0 covers the project. Include required notices and audit recursive submodules and GPU dependencies. [Official builds](https://docs.openmoonray.org/getting-started/installation/building-moonray/) target Linux, containers and macOS. No native Windows deployment was qualified here. No project license fee identified. Cloud, render-farm compute and storage are separate expenses.

## 6. Filament — evaluate as a renderer alternative

[Google Filament](https://github.com/google/filament) offers real-time physically based rendering, glTF loading, image-based lighting, Windows native C++ and web targets. Compare a glTF import with identical cameras, light probes and tone mapping. Profile frame time and shader startup. Three.js custom shaders, selection IDs, animation events, water and groom materials need explicit translation. Adopting Filament would involve substantial integration work.

[Apache-2.0](https://github.com/google/filament/blob/main/LICENSE) applies to the project. Audit shipped binaries, host-side asset tools and third-party components independently. Windows backends include OpenGL 4.1+ and Vulkan 1.0. No project license fee identified.

## 7. Poly Haven — first choice for environment references and PBR assets

The supplied polyhaven-blender slug could not be verified. The [official Blender add-on repository](https://github.com/Poly-Haven/polyhavenassets) is GPL-3.0, sold to support the project, with an initial catalog download described as roughly 3.3 GB. Foundry can instead implement its own importer. Start with a small selection of HDRIs, material maps and meshes at requested resolutions. Record provenance, dimensions and map conventions. Validate displacement scale and linear versus sRGB decoding. Assets are not a matching human scan.

[Assets are CC0](https://polyhaven.com/license), including commercial use without attribution. This does not cover all website content. [Live API terms §§2.1–2.6](https://github.com/Poly-Haven/Public-API/blob/master/ToS.md) allow commercial use at no fee and require a distinctive Referer or User-Agent and visible source credit without implying endorsement. Follow the [operational guide](https://polyhaven.com/our-api) with an application-specific User-Agent and respect service availability. The API server code itself is AGPL. Consuming the service is distinct from distributing its implementation.

## 8. Dream Textures — useful workflow reference

[Dream Textures](https://github.com/carson-katri/dream-textures) is a GPL-3.0 Blender add-on for diffusion-assisted texture authoring, projection and related workflows. Upstream recommends more than 4 GB VRAM and mentions CUDA and Apple Silicon. [Release packages](https://github.com/carson-katri/dream-textures/releases) include Windows CUDA and DirectML builds tied to Blender versions. Validate compatibility and model availability before considering deployment.

Check each model's license separately. Local inference consumes hardware resources, optional cloud inference depends on separate service terms and pricing. Do not presume a free cloud tier. The transferable idea is masked texture editing with UV seam checks and re-light validation. A generated color texture cannot substitute for physically measured roughness, thickness, normals or subsurface transport.
