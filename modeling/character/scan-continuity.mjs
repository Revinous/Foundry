import {PNG} from "pngjs";
import {captureDigest} from "./scan.mjs";

// Audit the very same physical point from both sides of a texture seam.
// Report encoded RGB differences, not a lighting estimate or a realism vote.
// Caller supplies only a validated registered head and its skin material.
export function chartContinuity(head,material,regions){
  const bytes=Buffer.from(material.baseColorPng);
  const {data,width,height}=PNG.sync.read(bytes);
  const {positions,indices,uv}=head;
  const texel=(x,y,k)=>data[4*(Math.min(height-1,Math.max(0,y))*width+
    Math.min(width-1,Math.max(0,x)))+k];
  function color([u,v]){
    const x=u*width-.5,y=v*height-.5,i=Math.floor(x),j=Math.floor(y);
    const a=x-i,b=y-j;
    const row=(l,k)=>texel(i,l,k)*(1-a)+texel(i+1,l,k)*a;
    return [0,1,2].map(k=>row(j,k)*(1-b)+row(j+1,k)*b);
  }
  const samples=regions.map(()=>[]),points=[],ids=new Map(),order=[],edges=new Map();
  for(let i=0;i<positions.length;i+=3){
    const p=positions.slice(i,i+3).map(v=>v*1000),key=p.join(",");
    if(!ids.has(key))ids.set(key,ids.size);
    order.push(ids.get(key));
    points.push(p);
  }
  function edge(a,b){
    if(order[a]>order[b])[a,b]=[b,a];
    const key=order[a]*points.length+order[b];
    const pair=edges.get(key);
    if(!pair){edges.set(key,[a,b]);return;}
    edges.delete(key);
    const [c,d]=pair;
    if(a===c&&b===d)return;
    const at=(i,j,t)=>[0,1].map(k=>uv[2*i+k]*(1-t)+uv[2*j+k]*t);
    for(const t of [.125,.375,.625,.875]){
      const p=points[a].map((v,k)=>v*(1-t)+points[b][k]*t);
      regions.forEach(({center,radii},k)=>{
        if(Math.hypot(...p.map((v,i)=>(v-center[i])/radii[i]))>=1)return;
        const u=at(a,b,t),v=at(c,d,t);
        if(u[0]===v[0]&&u[1]===v[1])return;
        const one=color(u),two=color(v);
        samples[k].push({positionMm:p,uv:[u,v],rgbDistance:Math.hypot(...one.map((val,i)=>val-two[i]))});
      });
    }
  }
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    edge(a,b);edge(b,c);edge(c,a);
  }
  return {atlas:captureDigest(bytes),regions:samples.map(list=>{
    list.sort((a,b)=>a.rgbDistance-b.rgbDistance);
    return {count:list.length,median:list[Math.floor(list.length/2)]?.rgbDistance??null,
      peak:list.at(-1)??null};
  })};
}
