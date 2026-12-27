# Foundry Systems Canvas creative authority audit

## Scope and evidence

The review covers the interactive Canvas engine shipped as 0.4.61, its cinematic scene export, the Syncore site and detail prompts, scoped revisions, archive replay, preview and bundle checks. The [review register](../canvas-engine/authority.json) covers 52 source files. Each row gives the primary responsibility, relevant controls, review rationale, evidence reference and reviewed source digest. Files can serve several roles. Evidence references identify related tests and do not establish full branch coverage. The separate general modeling SDK, workstation tools and third-party renderers are outside this boundary.

| Area | Finding and decision | Evidence |
|---|---|---|
| Site and detail generation | The client directed a round decorated platform even though the compiler considered it optional. The detail prompt now conditions it on the site design. The scoped art guide exposes the choices. The old wording remains only for matching pending receipt identities. | Syncore world author, construction and staged recovery tests |
| Route construction | Connection, clearance and foot contact are required. Platform shape and ornament placement are independent choices. A hub asset alone never requests display. | [Paths](AUTHORITY-PATHS.md) |
| Architectural finish and scatter | Optional trim can be omitted. Seeded plant geometry is independent of the palette. Existing custom asset geometry stays authored. | [Surfaces](AUTHORITY-SURFACES.md) |
| Terrain and composition | Rock bands and natural shore irregularity can be directed independently. Terrain reuse keys follow the inputs. Footprint protection, active graph identity and bounds remain enforced. | [Surfaces](AUTHORITY-SURFACES.md) |
| Lighting, motion and water | Respect authored horizon. Separate indirect sky, daylight response, immersion tint, costume palette and track effects from physical contact and live events. | [Lighting and motion](AUTHORITY-LIGHTING.md) |
| Projection, submission and inspection | Keep culling, refraction bounds, data freshness, batching, measured evidence and stable interaction. The default camera, follow framing, screen affordances and fallback grid remain application conventions. | Register and engine tests |

### What the guard does

Run `node authority.mjs` in canvas-engine. The same check runs for prepack, the engine test suite, Foundry CI where the private engine is present, and Syncore preview and module production. Syncore checks the installed copy, even after an install with lifecycle scripts disabled. The check reads all source files including embedded shader code. It rejects unregistered and retired files, changes to reviewed contents, invalid categories, missing rationale or evidence, and creative entries without named controls. CRLF and LF are equivalent.

For a change, inspect the specific diff. Identify physical and technical duties, author decisions and any compatibility fallback. Add behavioral evidence for absent, explicitly set and invalid values, plus recomposition and replay where applicable. Update only the matching register rows after review. Changes to host prompt language require the client and server contract tests as well. Do not regenerate all digests as a routine build step.

This is a review gate. A maintainer can still approve a poor choice, and the check cannot grade artistic intent or establish test coverage from a string. Prepack alone can be skipped with disabled lifecycle scripts. Review changes to the registry and check itself separately.

### Limits

Existing unconfigured worlds keep their saved data but visually adopt neutral joins. An explicitly requested decoration needs compatible geometry and room. The branch setting means at least three physical exits, not three graph records. The current policy applies world-wide. Per-junction ornament selection, general custom runner rigs, independent control of every atmospheric and material function, and full parity with offline shaders remain outside the exposed vocabulary. The recorded lighthouse base sample is partial. No claim of a new artistic score, complete physical certification or a public release follows from the audit.
