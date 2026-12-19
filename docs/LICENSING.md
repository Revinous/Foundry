# Licensing checklist

Foundry’s original source is distributed under the [Apache License 2.0](../LICENSE). The current library uses standard JavaScript APIs with no runtime packages. Development uses TypeScript and gltf-validator (Apache-2.0), Three.js and pngjs (MIT). The verification tools use these packages locally. The optional viewer accepts a host-provided Three.js instance. The loopback demo serves the installed Three.js ES modules from node_modules. Preserve the Three.js license and copyright notice when redistributing those modules. The package ships the adapter without Three.js. The demonstration uses browser WebGL 2 and original procedural geometry.

### Adding an engine

1. Record the exact upstream commit, source of binaries, dependencies, build flags and disabled features. Verify the terms of each distributed file and any bundled models, textures, fonts and sample assets. Package metadata alone is insufficient.
2. Review source notices for included headers and statically linked or runtime-loaded code. Distinguish build tools from resulting binaries. List required attribution, licence texts, applicable notices, modifications and any source obligations.
3. Keep adapter interfaces independently implementable. Avoid importing editor code, executable scripts or host policy into the core. A process boundary alone cannot determine whether a distribution is compliant.
4. Before distributing a worker, inventory the actual release artifact and have any uncertain terms reviewed. Record a decision and evidence. An unresolved component remains unavailable in a permissive-only build.
5. Repeat on version changes and changes to the dependency graph. Shipping a package, binding a platform SDK and distributing a standalone application each require their own checks.

### Modeling engine inventory

The optional adapter expects the prebuilt `wasm/forma.wasm` from [mmcad 0.4.1, revision 5285aff](https://github.com/Mediocre-Maker/mmcad/tree/5285aff305ff97807f040987886af33ce59b3682). Its [upstream license](https://github.com/Mediocre-Maker/mmcad/blob/5285aff305ff97807f040987886af33ce59b3682/LICENSE) and [workspace lockfile](https://github.com/Mediocre-Maker/mmcad/blob/5285aff305ff97807f040987886af33ce59b3682/Cargo.lock) remain upstream. No engine code or module is bundled. The adapter pins these identifiers.

- Module SHA-256 `73a950444194d6c66bed07bf073281ada34d5a719aa912aaa2102d49d4fe567e`
- Upstream Cargo.lock SHA-256 `f89e7e816dd000cb056de92508570b42b9b43931cda6745f84922e9925dd4d90`
- Upstream Wasm crate dependencies include forma-core, forma-lang and serde_json. Runtime imports are empty. Foundry enables strict Pipe evaluation and full scene GLB output without quantization. There is no native CLI, file resolver, MCP server or rendering engine in this profile.

The lockfile describes upstream sources. Build flags, exact linked dependency provenance and reproducibility of that precompiled binary remain unconfirmed. Complete the distribution checklist before redistributing any engine.

### Candidate renderer

[Standalone Cycles](https://www.cycles-renderer.org/) advertises Apache-2.0 licensing. At [the inspected revision](https://github.com/blender/cycles/tree/21981b16bd43ffe5012c689155d9c470d7ab811c), the [CPU code](https://github.com/blender/cycles/blob/21981b16bd43ffe5012c689155d9c470d7ab811c/src/util/atomic.h) includes [a bundled header](https://github.com/blender/cycles/blob/21981b16bd43ffe5012c689155d9c470d7ab811c/third_party/atomic/atomic_ops.h) with mixed notices. Seek upstream clarification and review the exact build before any distribution decision. This is a pending investigation. No third-party renderer is included or required.

### Phase G diagnostic inventory

The Windows x64 experiment uses a separate CPython 3.12 environment. Exact wheel versions and SHA-256 hashes are pinned in the source checkout under tools/offline/requirements-win.txt. The renderer executable SHA-256 is 900c66650202f3eb5224789da5359bacb0c172c557aed5c63890918fa96d542e. Its startup banner identifies Mitsuba 3.9.1 master revision 478e193. Only scalar RGB was exercised.

- Consult the [Mitsuba 3.9.1 terms](https://github.com/mitsuba-renderer/mitsuba3/blob/v3.9.1/LICENSE) including the enhancements paragraph, [Dr.Jit 1.5.0 terms](https://github.com/mitsuba-renderer/drjit/blob/v1.5.0/LICENSE) and the licenses for individual plugins, Embree, image libraries and supplied datasets. The wheel contains additional backends and sun/sky data even when unused.
- The [OpenUSD license file](https://github.com/PixarAnimationStudios/OpenUSD/blob/release/LICENSE.txt) and installed usd-core 26.11 notices cover multiple components. Check the exact TOST text and bundled dependencies. NumPy 2.4.2 and Pillow 12.2.0 have their own license files and native dependencies. A local binary inventory and hashes identify candidates for review. They do not prove exact source and build provenance.
- The diagnostic color transform in `tools/offline/render.py` adapts the [Three.js r187 filmic fit](https://github.com/mrdoob/three.js/blob/r187/src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js) to NumPy. Preserve the [Three.js notice](https://github.com/Revinous/Foundry/blob/main/tools/offline/THREE-LICENSE.txt) and [upstream fit notice](https://github.com/Revinous/Foundry/blob/main/tools/offline/LTC-LICENSE.txt) with the source. The [upstream project](https://github.com/selfshadow/ltc_code/blob/31e5e96b54f98f33098f8503003119ba2231a1c6/LICENSE) credits Eric Heitz, Jonathan Dupuy, Stephen Hill and David Neubelt, [Real-Time Polygonal-Light Shading with Linearly Transformed Cosines](https://eheitzresearch.wordpress.com/415-2/), SIGGRAPH 2016. These tools are excluded from the development tarball.

### Source and package review

The original procedural Balance example, its inspector screenshot and the README illustration are part of Foundry. The public Porcelain Fox and Kinetic Sculpture samples are Foundry GLB exports of original procedural models evaluated with mmcad. They contain mesh and material data, with a Foundry-authored swing on the sculpture. These public derivatives are included under the repository license. The authoring inputs and diagnostic records stay private.

The [Playground](https://revinous.github.io/Foundry/) distributes the pinned Three.js browser modules separately from the npm package. Its [notices](https://revinous.github.io/Foundry/licenses.txt) include the Foundry license, Three.js MIT notice and color transform attribution. No external modeling or rendering engine binary is served. The [release checklist](RELEASE.md) distinguishes the public source tree from the smaller development package. Preserve the Apache license, relevant notices and attribution when redistributing. Mark modified files and review upstream notice obligations for your particular bundle.

Decision — no renderer redistribution approval. No standalone binary, Python runtime, third-party plugin or private scene is bundled. Verify the precise linked components, notices, provenance and any obligations for the intended destination before changing that decision.
