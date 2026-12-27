import {Surface} from "./surface.mjs";

// Vary the shaft without moving its embedded root, changing the
// reference mask or scaling every hair on the subject together.
export function shapeGrowth(capture,sites,profile){
  const {scene,shortStrands}=capture;
  const index=scene.meshes.findIndex(m=>m.id==="stubble");
  if(index<0||!Array.isArray(sites)||!sites.length||sites.length!==shortStrands?.length||
    typeof profile!=="function")throw Error("Invalid shaft registration");
  const proxy=new Surface();
  const strands=shortStrands.map((s,i)=>{
    const root=s[0].slice(0,3),tip=s.at(-1);
    const point=sites[i].pointMm;
    if(!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite)||
       Math.abs(Math.hypot(...root.map((x,k)=>1000*x-point[k]))-.036)>.0002)
      throw Error("Stale shaft root");
    const {length,width}=profile(sites[i]);
    if(![length,width].every(v=>Number.isFinite(v)&&v>=.4&&v<=2))
      throw Error("Invalid shaft profile");
    const path=t=>root.map((x,k)=>1000*(x+t*length*(tip[k]-x)));
    const radius=t=>1000*width*(s[0][3]*(1-t)+t*tip[3]);
    proxy.sweep(path,radius,1,4);
    return s.map((_,j)=>[...path(j/3).map(v=>v*.001),radius(j/3)*.001]);
  });
  scene.meshes[index]=proxy.mesh("stubble");
  capture.shortStrands=strands;
}
