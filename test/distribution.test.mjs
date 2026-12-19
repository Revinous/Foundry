import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkContents, checkManifest, checkText, contents } from "../tools/distribution.mjs";

test("distribution rejects extra files, missing notices and local paths", () => {
  checkContents(contents);
  for (const paths of [[...contents, "dist/secret.js"], [...contents, "engine.wasm"], contents.filter(p => p !== "LICENSE")])
    assert.throws(() => checkContents(paths));
  for (const text of ["npm_" + "A".repeat(32), ["C:", "Users", "example"].join("/"), "private" + "\0data"])
    assert.throws(() => checkText("source", text));
});

test("a new dependency, lifecycle hook or publication flag needs review", () => {
  const json = file => JSON.parse(readFileSync(new URL("../" + file, import.meta.url)));
  const pkg = json("package.json"), lock = json("package-lock.json");
  checkManifest(pkg, lock);
  for (const change of [{ private: false }, { dependencies: { library: "1" } }, { scripts: { prepare: "build" } }])
    assert.throws(() => checkManifest({ ...pkg, ...change }, lock));
  lock.packages["node_modules/other"] = {};
  assert.throws(() => checkManifest(pkg, lock));
});
