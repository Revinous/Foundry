import {createHash} from "node:crypto";
import {areasSafe,withNormals} from "./dense-fit.mjs";
import {inspectContact} from "./clay-contact.mjs";

const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
const size=201,mid=100,rate=80; // samples per interocular distance
function register(c){
  const {scene,landmarks}=c;
  const [a,b]=[landmarks.leftGlobe,landmarks.rightGlobe].sort((p,q)=>p[0]-q[0]);
  const span=b[0]-a[0],center=a.map((v,k)=>(v+b[k])/2);
  const faces=scene.meshes.filter(m=>m.id==="face");
  if(scene.units!=="m"||scene.up!=="Y"||scene.clips.length||faces.length!==1||
     ![a,b].every(p=>p.length===3&&p.every(Number.isFinite))||!Number.isFinite(c.recipe.eyeSpacing)||span<.04||span>.09||
     Math.hypot(b[1]-a[1],b[2]-a[2])>.02*span||Math.abs(c.recipe.eyeSpacing-span)>1e-6)
    throw Error("Expected registered, upright clay heads");
  const {indices:t,positions:p}=faces[0];
  if(!p.length||!t.length||p.length%3||t.length%3||!p.every(Number.isFinite)||
     !t.every(v=>Number.isInteger(v)&&v>=0&&v*3<p.length))throw Error("Invalid face");
  const xyz=p.map((v,i)=>(v-center[i%3])/span);
  // Rasterize the anterior surface only. Holes remain unobserved.
  const z=new Float64Array(size*size).fill(-Infinity);
  for(let k=0;k<t.length;k+=3){
    const i=t[k]*3,j=t[k+1]*3,l=t[k+2]*3;
    const x=mid+xyz[i]*rate,y=mid+xyz[i+1]*rate;
    const u=(xyz[j]-xyz[i])*rate,v=(xyz[j+1]-xyz[i+1])*rate;
    const r=(xyz[l]-xyz[i])*rate,s=(xyz[l+1]-xyz[i+1])*rate;
    const d=u*s-v*r;
    if(Math.abs(d)<1e-9)continue;
    const x0=Math.max(0,Math.ceil(x+Math.min(0,u,r))),x1=Math.min(size-1,x+Math.max(0,u,r));
    const y0=Math.max(0,Math.ceil(y+Math.min(0,v,s))),y1=Math.min(size-1,y+Math.max(0,v,s));
    for(let h=y0;h<=y1;h++)for(let w=x0;w<=x1;w++){
      const m=((w-x)*s-(h-y)*r)/d,n=((h-y)*u-(w-x)*v)/d;
      if(m<0||n<0||m+n>1)continue;
      const id=h*size+w;
      z[id]=Math.max(z[id],xyz[i+2]*(1-m-n)+xyz[j+2]*m+xyz[l+2]*n);
    }
  }
  return {face:faces[0],xyz,span,z};
}

// Blend broad relief over shared observations, never raw vertex IDs or
// triangulation. Keep lids, central mouth and posterior surfaces fixed.
function difference(a,b,x,y){
  let sum=0,mass=0;
  const i=mid+x*rate,j=mid+y*rate;
  for(let v=Math.ceil(j-10);v<=j+10;v++)for(let u=Math.ceil(i-10);u<=i+10;u++){
    const index=v*size+u,delta=b[index]-a[index];
    if(!Number.isFinite(delta))continue;
    const w=Math.max(0,1-((u-i)**2+(v-j)**2)/100)**3;
    sum+=w*delta;mass+=w;
  }
  if(mass<30)throw Error("Insufficient shared surface");
  return .10*Math.tanh(sum/mass/.10);
}
const masks={
  orbit:()=>[.49,.075,.45,.36],
  cheek:()=>[.57,-.395,.37,.345],
  bridge:()=>[0,-.095,.235,.38]
};
export function composeAnatomy(base,donors,layers){
  if(base.composition||!Array.isArray(layers)||!layers.length)throw Error("Expected uncomposed base and layers");
  const source=register(base),before=inspectContact(base);
  const {face,xyz,span}=source;
  const seen=new Set(),cache=new Map(),bindings={},delta=new Float64Array(xyz.length/3);
  for(const layer of layers){
    const {region,donor,strength}=layer;
    if(!Object.hasOwn(masks,region)||seen.has(region)||!Number.isFinite(strength)||strength<=0||strength>1||
       typeof donor!=="string"||!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(donor)||!Object.hasOwn(donors,donor))
      throw Error("Invalid anatomy layer");
    seen.add(region);
    if(!cache.has(donor)){
      cache.set(donor,register(donors[donor]));
      bindings[donor]=hash(donors[donor]);
    }
    const target=cache.get(donor),[cx,cy,rx,ry]=masks[region]();
    let hits=0;
    for(let i=0;i<xyz.length;i+=3){
      const x=Math.abs(xyz[i]),y=xyz[i+1],z=xyz[i+2];
      const radius=Math.hypot((x-cx)/rx,(y-cy)/ry);
      const w=smooth((1-radius)/.64)*smooth((z+.12)/.20)*
        smooth((Math.hypot((x-.5)/.32,y/.15)-1)/.45);
      if(!w)continue;
      const gap=source.z[Math.round(mid+y*rate)*size+Math.round(mid+xyz[i]*rate)]-z;
      if(!Number.isFinite(gap)||gap>.09)continue;
      const dz=difference(source.z,target.z,xyz[i],y);
      delta[i/3]+=span*w*strength*dz*smooth((.09-gap)/.07);
      hits++;
    }
    if(!hits)throw Error("No observed region");
  }
  // Relax only the depth offsets, never smooth the underlying anatomy.
  // Fixed boundary samples include the eyelid margins and the mouth.
  const links=Array.from(delta,()=>new Set());
  face.indices.forEach((v,i,t)=>{
    const j=t[i%3===2?i-2:i+1];
    links[v].add(j);links[j].add(v);
  });
  let relief=delta;
  for(let step=0;step<8;step++){
    const next=relief.slice();
    for(let i=0;i<delta.length;i++){
      if(!delta[i]||!links[i].size)continue;
      let sum=0;
      for(const j of links[i])sum+=relief[j];
      next[i]=.5*(relief[i]+sum/links[i].size);
    }
    relief=next;
  }
  // Limit additional depth slope across every edge, including the seam.
  let limit=1;
  for(let i=0;i<relief.length;i++)for(const j of links[i]){
    const jump=Math.abs(relief[i]-relief[j]);
    if(jump>0){
      const len=span*Math.hypot(...[0,1,2].map(k=>xyz[3*i+k]-xyz[3*j+k]));
      limit=Math.min(limit,.25*len/jump);
    }
  }
  if(!(limit>0))throw Error("Degenerate seam");
  for(const gain of [limit,.75*limit,.5*limit,.25*limit]){
    const p=face.positions.map((v,i)=>i%3===2?v+gain*relief[(i-2)/3]:v);
    if(!areasSafe(face.positions,p,face.indices))continue;
    const out=structuredClone(base);
    out.scene.meshes[0]=withNormals(out.scene.meshes[0],p);
    if(hash(inspectContact(out))!==hash(before))continue;
    delete out.denseFit; // The old frontal residual describes the input only.
    out.composition={version:1,base:hash(base),donors:bindings,layers:structuredClone(layers),gain,positions:hash(p)};
    return out;
  }
  throw Error("Unsafe composition or changed contact");
}
export function reopenAnatomy(base,donors,receipt){
  const result=composeAnatomy(base,donors,receipt.layers);
  if(hash(result.composition)!==hash(receipt))throw Error("Stale anatomy composition");
  return result;
}
