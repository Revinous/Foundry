import {fitVault} from "./scan-vault.mjs";

// Coverage and geometry can have different feathered boundaries. Only the
// fully registered core has a target radius. An outward residual here is
// a risk to strand contact, not a photographic verdict or a strand hit test.
export function fitRegisteredScalp(source,mask,vault){
  const {center,radii,limitMm,maxMm,toleranceMm}=vault;
  if(![limitMm,maxMm,toleranceMm].every(Number.isFinite)||limitMm<=0||
     maxMm<limitMm||maxMm>20||toleranceMm<0)throw Error("Invalid registered fit limits");
  const attempts=[];
  for(const mm of new Set([limitMm,maxMm])){
    const head=fitVault(source,mask,{center,radii,limitMm:mm});
    let measured=0,above=0,peakMm=0,worstVertex=null;
    for(let i=0;i<mask.length;i++){
      if(mask[i]!==1)continue;
      const d=center.map((c,k)=>head.positions[3*i+k]*1000-c);
      const radius=Math.hypot(...d.map((v,k)=>v/radii[k]));
      if(!(radius>0&&Number.isFinite(radius)))throw Error("Unmeasurable scalp fit");
      const excess=Math.hypot(...d)*(1-1/radius);
      measured++;
      if(excess>toleranceMm)above++;
      if(excess>peakMm){peakMm=excess;worstVertex=i;}
    }
    if(!measured)throw Error("No fully registered scalp core");
    attempts.push({limitMm:mm,measured,above,peakMm,worstVertex});
    if(!above)return {head,attempts};
  }
  const err=new Error("Scalp exceeds the registered envelope after allowed correction");
  err.attempts=attempts;
  throw err;
}
