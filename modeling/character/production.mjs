import {createHash} from "node:crypto";
import {openPortrait,portraitRecipe} from "./portrait.mjs";
import {fitPortrait} from "./dense-fit.mjs";
import {dressPortrait} from "./wardrobe.mjs";

export const productionRanges={lidCover:[0,1],alarSoftness:[0,1],denseWeight:[0,1],fiberResponse:[0,1],follicleFit:[0,1],clothEase:[0,1],scatter:[.1,4],jawOpen:[0,1.85]};
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
function validate(input){
  if(!input||Object.keys(input).length!==Object.keys(productionRanges).length)throw Error("Missing production direction");
  for(const [key,[lo,hi]] of Object.entries(productionRanges))
    if(!Object.hasOwn(input,key)||!Number.isFinite(input[key])||input[key]<lo||input[key]>hi)throw Error("Invalid "+key);
}
export function productionTake(master,reference,registration,direction){
  validate(direction);
  const {source,target}=registration;
  if(!reference?.sha||![source?.image,target?.image,source?.detector].every(h=>/^[a-f0-9]{64}$/.test(h))||
    source.image===target.image||source.detector!==target.detector||source.width!==720||source.height!==800)
    throw Error("Missing registered reference pair");
  const payload={version:2,master,reference:hash(reference),registration:hash(registration),direction};
  return structuredClone({...payload,sha:hash(payload)});
}
export function openTake(take,reference,registration){
  const {sha,...payload}=take;
  if(hash(payload)!==sha||productionTake(take.master,reference,registration,take.direction).sha!==sha)throw Error("Stale portrait inputs");
  const {lidCover,alarSoftness,denseWeight,...style}=take.direction;
  const active=portraitRecipe(take.master.params,reference,{...take.master.controls,...style});
  const character=openPortrait(active,reference,{lidCover,alarSoftness});
  const fit=fitPortrait(character,{...registration,weight:denseWeight});
  const wardrobe=dressPortrait(character);
  return {character,report:{sha,fit,wardrobe}};
}
