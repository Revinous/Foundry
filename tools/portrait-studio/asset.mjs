import {sha} from "../organic/evidence.mjs";
import {registeredBuilder} from "../workshop/registered.mjs";
export function portraitAsset(master,probe,grant){
 if(sha(master)!==grant.master||sha(probe)!==grant.probe)throw Error("Expected original registered source and matching light");
 const {baseline,params}=registeredBuilder(grant);
 return {format:JSON.parse(master).head?.pairedSkin?"foundry-portrait/2":"foundry-portrait/1",master:master.toString("utf8"),light:probe.toString("base64"),subject:grant.master,probe:grant.probe,controls:Object.keys(params),params:baseline};
}
