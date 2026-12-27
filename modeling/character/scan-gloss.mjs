import {captureDigest} from "./scan.mjs";

// Recover the full specular proxy only when every averaged texel
// reproduces the approved capture. Retain the original lobe mapping.
export function captureGloss(bgr,digest,original,contrast){
  if(!(bgr instanceof Uint8Array)||bgr.length!==1024*1024*3||captureDigest(bgr)!==digest||
    !Array.isArray(original)||original.length!==512*512||!Number.isFinite(contrast)||contrast<=0||contrast>1)
    throw Error("Invalid gloss reference");
  const values=new Array(1024*1024);
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    let sum=0;
    for(const j of [0,1,1024,1025]){
      const k=y*2048+2*x+j,v=bgr[3*k+1];
      sum+=v;
      values[k]=Math.round(128+(96-v)*contrast*.65);
    }
    if(Math.round(sum/4)!==original[y*512+x])throw Error("Gloss registration mismatch");
  }
  return {width:1024,height:1024,values};
}
