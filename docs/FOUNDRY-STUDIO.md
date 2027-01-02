# Foundry Studio implementation and qualification runbook

## Goal and boundaries

Replace the hosted Playground at /Foundry/ with a responsive, keyboard-operable workshop. Visitors should be able to start working immediately with original sample geometry, explore individual systems, and leave with a useful artifact. Ship the same site through npm run demo and GitHub Pages. Keep the five existing examples, editable projects, browser-local imports and downloads. Use the public core and the existing Three.js distribution. No external CDNs, telemetry, credentials, remote execution, private engine, personal photos or scan derivatives.

A working control must affect actual geometry, light, material, motion or exported data. Distinguish procedural studies from capture reconstruction. Display clear limits for the browser, optional local tools and agent handoff. Every milestone requires runnable checks, direct interaction and artifact inspection where applicable. A green job alone does not verify appearance.

## S0 · Baseline, integration and ownership

1. Branch in a clean worktree of public main. Record the base revision and compare Pages against examples/index.html, tools/playground-site.mjs and the Verify workflow. Never stage from a private development tree.
2. Run npm ci --ignore-scripts and npm run build with Node 22 or 24. Do not modify packaging dependencies to distribute sample assets. Keep the checked license hashes and sample hashes.
3. The shell owns header, navigation, scene editor, import/export, layout and status. Each lab is an isolated ES module under examples with one entry, mount({canvas, panel, status}). It returns a controller with dispose(), reset() and exportPNG(). Canvas is a dedicated focusable WebGL canvas, panel a scrollable container, status a function accepting a short plain text message. Clean up events, RAF, geometries, textures and contexts on navigation. Use relative ./three.module.js and ./dist/ imports. No inline handlers, HTML from user input, style attributes or cross-origin dependencies.
4. A generator panel accepts a validated public scene through a separate callback. Keep all edits in the existing scene session. The shell handles errors before replacing user work. Abort stale asynchronous loads.
5. S1, S2, S3 and S4 proceed in parallel on disjoint files. S5 follows the shared scene contract. S6–S8 require the combined site.

## S1 · Studio shell and editor

- Keep one orbitable hero viewport, persistent navigation, concise labeled tools and an inspector with a useful initial selection. Separate editing actions from model choice and inspection. Preserve Undo, keyboard focus, reset, pan, zoom, fit, file open, component selection, material edits, topology, sculpt, lattice, code replay, scene, GLB and stage round trips.
- Adapt to narrow widths and short screens with reachable actions, scrollable panels and a stable canvas. Respect reduced motion. Avoid sending hidden renderers a continuous animation loop. Recover from failed imports and unavailable WebGL with actionable messages.
- Exercise desktop and phone widths. Verify selecting one part, editing its finish without changing siblings, editing a shape and undoing, brushing, downloading and reopening a valid GLB. Check incorrect input leaves the session usable. Review screenshots.

## S2 · Hair Lab

- Create a synthetic, seeded browser study of individual fibers. Expose curl, spread or density, light response and wind. Recompute curved strand geometry and render motion directly. Include orbit, reset, pause, an export and a useful explanation of what is estimated. Protect against unbounded mesh allocation. Prove deterministic generation and stable attachment in tests. Verify the viewport changes during edits, wind can stop, and the exported artifact opens.
- This public demo is a procedural example. Keep local training, capture ingestion and private fitted models outside distribution.

## S3 · Human Studio

- Offer an original procedural head study with responsive controls for anatomy, surface response and lighting. Use public geometry only. Avoid references to real identities or claims of photographic reconstruction. Support orbit and reset, download a still, verify deformation from multiple angles, and test numerical bounds on generated positions.
- Document any approximate modeling assumptions. Verify repeated navigation restores the main scene without leaking resources.

## S4 · Procedural modeling

- Generate a curated parametric object with the public Foundry APIs. Provide visually distinct presets and several continuous parameters, bounded generation and deterministic rebuilding. Preview and open as an ordinary editable scene. Include materials and stable component IDs. Validate all presets, extremes, GLB round trips and a downstream edit.
- Reuse main inspector, material, replay and export behavior. Preserve the last valid scene when generation fails.

## S5 · Motion, film, developer and agent use

- Exercise existing rig editing, playback, timeline seek, supported event triggers, staging, camera cuts, project save and browser export. Feature-detect encoding and give an accurate fallback if unavailable. Qualify the output container and dimensions on a supported browser.
- Surface the JavaScript example and an explicit file boundary for local production. A user can pass a scene to a local Foundry installation. For assistants expose an inspectable, constrained edit request and validate the returned data before application. Refuse unknown fields, executable code, out-of-range values and stale bindings. No direct provider connection, secrets or server on Pages.
- Verify the outbound request, successful import, stale/invalid import and recovery. Distinguish manual file exchange from a live provider or local daemon.

## S6 · Integrate and qualify

- Extend the static allowlist for the reviewed modules and styles only. Update the package documentation inventory, README and entry points. Test the site from a nested path with the Pages start flag and CSP. Exercise every workspace through visible controls. Inspect console errors, missing modules, keyboard navigation, mobile overflow, return paths and state retention.
- Run npm test, npm run example, npm run playground:build, then npm run release:check on a clean commit. Inspect the exact staged diff and built file list for private content. Capture failures and repair at source before publishing. Qualify browser-only functionality separately from offline algorithms.

## S7 · Publish

- Compare origin/main to base, integrate compatible concurrent work if needed. Push reviewed changes to public Foundry. The Verify workflow runs Linux and Windows on Node 22 and 24. Only the main push can publish the allowlisted .playground artifact after all matrix jobs pass. Inspect failing logs and fix the root cause. Never bypass the job or publish the repository root.

## S8 · Live acceptance and rollback

- Confirm the Pages deployment commit and fetch the actual public site. Check loaded modules and representative interactions across editor, labs, procedural modeling and exports on the live URL. Account for CDN delay and report any unverified capability explicitly.
- For a broken deployment, revert only the Studio commit range through a new reviewed change, rerun the same gates and confirm the previous site is usable. Never force-push, erase evidence or remove unrelated work. Record the tested browser, dimensions, passing paths, limitations and revision in the handoff.
