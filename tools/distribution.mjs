import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export const sha = bytes => createHash("sha256").update(bytes).digest("hex");
// Only these independently validated GLB derivatives may be committed as binary fixtures.
export const modelFiles = {
  "examples/models/fox.glb.gz": "9b3e9484cef4bf68a360621bffded1e5775f81a6b974a7ec6316e4aa94f5e457",
  "examples/models/kinetic.glb.gz": "26464760df06b64739e21b043d0bbe1eea08af27a3713d03b96fc70cbcfbf619",
};
export const notices = {
  LICENSE: "283ea6cc2997a1a70da0049e09adf9317bb60ca1b51279b65196b83a69e1996b",
  "tools/offline/THREE-LICENSE.txt": "e981c93a41a4ee2785c1ca73b9f0b66959fcb014d9b8a85fb6155aaffd0eaae7",
  "tools/offline/LTC-LICENSE.txt": "f66da1f6844009742b608aea4678915d3a41619c8d7a2fea8762c95b06d0032e",
};

// One explicit runtime list for the package and the offline Playground.
export const runtimeModules = "animation actor-clock clearance passes archive assembly dynamics rig rig-math production mp4 video edit events glb-binary geometry geometry-core geometry-lattice geometry-profile geometry-project geometry-sheet geometry-sculpt mesh-field topology artist finish material-layers studio studio-guide studio-motion studio-poly studio-revolve studio-ring studio-shapes studio-stack surface-net geometry-sections geometry-boolean glb-export glb-import index joints motion-check paint scene".split(" ");
export const contents = [
  "LICENSE", "package.json", "README.md", "CONTRIBUTING.md",
  ...[...runtimeModules,"types"].flatMap(s => ["dist/" + s + ".js", "dist/" + s + ".d.ts"]),
  ...["balance.mjs", "balance.d.mts", "consumer.mjs"].map(s => "examples/" + s),
  ...["three.mjs", "three.d.mts", "motion.mjs", "resources.mjs", "cinema.mjs"].map(s => "viewer/" + s),
  ...["index.mjs", "index.d.mts", "mmcad.mjs", "refine.mjs", "scene.mjs", "worker.mjs"].map(s => "modeling/" + s),
  ..."ASSEMBLY AUTHORITY-LIGHTING AUTHORITY-PATHS AUTHORITY-SURFACES BEFORE-P0-UNREAL-BLENDER CANVAS-ART-DIRECTION CANVAS-CAPABILITY-SOURCING CANVAS-WATER CREATIVE-AUTHORITY ENVIRONMENT-DETAIL PROCEDURAL-ARCHITECTURE DYNAMICS ECOLOGY HUMANS HUMANS-PORTRAIT PHOTOGRAPHIC-IMPLEMENTATION PHOTOGRAPHIC-PRODUCTION PASSES RIGGING ENGINE-IMPLEMENTATION FORMAT FOUNDRY-STUDIO GEOMETRY GLB IMPLEMENTATION LICENSING MODELING MOTION OFFLINE ORGANIC-REALISM PRODUCTION REALISM RELEASE RENDERING STATUS STUDIO VIEWER WORKSHOP".split(" ").map(s => "docs/" + s + ".md"),
  "docs/foundry.svg", "docs/balance.png",
].sort();

export function checkContents(paths) {
  assert.deepEqual([...paths].sort(), contents, "Package differs from the reviewed file list");
}

export function checkText(file, body) {
  // Do not echo the matched text. Flags require human review before distribution.
  const flags = [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /(?:gh[pousr]_|npm_|github_pat_|sk-(?:proj-)?)[A-Za-z0-9_-]{24,}/,
    /(?:AKIA|ASIA)[0-9A-Z]{16}/, /https?:\/\/[^\s/]+:[^\s/]+@/i,
    /(?:[a-z]:[\\/](?:users|syncorebuild)[\\/]|\/(?:home|Users)\/[^/\s]+\/)/i,
    /(?:access_token|api[_-]?key|_authToken|client_secret|password)\s*[:=]\s*["']?[a-zA-Z0-9_+/-]{12,}/i,
  ];
  assert(!body.includes("\0") && !flags.some(p => p.test(body)), "Review sensitive or binary content in " + file);
}

export function checkManifest(pkg, lock) {
  assert.equal(pkg.name, "@revinous/foundry");
  assert.equal(pkg.private, true, "Registry publication must stay locked");
  assert.equal(pkg.license, "Apache-2.0");
  assert.equal(pkg.version, lock.version);
  assert.equal(pkg.version, lock.packages[""].version);
  for (const field of ["dependencies", "optionalDependencies", "peerDependencies", "bundledDependencies", "bundleDependencies", "bin"])
    assert(!(field in pkg), "Review new distribution surface: " + field);
  for (const hook of ["preinstall", "install", "postinstall", "prepare", "prepack", "postpack", "prepublish", "prepublishOnly"])
    assert(!(hook in pkg.scripts), "Review lifecycle script: " + hook);
  const reviewed = {
    "gltf-validator": ["2.0.0-dev.3.10", "Apache-2.0"],
    pngjs: ["7.0.0", "MIT"], three: ["0.187.0", "MIT"], typescript: ["5.9.3", "Apache-2.0"],
  };
  assert.deepEqual(Object.keys(lock.packages).sort(), ["", ...Object.keys(reviewed).map(k => "node_modules/" + k)].sort());
  assert.deepEqual(pkg.devDependencies, lock.packages[""].devDependencies);
  assert.deepEqual(Object.keys(pkg.devDependencies).sort(), Object.keys(reviewed).sort());
  for (const [name, [version, license]] of Object.entries(reviewed)) {
    const entry = lock.packages["node_modules/" + name];
    assert.equal(pkg.devDependencies[name], version);
    assert.deepEqual([entry.version, entry.license, entry.dev], [version, license, true]);
    assert.equal(entry.resolved, "https://registry.npmjs.org/" + name + "/-/" + name + "-" + version + ".tgz");
    assert.match(entry.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
  }
}
