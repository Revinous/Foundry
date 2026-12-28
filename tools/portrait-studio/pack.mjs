import {readFileSync,writeFileSync} from "node:fs";
import {portraitAsset} from "./asset.mjs";
const [master,probe,settings,output]=process.argv.slice(2);
if(!output?.endsWith(".fportrait"))throw Error("Expected master.json studio.rgbe registration.json output.fportrait");
const grant=JSON.parse(readFileSync(settings,"utf8"));
if(!Array.isArray(grant.controls)||!grant.controls.length)throw Error("Explicit control list required");
const asset=portraitAsset(readFileSync(master),readFileSync(probe),grant);
writeFileSync(output,JSON.stringify(asset),{flag:"wx"});
