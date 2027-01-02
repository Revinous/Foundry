import { readFile, mkdir, writeFile, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sha, notices, modelFiles, runtimeModules } from "./distribution.mjs";

const read = path => readFile(new URL("../" + path, import.meta.url));
const source = {
  "index.html": "examples/index.html",
  "three.module.js": "node_modules/three/build/three.module.js",
  "three.core.js": "node_modules/three/build/three.core.js",
};
for (const file of ["three.mjs", "resources.mjs", "motion.mjs", "cinema.mjs"]) source["viewer/" + file] = "viewer/" + file;
for (const file of ["balance.mjs", "iris.mjs", "mochi.mjs", "sculpt.mjs", "lattice.mjs", "playground.mjs", "demo.mjs", "studio.css", "workspaces.mjs", "handoff.mjs", "forms.mjs", "study-mesh.mjs", "hair-lab.mjs", "hair-geometry.mjs", "human-lab.mjs", "human-geometry.mjs", "stage.mjs", "stage.css", "film.mjs", "film.css", "author.mjs", "style.css", "mark.svg"])
  source[file] = "examples/" + file;
for (const file of Object.keys(modelFiles)) source[file.slice("examples/".length)] = file;
for (const file of runtimeModules)
  source["dist/" + file + ".js"] = "dist/" + file + ".js";

export async function siteFile(path, hosted = false) {
  if (path === "licenses.txt") {
    const licenses = [];
    for (const [file, hash] of Object.entries(notices)) {
      const content = (await read(file)).toString().replaceAll("\r\n", "\n").trim();
      if (sha(content) !== hash) throw Error("Notice changed: " + file);
      licenses.push(file + "\n\n" + content);
    }
    const three = (await read("node_modules/three/LICENSE")).toString().replaceAll("\r\n", "\n").trim();
    if (sha(three) !== notices["tools/offline/THREE-LICENSE.txt"]) throw Error("Review Three.js license");
    return Buffer.from("Foundry Studio and sample models · Apache-2.0\nThree.js r187 · MIT\n\n" + licenses.join("\n\n"));
  }
  if (!Object.hasOwn(source, path)) throw Error("Unknown site file");
  const input = source[path];
  const data = await read(input);
  if (modelFiles[input] && sha(data) !== modelFiles[input]) throw Error("Unexpected model: " + input);
  if (hosted && path === "index.html")
    return Buffer.from(data.toString().replace("<body>", '<body data-start="fox">'));
  return data;
}

export const sitePaths = [...Object.keys(source), "licenses.txt"];
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Deploy from this allowlist only. Refuse stale files or links in the build directory.
  const out = resolve(".playground");
  await mkdir(out, { recursive: true });
  for (const entry of await readdir(out, { withFileTypes: true, recursive: true })) {
    const path = resolve(entry.parentPath, entry.name);
    if (entry.isDirectory() && sitePaths.some(file => dirname(resolve(out, file)) === path)) continue;
    if (!entry.isFile() || !sitePaths.some(file => resolve(out, file) === path))
      throw Error("Unexpected site entry: " + entry.name);
  }
  for (const path of sitePaths) {
    const file = resolve(out, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, await siteFile(path, true));
  }
  console.log("Built", sitePaths.length, "public files in .playground");
}
