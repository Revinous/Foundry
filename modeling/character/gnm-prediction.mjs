import {createHash} from "node:crypto";
import {gnmSha,openGNM} from "./gnm-head.mjs";

// A portrait is compared in bind pose. Preserve the original estimated
// camera-space transforms in the private receipt, never in shared scene data.
export function predictionDirection(report,image,stage="fitted"){
  if(!(image instanceof Uint8Array)||report?.version!==1||report.provider!=="google-gnm-v4"||
     report.head!==gnmSha||!["glr_head_small","glr_head_large"].includes(report.landmark)||
     report.source!==createHash("sha256").update(image).digest("hex"))
    throw Error("Unexpected prediction or mismatched reference");
  if(!["initial","fitted"].includes(stage))throw Error("Invalid prediction stage");
  const p=report[stage];
  for(const [k,n] of Object.entries({identity:253,expression:383,rotations:12,translation:3})){
    if(!Array.isArray(p?.[k])||p[k].length!==n||!Array.from(p[k]).every(Number.isFinite))
      throw Error("Invalid prediction "+k);
  }
  return {identity:p.identity.slice(),expression:p.expression.slice()};
}
export function reconstructGNM(head,report,image,stage){
  const direction=predictionDirection(report,image,stage);
  return openGNM(head).build(direction);
}
