// Measurements are review context, never proof of beauty, identity or realism.
// Host provides the approved reference digest and the exact baked revision.
import {check,digest,key,text,sha} from "./evidence.mjs";
import {faceBindings} from "../../modeling/character/lips.mjs";

const features={
  "en-en":["leftInnerCanthus","rightInnerCanthus"],
  "ex-ex":["leftOuterCanthus","rightOuterCanthus"],
  "ch-ch":["leftCornerUpper","rightCornerUpper"]
};
const positive=x=>Number.isFinite(x)&&x>0;

export function comparePortrait(film,receipt,reference,approved){
  const p=receipt?.portrait;
  check(typeof film==="string"&&sha(film)===receipt?.proof?.filmSha256,"Wrong portrait film");
  const {scene}=JSON.parse(film);
  check(p?.version===2&&digest(p.master)&&digest(p.target)&&digest(receipt.proof?.filmSha256)
    &&p.units==="m"&&p.correspondence.units==="m","Expected a bound metric portrait");
  const bindings=faceBindings(scene,p.correspondence.detail);
  check(key(bindings)===key(p.correspondence),"Stale facial landmarks");
  check(reference?.version===1&&reference.unit==="mm"&&reference.pose==="neutral"&&
    text(reference.source)&&text(reference.population)&&digest(approved)&&key(reference)===approved,
    "Unverified facial reference");
  const measures=reference.measures;
  check(Array.isArray(measures)&&measures.length>0&&new Set(measures.map(m=>m.id)).size===measures.length,
    "Missing or duplicate reference measurement");
  const observations=[],missing=[];
  for(const {id,mean,sd} of measures){
    check(text(id)&&positive(mean)&&positive(sd),"Invalid measurement");
    if(!Object.hasOwn(features,id)){
      missing.push(id);
      continue;
    }
    const [a,b]=features[id].map(name=>bindings.anchors[name].rest);
    const mm=1000*Math.hypot(...a.map((x,i)=>x-b[i]));
    check(positive(mm),"Missing geometry");
    observations.push({id,mm,mean,sd,delta:mm-mean});
  }
  return {master:p.master,target:p.target,film:receipt.proof.filmSha256,
    source:reference.source,population:reference.population,reference:approved,unit:"mm",
    observations,missing,status:observations.length?"context only":"no comparable landmarks"};
}
