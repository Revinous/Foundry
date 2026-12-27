# Workshop render tools

The trusted host chooses its interpreters, scratch database, private cache and permitted devices at launch. See the [Workshop plan](../../docs/WORKSHOP.md) and [offline setup](../../docs/OFFLINE.md). The two renderer tools are optional and run locally. A call never changes the scene or its review status.

- **preview** returns a WebGL2 still of one pose. Try `{"part":"wing","isolated":true,"yaw":-40,"light":70,"timeMs":500,"size":480}`. A component ID frames it and reports its visible pixels. Setting isolated hides other parts. Zoom is relative to the framing. Yaw and key light are azimuths in degrees, pitch is elevation in degrees. The device field reports the Chromium WebGL renderer and a conservative classification of its driver string. A session may report hardware, software or unknown. The same backend can use different devices on different hosts.
- **trace** returns a six-view path-traced sheet. Try `{"light":-43,"samples":32,"size":384}`. Size is resolution per view before composition into an 1800 × 1200 PNG. The last two poses use quarter- and three-quarter-cycle motion on animated scenes. The adapter verifies the PNG, views, GLB and renderer receipts and reuses verified cached results. The offline engine requires the pinned Windows Mitsuba runtime. Scalar CPU remains the default.

Both receipts identify the exact ordered compiled scene, source fingerprint, GLB and output PNG. Browser preview receives the actual validated, compressed scene and host samples. Rebuilding joint curves from scratch under a different JavaScript engine can introduce trigonometric differences. Requests for subsequent angles of the same model reuse the loaded geometry. The headless page loads only local modules intercepted in Playwright. Renderers use one serial queue per host. Close the host when finished.

## Optional CUDA path tracing

Launch with `node tools/workshop/mcp.mjs --cuda <scratch.db> - <trace-python> <private-cache>` using absolute paths. Place `--allow-modeling` before `--cuda` only when granting edits. A local host can use `await createRenderer({ tracePython, root, cuda: true })`. The host must see exactly one CUDA device for unambiguous attribution. Startup checks the Windows runtime pins and renders an 8 × 8 emissive sphere using the native Mitsuba executable. The probe checks the foreground and background, the requested variant, OptiX initialization and completion. A failed probe rejects startup. Relaunch without the flag for CPU only.

When discovery lists the device option, request `{"device":"cuda","size":64,"samples":2}` for a small diagnostic. Omit the device or use `"cpu"` on that host for scalar rendering. CUDA runs the same validated GLB, USD conversion, camera and film pipeline, with one pose in flight. Each beauty, mask and part-ID pass must report `cuda_ad_rgb`, OptiX readiness and completion. Native warnings and errors still fail the job. No automatic fallback occurs.

The GPU receipt records `backend: "mitsuba-cuda"`, `device: "CUDA"` and a `gpu` object containing the variant, model, CUDA driver API version and executable SHA-256. The private `mitsuba-cuda-v1-…` cache key includes that identity alongside adapter and rendering settings. Each cache read checks all six frame receipts and the hashes and execution markers in their native logs. Keep cache directories host-private. These checks detect mismatches and corruption and assume a trusted host.

## Verify

From the Foundry source root after a normal TypeScript build, supply an interpreter with local Playwright and Chromium for WebGL, and optionally the offline Python environment for CPU.

```powershell
$env:FOUNDRY_PREVIEW_PYTHON = (Get-Command python).Source
$env:FOUNDRY_TRACE_PYTHON = (Resolve-Path ../foundry-cpu/Scripts/python.exe).Path
node --test test/workshop-render.test.mjs
```

Unavailable interpreter variables skip their corresponding tests. These are rendering mechanics checks. Do not present the low-sample diagnostic or agent-selected angles as an independent artistic score.

For the optional CUDA check, use the pinned interpreter and run this test by itself.

```powershell
$env:FOUNDRY_CUDA_PYTHON = $env:FOUNDRY_TRACE_PYTHON
node --test --test-concurrency=1 test/workshop-cuda.test.mjs
```

### Local V1 evidence, 20 December 2026

Both tests passed on Windows, Node 24.18.0, Mitsuba 3.9.1, Dr.Jit 1.5.0, one GeForce RTX 3080, CUDA driver API 13030. The Workshop test rendered six 64 × 64 views at two beauty samples per pixel for each revision of an animated two-part scene. All 36 CUDA passes confirmed OptiX. Changing the body finish from blue to red reversed the first frame's red-minus-blue channel sum with byte-identical part IDs. The SHA-256 values below identify this run.

| Revision | GLB | CUDA sheet |
|---|---|---|
| 1 | `65a3345d82d9e036b895b1f61c5466332a4958f03ef2c8963d8dbee6b28f4029` | `c78a7f4fc2496cff875927e32155bd55df45586356d0457e0cce6bec0c948fae` |
| 2 | `fc6716e93ee6ea66bcdafc3ec4f320c1c97e4197ba893eefd44d6f2983d7a6ea` | `2afbf47ca67b4d6ed15f939ea75712407b0349cd303de4f0744a2d8fafb48856` |

Requesting revision 1 again returned its exact cached receipt. Corrupting its final ID log blocked reuse. Default and explicit CPU requests for the same GLB shared a separate scalar capture. Missing interpreter, disabled CUDA, invalid device and fabricated probe data were rejected. Temporary test outputs were removed. These results cover local execution and cache replay only. Independent cold-render equality, speedup, visual quality, multi-GPU selection, installed workflows and distribution remain unqualified.
