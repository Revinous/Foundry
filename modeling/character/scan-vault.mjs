import {Vector3} from "three";
import {smooth} from "./surface.mjs";

// Fit an estimated cranial envelope in head-local mm. Limit the correction
// in both directions and fade through the hairline. The fitted surface
// replaces the input inside the mask, without creating an open skin edge.
export function fitVault(head,mask,{center,radii,limitMm=8}){
  const {positions:p,normals:n}=head;
  const valid=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
  if(!valid(center)||!valid(radii)||!radii.every(r=>r>0)||
    !(Number.isFinite(limitMm)&&limitMm>0&&limitMm<=20)||n?.length!==p.length||
    mask.length!==p.length/3||!mask.every(v=>Number.isFinite(v)&&v>=0&&v<=1))
    throw Error("Invalid registered cranial fit");
  const positions=p.slice(),normals=n.slice();
  const origin=new Vector3(...center),scale=new Vector3(...radii);
  const weights=new Map();
  for(let i=0;i<mask.length;i++){
    const k=p.slice(3*i,3*i+3).join(",");
    weights.set(k,Math.min(weights.get(k)??1,mask[i]));
  }
  for(let i=0;i<p.length;i+=3){
    const w=smooth(weights.get(p.slice(i,i+3).join(",")));
    if(!w)continue;
    const r=new Vector3().fromArray(p,i).multiplyScalar(1000).sub(origin);
    const q=r.clone().divide(scale);
    if(q.length()<.1)throw Error("Cranial centre inside fitted patch");
    const target=q.normalize().multiply(scale);
    const normal=target.clone().divide(scale).divide(scale).normalize();
    const delta=target.sub(r).clampLength(0,limitMm);
    r.addScaledVector(delta,w).add(origin).multiplyScalar(.001).toArray(positions,i);
    new Vector3().fromArray(n,i).lerp(normal,w).normalize().toArray(normals,i);
  }
  return {...head,positions,normals};
}
