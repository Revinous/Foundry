import {refineAuricles} from "./auricle-detail.mjs";
import {installIntrinsicSkin} from "./intrinsic-skin.mjs";
import {portraitStage} from "./registered-portrait.mjs";
import {installMeasuredSkin,skinTransport} from "./measured-skin.mjs";
import {studioProbe} from "./portrait-hdr.mjs";

// A host-supplied lighting buffer and aggregate optical coefficients.
// This API never accepts shader source, asset locations or executable
// fields from a character recipe. The host supplies a trusted texture.
export function physicalPortrait(canvas, character, uv, texture,
  {lids, fixation, size, groomBind, probe, optics, expression={}, auricleDetail=false, intrinsic, measured=true}={}) {
  if(typeof measured!=="boolean")throw Error("Expected measured skin toggle");
  if(typeof auricleDetail!=="boolean")throw Error("Expected auricle detail toggle");
  if(intrinsic!==undefined&&(!intrinsic||typeof intrinsic!=="object"||Array.isArray(intrinsic)))
    throw Error("Expected intrinsic material controls");
  const {cornealGlare=.5,lockVariation=.5,irisStructure=0,lidFold=0,fibreRoughness=0,earRelief=0,cartilageDetail=0,lidContact=0,strandDispersion=0}=expression;
  if(![cornealGlare,lockVariation,irisStructure,lidFold,fibreRoughness,earRelief,cartilageDetail,lidContact,strandDispersion].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||
     (cornealGlare!==.5&&!probe))throw Error("Invalid portrait surface controls");
  if(measured)skinTransport(optics);
  return portraitStage(canvas,character,uv,texture,{
    size,lids,fixation,groomBind,flyawayControl:intrinsic?.flyawayControl,lockVariation,irisStructure,lidFold,fibreRoughness,lidContact,strandDispersion,
    refineSurface:(earRelief||cartilageDetail)?(T,g)=>refineAuricles(T,g,earRelief,cartilageDetail):auricleDetail?refineAuricles:undefined,layeredEyes:true,volumeHair:true,skinDiffusion:true,
    physicalStage({T,scene,head,key,rim,painted,source}){
      if(measured)installMeasuredSkin(painted,optics);
      if(intrinsic)installIntrinsicSkin(painted,source,intrinsic);
      return probe?studioProbe(T,scene,head,key,rim,{...probe,cornealGlare}):undefined;
    }
  });
}
