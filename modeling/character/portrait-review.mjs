import {heldOutPixels} from "./dense-fit.mjs";
const views=["front","side","other","neutral","blink","glance","hair","unlit","reverse","clay","pressed","released"];
const digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);

// Fail closed. Input judgements are already verified by the consumer's SDK
// receipt verifier. This module never authorizes model, storage or retry work.
export function inspectTake({control,receipt,target,source,render,master,artifact,judgments=[]}){
  if(!digest(master)||!digest(artifact)||receipt.src!==artifact||receipt.metrics.report.sha!==master||
    source.image!==control.front||render.image!==receipt.front||
    views.some(k=>!digest(receipt[k])))throw Error("Stale portrait evidence");
  const issues=[],observed=heldOutPixels(source,target,render);
  if(observed.after>=observed.before)issues.push("landmark regression");
  if(receipt.front!==receipt.neutral||receipt.front!==receipt.released)issues.push("neutral state changed");
  if(new Set(views.filter(k=>!["neutral","released"].includes(k)).map(k=>receipt[k])).size!==views.length-2)
    issues.push("duplicate required views");
  if(!receipt.metrics.skin.roughness?.regional||receipt.metrics.skin.unsupported.length)issues.push("material loss");
  const findings=[];
  for(const view of ["front","side"]){
    const a=control[view],b=receipt[view];
    const matches=judgments.filter(j=>j.left===a&&j.right===b||j.left===b&&j.right===a);
    if(!digest(a)||a===b||matches.length!==1){issues.push(view+" unverified");continue;}
    const j=matches[0],candidate=j.left===b?"left":"right";
    if(j.preferred!==candidate)issues.push(view+" improvement unconfirmed");
    if(j[candidate+"_photographic"]!==true)issues.push(view+" photographic rejection");
    findings.push({view,defect:j.defect,remedy:j.remedy});
  }
  return {observed,issues,findings,eligibleForIndependentSignoff:issues.length===0};
}

// Compare only verified SDK receipts. A preferred render may still be synthetic.
// Pin the viewer bytes separately because renderer changes can share one anatomy.
export function inspectAnatomyViews({control,candidate,artifacts,judgments}){
 const issues=[],findings=[];
 const valid=(r,key)=>r?.src===artifacts[key]&&digest(r.src)&&r.frames?.front===r.frames?.reset;
 if(!valid(control,"control")||!valid(candidate,"candidate")||candidate.src===control.src)
   throw Error("Stale viewer or neutral pose");
 for(const r of [control,candidate]){
   const required=["front","three","side","reverse","clay",...(r===candidate?["blink","lips"]:[])];
   const values=required.map(k=>r.frames[k]);
   if(!values.every(digest)||new Set(values).size!==values.length)throw Error("Missing distinct inspection frames");
 }
 for(const k of ["front","three","side"]){
   const a=control.frames[k],b=candidate.frames[k];
   const pair=judgments.filter(j=>(j.left===a&&j.right===b)||(j.right===a&&j.left===b));
   if(a===b||pair.length!==1){issues.push(k+" unverified");continue}
   const [j]=pair,side=j.left===b?"left":"right";
   const preferred=j.preferred===side,photographic=j[side+"_photographic"]===true;
   if(!preferred)issues.push(k+" improvement unconfirmed");
   if(!photographic)issues.push(k+" photographic rejection");
   findings.push({view:k,preferred,photographic,defect:j.defect,remedy:j.remedy});
 }
 return {issues,findings,retainControl:issues.length!==0,readyForMotionReview:issues.length===0};
}
