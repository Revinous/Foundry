// Save a normal Foundry film and a sidecar that cannot silently drift to a newer cut.
import {createHash} from "node:crypto";
import {writeFile} from "node:fs/promises";
import {createProduction} from "../../dist/index.js";
const [example,prefix,options="{}"]=process.argv.slice(2);
if(!["environment","coast","meadow","humanoid","patch","performance"].includes(example)||!prefix)throw Error("Expected example name and new output prefix");
const make=await import("./"+example+".mjs");
const {scene,cut,world}=await make[example](JSON.parse(options));
const production=await createProduction(scene),text=production.save(cut);
const filmSha256=createHash("sha256").update(text).digest("hex");
await writeFile(prefix+".film.json",text,{flag:"wx"});
await writeFile(prefix+".world.json",JSON.stringify({filmSha256,world},null,2),{flag:"wx"});
console.log({filmSha256,revision:production.revision,nodes:scene.nodes.length,frames:production.compile(cut).frames});
