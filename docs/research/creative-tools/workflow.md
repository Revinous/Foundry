# Foundry workflow options for the shipwright

Desk review of upstream documentation, 28 December 2026. No installation, execution, downloads of code or assets, uploads, or performance tests. Hardware numbers are upstream estimates. A missing hardware minimum or price is unknown. These are engineering recommendations pending review of the exact versions to be distributed.

## What to adopt first

Start with reproducible validation. Use Open 3D Skills for browser checks and Blender Skills for deformation tests when Blender is present. Benchmark Spark separately if a licensed multiview capture becomes available. For motion, validate a fitted rig before adding generation. None of the seven tools directly replaces anatomical reconstruction, skin transport, or hair growth.

### Babylon.js

[Official repository and module guide](https://github.com/BabylonJS/Babylon.js) · [WebGPU documentation](https://doc.babylonjs.com/setup/support/webGPU)

Apache-2.0 JavaScript/TypeScript engine with WebGL and WebGPU options. The published runtime and the Node/npm requirements to build the repository are separate. An optional local GLB viewer could expose export and material portability problems. Preserve the camera, light energy, color transform and exposure when comparing it against Foundry. A direct engine replacement would require porting the custom Three.js hair and skin shaders. GLB export alone does not guarantee those shaders survive. Measure fallback behavior in the actual WebView.

### Spark

[Official renderer, requirements and license](https://github.com/sparkjsdev/spark)

MIT Three.js Gaussian splat renderer. WebGL2 runtime, npm package, Rust/Wasm step for source builds. Use as a separate reference layer for licensed reconstructed subjects or environments. It can render captured appearance and let a reviewer inspect new views. The renderer alone cannot infer reliable unseen anatomy from our single portrait. Keep captured pixels out of the editable mesh acceptance score. Check memory consumption, sorting, occlusion at the eyes and hair, and views outside the input camera range. The renderer license does not grant rights to photographs, trained splats, or training code.

### Kimodo

[NVIDIA code, model matrix and hardware guidance](https://github.com/nv-tlabs/kimodo) · [Research overview](https://research.nvidia.com/labs/sil/projects/kimodo/) · [NVIDIA Open Model License](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/)

Apache-2.0 covers the code. NVIDIA lists separate model terms for the SOMA-RP checkpoints. The NVIDIA Open Model License allows commercial use subject to conditions including use restrictions and redistribution requirements. Check each checkpoint, text encoder, skeleton and dataset separately before packaging. The CLI can automatically fetch models. Prefer a version-pinned, optional local worker with explicit download consent.

The project estimates about 17 GB VRAM for fully GPU inference and under 3 GB with the text encoder on CPU, at a speed cost. It was developed on Linux. Test Windows compatibility and system RAM independently. Use for waypoint- or pose-controlled skeletal motion once body proportions and joint mapping are known. Check foot sliding, contact and self-intersection. Body motion does not resolve facial expression or lip sync.

### Mesh2Motion

[Application workflow and license split](https://github.com/Mesh2Motion/mesh2motion-app) · [Source asset library](https://github.com/Mesh2Motion/mesh2motion-assets)

The project declares MIT for application code and CC0 for its rigs, models and animations. Validate provenance for each imported asset. User meshes retain their own terms. The browser app can be built locally with npm. Pick a skeleton, fit it to the GLB/glTF mesh, preview clips and export. Blender source assets are optional. Start with one full-body test mesh and a known walk clip. Shoulder collapse, eyelid deformation, shape-key preservation and finger weights need separate checks. A head-only shipwright cannot qualify a full-body workflow.

### MCP for Blender

[Versioned license policy](https://github.com/ahujasid/mcp-for-blender#license) · [Execution risk](https://github.com/ahujasid/mcp-for-blender#limitations--security-considerations) · [Telemetry](https://github.com/ahujasid/mcp-for-blender#telemetry-control) · [Project setup and cloud rendering](https://github.com/ahujasid/mcp-for-blender)

**Version 2.4.0 onward is GPL-3.0-or-later.** The project identifies 2.3.4 and earlier as MIT. Both license files appear in the repository. Never assume the current version is dual licensed. Keep the existing protected Foundry reader. If an external user-installed bridge is evaluated, separately review distribution and coupling before release. The project lists Blender 3+, Python 3.10+ and a Python MCP server, with uv setup. Arbitrary Blender Python is a broad execution permission. Use disposable copies, deny unapproved network and file access, and avoid a general execution bridge in the default path. Disable telemetry explicitly to suppress even anonymous records. Cloud rendering uploads a packed scene and bills separately. Leave it disabled without explicit approval.

### Blender Skills by EL4CTEO

[Official skills, runner and QA examples](https://github.com/EL4CTEO/blender-skills)

MIT workflow instructions and scripts. The background runner needs Python 3.9+ and Blender. The npm installation method needs Node 18+. The project specifies Blender 5.3 for native splats. Preserve separate Blender licensing and review any bundled scripts or assets. Prioritize the export round-trip checks that track skinned positions across multiple frames, with measurements and the worst pose recorded. For the shipwright, compare jaw, eyelid and lip landmarks through a blink and speech movement. Vertex checks need reliable correspondence. The upstream demonstration does not validate Foundry or Astra.

### Open 3D Skills by Moh4696

[Official skill descriptions and dependencies](https://github.com/Moh4696/open-3d-skills)

MIT. The project lists Node 22.20+ for installation and repository checks, Python 3.9+, Playwright with Chromium and WebKit, Pillow, NumPy, OpenCV and FFmpeg for the broader tooling. Browser checks, Three.js scenes and frame capture can operate without a generation service. Some clip and image workflows require external providers with separate prices and rights. Check the actual FFmpeg build and codecs before redistributing. Begin with local checks for blank frames, overflow, rendering errors, frame timing and matched view captures. Keep native Sandbox measurements and blind artistic review independent. A clean browser test cannot prove photographic realism.

## Distribution checklist

For [MIT](https://opensource.org/license/mit), retain copyright and permission notices with copies or substantial portions. For [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0), provide the license, mark changed files, preserve applicable notices and carry required NOTICE attributions. Inventory transitive components, pretrained files, source assets and hosted terms separately. Review [GPLv3 distribution conditions](https://www.gnu.org/licenses/gpl-3.0.html) before shipping any covered bridge. Pin and review executable skill content as code. Keep any third-party services opt-in and retain local reference hashes for repeatability.
