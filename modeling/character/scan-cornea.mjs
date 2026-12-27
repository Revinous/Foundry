import {tau} from "./surface.mjs";

// Schematic visible-light eye in millimetres. The registration supplies
// the extrapolated scleral pole, not an individual corneal topography.
export function anterior(r){
  return 1.33-r*r/(7.72+Math.sqrt(7.72**2-.74*r*r));
}
function posterior(r){
  return 1.33-.55-r*r/(6.5+Math.sqrt(6.5**2-r*r));
}

export function chambers(part,name,[x,y,z]){
  // Two nested closed, outward surfaces. Close both volumes inside the
  // opaque globe, behind the iris. Do not model a second air boundary.
  for(const [label,width,sag,back] of [
    ["Cornea",6.44,anterior,-4.84],["Aqueous",5.85,posterior,-4.39]]){
    part(name+label).patch(96,44,(u,v)=>{
      const row=Math.round(v*44),a=tau*u;
      const r=width*(row===0?0:row===1?1:(44-row)/42);
      const depth=row<=1?back:sag(r);
      return [x+r*Math.sin(a),y+r*Math.cos(a),z+depth];
    },{wrap:true,poles:true,flip:true});
  }
}
