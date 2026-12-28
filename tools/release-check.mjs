// Run from the repository root with npm run release:check. No publish command.
import assert from "node:assert/strict";
import { releaseScope } from "./qualification.mjs";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, lstatSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { checkContents, checkManifest, checkText, contents, modelFiles, notices, sha } from "./distribution.mjs";

const root = process.cwd();
const text = path => readFileSync(path, "utf8");
const json = path => JSON.parse(text(path));
const run = (exe, args, cwd = root) => execFileSync(exe, args, { cwd, encoding: "utf8", windowsHide: true }).trim();
const git = (...args) => run("git", args);
const node = (args, cwd) => run(process.execPath, args, cwd);
const npm = (args, cwd) => node([process.env.npm_execpath, ...args], cwd);
const pkg = json("package.json");
const lock = json("package-lock.json");
checkManifest(pkg, lock);
assert.equal(git("status", "--porcelain", "--untracked-files=normal"), "", "Commit or isolate changes first");
const files = git("ls-files", "-z").split("\0").filter(Boolean);
const hashes = {};
function inspect(path, data) {
  if (Object.hasOwn(modelFiles, path)) {
    assert.equal(sha(data), modelFiles[path]);
  } else if (path === "docs/balance.png") {
    assert.equal(sha(data), "e51e395db4f97a1ab25e179034613f0453a6ef496a69a993f29b9ae6c4e4e3ec");
  } else {
    checkText(path, new TextDecoder("utf-8", { fatal: true }).decode(data));
  }
}
for (const file of files) {
  assert(lstatSync(file).isFile(), "Expected a plain source file");
  assert(!/(^|\/)\.env|\.(?:pem|key|pfx|pyc|wasm|exe|dll|tgz|db|blend|glb)$/i.test(file), "Unexpected source artifact");
  const bytes = readFileSync(file);
  inspect(file, bytes);
  hashes[file] = sha(bytes);
}
for (const [file, expected] of Object.entries(notices))
  assert.equal(sha(text(file).replaceAll("\r\n", "\n").trim()), expected, "License changed: " + file);
// A distributable source package has no private verifier. Reject autonomy
// claims here instead of accepting a hand-written pass in package metadata.
const autonomousCapabilities = await releaseScope({ claims: pkg.autonomousCapabilities });
assert.equal(autonomousCapabilities.verified.length, 0);
assert.equal(autonomousCapabilities.fully_integrated, false);
assert(autonomousCapabilities.unqualifiedByDefault.length > 0);
const evidence = {
  autonomousCapabilities,
  commit: git("rev-parse", "HEAD"), tree: git("rev-parse", "HEAD^{tree}"), source: hashes,
  package: pkg.name, version: pkg.version, license: pkg.license, runtimeDependencies: [],
  tools: { node: process.version, npm: npm(["--version"]), tsc: node(["node_modules/typescript/bin/tsc", "-v"]),
    os: process.platform, arch: process.arch },
  limitations: ["Development tarball only", "No native engine redistribution", "No registry publication"],
  rollback: "npm install --offline --ignore-scripts --save-exact ./previous-verified.tgz",
};
const scratch = mkdtempSync(join(tmpdir(), "foundry-release-"));
try {
  const pack = () => JSON.parse(npm(["pack", "--ignore-scripts", "--json", "--pack-destination", scratch]))[0];
  const packed = pack();
  checkContents(packed.files.map(f => f.path));
  const tarball = join(scratch, packed.filename);
  const digest = sha(readFileSync(tarball));
  assert.equal(pack().integrity, packed.integrity, "Repeated pack differs");
  assert.equal(sha(readFileSync(tarball)), digest);
  const client = join(scratch, "client");
  mkdirSync(client);
  writeFileSync(join(client, "package.json"), '{"private":true,"type":"module"}');
  npm(["install", "--offline", "--ignore-scripts", "--no-fund", "--no-audit", "--save-exact", tarball], client);
  const installed = join(client, "node_modules", pkg.name);
  const installedLock = json(join(client, "package-lock.json"));
  assert.deepEqual(Object.keys(installedLock.packages).sort(), ["", "node_modules/" + pkg.name]);
  assert.equal(installedLock.packages["node_modules/" + pkg.name].integrity, packed.integrity);
  function walk(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      assert(entry.isDirectory() || entry.isFile(), "Unexpected link in package");
      return entry.isDirectory() ? walk(join(dir, entry.name)).map(s => entry.name + "/" + s) : [entry.name];
    });
  }
  checkContents(walk(installed));
  const manifest = {};
  for (const path of contents) {
    const actual = readFileSync(join(installed, path));
    inspect(path, actual);
    assert.equal(sha(actual), sha(readFileSync(path)), "Unexpected packed bytes: " + path);
    manifest[path] = sha(actual);
  }
  checkManifest(json(join(installed, "package.json")), lock);
  const consumer = JSON.parse(node(["node_modules/" + pkg.name + "/examples/consumer.mjs"], client));
  assert(consumer.travelMetres > .06 && consumer.parent !== consumer.digest);
  const snippets = [...text("README.md").matchAll(/^```js\r?\n([\s\S]+?)^```/gm)];
  assert(snippets.length >= 3, "Missing README examples");
  for (const [i, [, code]] of snippets.entries()) {
    const name = "example-" + i + ".mjs";
    writeFileSync(join(client, name), code);
    node([name], client);
  }
  writeFileSync(join(client, "smoke.mts"), text("test/fixtures/consumer.mts"));
  node([resolve("node_modules/typescript/bin/tsc"), "--strict", "--noEmit", "--module", "nodenext",
    "--target", "es2022", "--noUncheckedIndexedAccess", "smoke.mts"], client);
  node(["--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { importGLB } from "@revinous/foundry";
    import { readFileSync } from "node:fs";
    import { sceneAdapter, geometryAdapter } from "@revinous/foundry/modeling";
    import { buildGeometry, inspectTopology, modifyGeometry } from "@revinous/foundry/geometry";
    const block = buildGeometry({ id: "body", shape: {
      kind: "extrude", profile: [[0,0], [1,0], [0,1]], height: 1
    } });
    assert.equal(block.indices.length, 24);
    const refined = modifyGeometry(block, [{ kind: "refine", centers: [[0, 0, 0]], radius: 0.2 }]);
    assert.equal(inspectTopology(refined).boundaryEdges, 0);
    assert(refined.indices.length > block.indices.length);
    assert.deepEqual(geometryAdapter().capabilities, ["create", "revise"]);
    import { createViewport } from "@revinous/foundry/viewer";
    assert.equal(typeof createViewport, "function");
    assert.deepEqual(sceneAdapter().capabilities, ["create", "resize"]);
    assert.equal(importGLB(readFileSync("balance.glb")).scene.clips[0].id, "rock");
  `], client);
  Object.assign(evidence, { sha256: digest, integrity: packed.integrity, files: manifest, consumer,
    bytes: packed.size, readmeExamples: snippets.length });
  const output = resolve("release-evidence");
  mkdirSync(output, { recursive: true });
  const report = join(output, "candidate.json");
  writeFileSync(report, JSON.stringify(evidence, null, 2) + "\n");
  console.log("Verified", pkg.version, contents.length, "files at", evidence.commit, "SHA-256", digest);
  console.log("Clean offline install, declarations, exports and", snippets.length, "README examples passed.");
  console.log(autonomousCapabilities.unqualifiedByDefault.length,
    "inventoried capabilities require private verification. No autonomous capability certified.");
  console.log("Local evidence:", report);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
