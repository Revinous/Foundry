import {fairBoundary} from "./scan-boundary.mjs";

// The scalp is a registered skin region, not a second shell laid on top
// of the scan. Preserve a closed scattering volume and the original UVs.
// Input coverage describes baked hair, distinct from new follicle density.
export function separateScalp(head,coverage,{albedo,size=512,passes=22,limitMm=3.2}={}){
  const {indices:t,uv,positions:p}=head;
  if(!Array.isArray(albedo)||albedo.length!==3||!albedo.every(v=>Number.isFinite(v)&&v>=0&&v<=1)||
    !Number.isInteger(size)||size<16||size>1024||uv?.length!==p.length/3*2||
    !uv.every(x=>Number.isFinite(x)&&x>=0&&x<=1)||!coverage?.some(x=>x>0))
    throw Error("Expected a registered scalp and linear skin albedo");
  const bare=fairBoundary(head,coverage,{passes,limitMm});
  const values=new Uint8Array(size**2);
  const X=i=>uv[2*i]*size-.5,Y=i=>uv[2*i+1]*size-.5;
  for(let i=0;i<t.length;i+=3){
    const a=t[i],b=t[i+1],c=t[i+2];
    if(!coverage[a]&&!coverage[b]&&!coverage[c])continue;
    const ax=X(a),ay=Y(a),bx=X(b)-ax,by=Y(b)-ay,cx=X(c)-ax,cy=Y(c)-ay;
    const det=bx*cy-by*cx;
    if(Math.abs(det)<1e-10)continue;
    const right=Math.min(size-1,Math.floor(ax+Math.max(0,bx,cx)));
    const bottom=Math.min(size-1,Math.floor(ay+Math.max(0,by,cy)));
    for(let y=Math.max(0,Math.ceil(ay+Math.min(0,by,cy)));y<=bottom;y++)
      for(let x=Math.max(0,Math.ceil(ax+Math.min(0,bx,cx)));x<=right;x++){
        const u=((x-ax)*cy-(y-ay)*cx)/det,v=((y-ay)*bx-(x-ax)*by)/det;
        if(Math.min(u,v,1-u-v)<-1e-7)continue;
        const w=coverage[a]*(1-u-v)+coverage[b]*u+coverage[c]*v;
        values[y*size+x]=Math.max(values[y*size+x],Math.round(255*w));
      }
  }
  if(!values.some(Boolean))throw Error("Unresolved scalp chart");
  return {head:bare,scalp:{width:size,height:size,values:Array.from(values),albedo:[...albedo]}};
}
