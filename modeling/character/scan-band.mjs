import {sculptCapture} from "./scan-relief.mjs";
import {registeredField} from "./scan-fields.mjs";

// Transfer the part of a registered height chart resolved by a dense
// surface to the actual mesh. Leave unrepresented detail on the shader.
// The caller supplies the chart's neutral code and full range in mm.
export function displaceScan(mesh,chart,{rangeMm,neutral,fraction=1}={}){
  const {width:w,height:h,values}=chart;
  if(![w,h].every(k=>Number.isInteger(k)&&k>1&&k<=1024)||
    !Array.isArray(values)||values.length!==w*h||
    !values.every(k=>Number.isInteger(k)&&k>=0&&k<=255)||
    !Number.isFinite(fraction)||fraction<0||fraction>1||!Number.isFinite(rangeMm)||rangeMm<=0||rangeMm>3||
    !Number.isFinite(neutral)||neutral<0||neutral>255||
    mesh.uv?.length*3!==mesh.positions.length*2||
    !mesh.uv.every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error("Invalid registered displacement");
  const p=mesh.positions,sites=new Map();
  const key=(x,y,z)=>x+","+y+","+z;
  for(let i=0;i<p.length;i+=3){
    const k=key(p[i]*1000,p[i+1]*1000,p[i+2]*1000);
    const u=mesh.uv[2*i/3]*w-.5,v=mesh.uv[2*i/3+1]*h-.5;
    const entry=sites.get(k)??{sum:0,weight:0};
    // Compact symmetric tent, truncated at the image boundary.
    for(let y=Math.max(0,Math.ceil(v-2));y<=Math.min(h-1,v+2);y++)
      for(let x=Math.max(0,Math.ceil(u-2));x<=Math.min(w-1,u+2);x++){
        const weight=(2-Math.abs(y-v))*(2-Math.abs(x-u));
        entry.sum+=(values[y*w+x]-neutral)*weight;
        entry.weight+=weight;
      }
    sites.set(k,entry);
  }
  const moved=sculptCapture(mesh,(x,y,z)=>{
    const site=sites.get(key(x,y,z));
    return fraction*rangeMm/255*site.sum/site.weight;
  },{refine:false,guardSlivers:true});
  // Interpolate the applied signed displacement. Sliver attenuation
  // and averages across split seams must not lose or duplicate detail.
  const offsets=Array(p.length).fill(0);
  for(let i=0;i<p.length;i+=3){
    const dx=moved.positions[i]-p[i],dy=moved.positions[i+1]-p[i+1],dz=moved.positions[i+2]-p[i+2];
    const site=sites.get(key(p[i]*1000,p[i+1]*1000,p[i+2]*1000));
    offsets[i]=Math.sign(site.sum)*Math.hypot(dx,dy,dz);
  }
  const residual=registeredField({...mesh,positions:offsets},chart,
    (mm,y,z,value)=>value-mm*255/rangeMm);
  return {mesh:moved,residual};
}
