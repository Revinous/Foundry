// Stage worker code only. Runtimes, grants and human data are separate inputs.
import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const [web, output] = process.argv.slice(2);
if (!web || !output) throw Error("Expected web tooling directory and new staging directory");
const { buildSync } = createRequire(resolve(web, "package.json"))("esbuild");
const root = fileURLToPath(new URL(".", import.meta.url));
mkdirSync(output);
for (const module of ["calibrated", "continuous", "face_chart", "observe_faces",
                      "register_capture", "scan_observation", "observed_mesh", "densify"]) {
  copyFileSync(resolve(root, module + ".py"), resolve(output, module + ".py"));
}
for (const [tool, bundle] of [["rig_anchors", "rig_anchors.cjs"], ["registered_fit", "registration.mjs"]]) {
  const esm = bundle.endsWith(".mjs");
  buildSync({
    entryPoints: [resolve(root, tool + ".mjs")],
    platform: "node",
    format: esm ? "esm" : "cjs",
    bundle: true,
    ...(esm ? { banner: { js: "import {createRequire as makeRequire} from 'node:module';const require=makeRequire(import.meta.url);" } } : {}),
    outfile: resolve(output, bundle),
  });
  // Imported dependencies may also expose their own argv-based command.
  // Keep the actual command path distinct from the bundle's import.meta.url.
  writeFileSync(resolve(output, tool + ".mjs"), "import './" + bundle + "';\n", {flag:"wx"});
}
