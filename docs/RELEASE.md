# Release and compatibility guide

Foundry is a source release. The repository is public. The development tarball is for local testing and carries `private: true`. When verification passes on main, GitHub Actions publishes the [Playground](https://revinous.github.io/Foundry/) to GitHub Pages. The site contains the web editor, bundled browser modules, notices and the two approved sample exports. The npm package excludes the hosted editor and model assets. A registry release or a bundled renderer requires its own maintainer decision.

## Reproduce a candidate

Use a clean checkout of the proposed commit with npm and Node 22 or 24.

```sh
git rev-parse HEAD
npm ci --ignore-scripts
npm test
npm run example
npm run release:check
```

1. Review the diff and source provenance. Confirm that examples and illustrations are redistributable. Review [licenses and engine exclusions](LICENSING.md), including the offline tools. Inspect any changed lockfile, CI action or license hash against upstream. The sensitive text check is a limited pattern scan. Review new assets and content manually.
2. Check the [Windows and Linux jobs](https://github.com/Revinous/Foundry/actions/workflows/ci.yml) for the exact commit. Both Node versions must pass on each OS. Each matrix job uploads JSON evidence. The Ubuntu Node 24 job also stages the site on pushes to main. Only the separate deployment job receives Pages write permission. Keep these records with the candidate before the artifacts expire.
3. Inspect `release-evidence/candidate.json` for the commit, tree, toolchain, source and installed file hashes, tarball SHA-256, integrity, consumer result, limitations and rollback. The check packs twice, installs offline in an empty directory, verifies the exact files and dependency graph, runs the examples and checks declarations. Temporary installs and tarballs are discarded.
4. To retain a test package, run `npm pack --ignore-scripts` from the same build. Compare its SHA-256 against that job's evidence before use. Investigate differences in content or packaging tools. The version string alone cannot identify a development package.
5. Before publication record the maintainer, intended channel, reviewed artifact digest, test evidence, open issues, approvals and a tested last-known-good rollback. A registry proposal must explicitly change and review the publication guard, package name, version, notes and compatibility tests. Never disable the guard in an automated push. Review bundled engines separately.

## Compatibility matrix

| Interface | Tested contract | Limits |
| --- | --- | --- |
| Core and archives | ESM, TypeScript 5.9.3, draft scene v1 and original Phase C archive | Node 22 and 24 CI. Check a specific commit for results. |
| GLB | [Self-contained GLB 2.0 profile](GLB.md), original and current writers | Unsupported features may require the original authoring tool. |
| Viewer | Host supplies Three.js 0.187.0 with WebGL 2 | [Windows Chromium checks](STATUS.md). No general device performance guarantee. |
| Native geometry | Browser and Node module, version 1 native design and adapter | [Geometry profile](GEOMETRY.md). No engine binary. |
| Modeling | Node scene adapter with draft v1, optional pinned [mmcad 0.4.1](MODELING.md) | Actual Wasm qualification on Windows with Node 24 only. Engine excluded. |
| Motion | Draft joints and clips, host events and checkpoints | Host owns delivery and persistence. |
| Offline diagnostic | [Windows x64 CPU experiment](OFFLINE.md) | Source tools only. Runtimes and worker binaries excluded. |
| Syncore | Earlier packed development snapshot tested on one supported animated master in Windows Sandbox | Private consumer. Requalify the exact package before rollout. |

## Protect existing files

The [compatibility fixture](https://github.com/Revinous/Foundry/blob/main/test/fixtures/archive-833e954.json) was written by the [Phase C implementation](https://github.com/Revinous/Foundry/commit/833e954). Keep its bytes fixed. Add each future writer's fixture alongside it. Before freezing a format, verify older scene JSON, archive manifests, component identity, material bindings, animation samples and GLB import. Reject unknown versions or mismatched derivatives without modifying the master.

Announce deprecations in release notes with replacement APIs, affected readers and a migration example. Keep the previous reader available. Back up the source, archive and derivatives, migrate to a fresh location by explicit request, then reopen and compare IDs, materials and poses before switching. Preserve the old files for rollback.

## Roll back a regression

Disable the affected integration in the consumer. Verify the retained tarball against its own recorded digest, then in the consumer run

```sh
npm install --offline --ignore-scripts --save-exact ./previous-verified.tgz
```

Use the matching reader and restore the untouched backup if the new format cannot be read. Recheck the failing scene, lockfile and consumer tests before re-enabling. For a source regression, revert the responsible commit through normal review and rerun the matrix. Document affected versions and issue an advisory if users need to act. Handle sensitive details privately.
