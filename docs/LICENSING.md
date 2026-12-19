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
