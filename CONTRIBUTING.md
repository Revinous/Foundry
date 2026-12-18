# Contributing to Foundry

Use Node.js 22 or newer. Run `npm ci --ignore-scripts`, `npm test` and `npm run example` from a clean checkout. Run `npm run demo` for browser changes. Keep contributions independent of any specific model provider or private application.

Describe the scene invariant, a small original reproduction, the changed public behavior, and the exact tests run. Include a negative case and a round trip for contract changes. Check results at key times and between keys. Explain any precision loss, performance impact or unsupported path. Update the runbook and contract when behavior changes.

Keep generated builds, credentials, user assets, private prompts and third-party binaries out of commits. Include provenance for new fixtures and follow the [licensing checklist](docs/LICENSING.md). By contributing, you agree to provide your original contribution under the repository’s Apache 2.0 license.
