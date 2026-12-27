import {registeredField} from "./scan-fields.mjs";
import {captureGloss} from "./scan-gloss.mjs";

// Legacy scan fallback. A relative specular chart supplies variation,
// never a measured BRDF. Width remains a separate material input.
export function reflectionProxy(mesh,bgr,digest,original,options={}){
  const {gain=1,region=()=>1}=options;
  if(!Number.isFinite(gain)||gain<0||gain>2||typeof region!=="function")throw Error("Invalid reflection gain");
  const chart=captureGloss(bgr,digest,original,1);
  const pixels=chart.values.map((_,i)=>bgr[3*i+1]);
  const value=(intensity,k)=>Math.max(0,Math.min(255,Math.round(255*(.28*gain*k*Math.max(.16,Math.min(2.35,intensity/96))-.01)/.99)));
  const atlas=registeredField(mesh,{...chart,values:pixels},(x,y,z,h)=>{
    const k=region(x,y,z);
    if(!Number.isFinite(k)||k<0||k>3)throw Error("Invalid reflection region");
    return value(h,k);
  });
  return atlas;
}
