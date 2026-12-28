// Offline local qualification only. No asset discovery or automatic downloads.
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {exportGLB,validateScene} from "../dist/index.js";
import {openHeadData} from "../modeling/character/flame-open.mjs";

const [cache,sha,folder,input]=process.argv.slice(2);
if(!folder||!/^[a-f0-9]{64}$/.test(sha??""))throw Error("Expected cache, trusted cache SHA-256, new folder and optional direction or recipe JSON");
const provider=openHeadData(readFileSync(cache),sha);
const direction=input?JSON.parse(readFileSync(input,"utf8")):{};
const {scene,recipe}=Object.hasOwn(direction,"provider")?provider.reopen(direction):provider.build(direction);
validateScene(scene);
const {bytes}=exportGLB(scene);
const n=recipe.notice;
mkdirSync(folder);
writeFileSync(join(folder,"NOTICE.txt"),[n.name,n.owner,n.source,n.license,n.citation,n.changes].join("\n")+"\n",{flag:"wx"});
writeFileSync(join(folder,"recipe.json"),JSON.stringify(recipe,null,2),{flag:"wx"});
writeFileSync(join(folder,"head.glb"),bytes,{flag:"wx"});
