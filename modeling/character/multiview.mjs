import {PNG} from "pngjs";
import {Vector3} from "three";
import {captureDigest} from "./scan.mjs";
import {projectReference,solveViews} from "./scan-stereo.mjs";

const check=(x,m)=>{if(!x)throw Error("Multiview "+m)};
const bytes=x=>Buffer.from(JSON.stringify(x));
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const point=(p,v)=>new Vector3().fromArray(p,3*v);
export const meshDigest=({positions,normals,indices})=>captureDigest(bytes({positions,normals,indices}));

// The caller owns the image provenance register, calibration and pinned track
// manifest. A digest can establish identity, never photographic provenance.
// Input tuples are pre-matched vertex observations on undistorted PNGs.
function verifiedFrames(data,approved,images){
 const seen=new Set(),origins=new Set();
 let pixels=0;
 for(const c of data.cameras){
  const f=images.get(c.frame),origin=approved.get(c.frame);
  check(hash(c.frame)&&origin?.subject===data.subject&&origin?.kind===data.kind&&
    hash(origin.origin)&&!origins.has(origin.origin),"independent origin");
  origins.add(origin.origin);
  check(f instanceof Uint8Array&&f.byteLength<=67108864&&captureDigest(f)===c.frame,"frame binding");
  const file=Buffer.from(f);
  check(file.length>=33&&file.readUInt32BE(16)===c.width&&file.readUInt32BE(20)===c.height&&
    c.width>1&&c.height>1&&c.width<=8192&&c.height<=8192&&
    (pixels+=c.width*c.height)<=67108864,"frame dimensions");
  const png=PNG.sync.read(file,{checkCRC:true});
  const content=captureDigest(png.data);
  check(!seen.has(content),"duplicate pixels");
  seen.add(content);
 }
}

// Use the existing registered stereo solver for visibility, ray intersections
// and triangulation tolerances. Projected mode performs geometry only and
// cannot create fictitious reflectance, hair or polarization measurements.
function solve(data,mesh){
 const buf=bytes({...data,kind:"projected"});
 return solveViews(buf,captureDigest(buf),data.source,mesh).samples;
}

// Screened Laplacian over actual mesh adjacency. Do not bleed across gaps
// between spatially close but disconnected tissues. Untracked areas decay
// toward the master. Explicit pins keep rig attachments undisturbed.
function apply(mesh,samples,pins,steps){
 const {positions:p,normals:n,indices:f}=mesh;
 const graph=Array.from({length:p.length/3},()=>new Set());
 for(let j=0;j<f.length;j+=3)for(let k=0;k<3;k++){
  const a=f[j+k],b=f[j+(k+1)%3];
  graph[a].add(b);graph[b].add(a);
 }
 const locked=new Set(pins);
 let d=new Float64Array(graph.length);
 for(const sample of samples){
  check(!locked.has(sample.vertex),"pinned landmark");
  locked.add(sample.vertex);
  d[sample.vertex]=sample.offsetMm*.001;
 }
 for(let j=0;j<steps;j++){
  const next=d.slice();
  for(let k=0;k<d.length;k++){
   if(locked.has(k)||!graph[k].size)continue;
   let sum=0;
   for(const i of graph[k])sum+=d[i];
   next[k]=.78*sum/graph[k].size;
  }
  d=next;
 }
 const q=p.slice(),normals=n.slice();
 for(let k=0;k<d.length;k++)if(d[k])
  point(p,k).addScaledVector(point(n,k).normalize(),d[k]).toArray(q,3*k);
 const before=new Map(),after=new Map();
 for(let j=0;j<f.length;j+=3){
  const [a,b,c]=f.slice(j,j+3);
  if(!d[a]&&!d[b]&&!d[c])continue;
  const area=v=>point(v,b).sub(point(v,a)).cross(point(v,c).sub(point(v,a)));
  const x=area(p),y=area(q);
  check(y.dot(x)>.1*x.lengthSq(),"triangle inversion");
  for(const k of [a,b,c])if(d[k]){
   if(!before.has(k)){before.set(k,new Vector3());after.set(k,new Vector3())}
   before.get(k).add(x);after.get(k).add(y);
  }
 }
 for(const [k,v] of after){
  const normal=point(n,k).add(v.normalize()).sub(before.get(k).normalize()).normalize();
  check(normal.lengthSq()>.99,"normal");normal.toArray(normals,3*k);
 }
 return {...mesh,positions:q,normals};
}

export function fitRegisteredViews(mesh,manifest,{pin,subject,images,approved,fixture=false}){
 check(manifest instanceof Uint8Array&&manifest.length<=32*1024**2&&captureDigest(manifest)===pin,"manifest binding");
 const data=JSON.parse(new TextDecoder().decode(manifest));
 const {positions:p,normals:n,indices:f}=mesh;
 check(hash(subject)&&data.subject===subject&&data.source===meshDigest(mesh)&&data.units==="m"&&
  data.kind===(fixture?"fixture":"independent"),"lineage");
 check(Array.isArray(p)&&p.length>0&&p.length%3===0&&p.length===n.length&&p.length<=3000000&&
  p.every(Number.isFinite)&&n.every(Number.isFinite)&&f.length>0&&f.length%3===0&&
  f.every(k=>Number.isSafeInteger(k)&&k>=0&&3*k<p.length),"mesh");
 const {cameras,holdout,tracks,pins=[],steps=3}=data;
 check(Array.isArray(cameras)&&cameras.length>=3&&cameras.length<=64&&Number.isInteger(holdout)&&
  cameras[holdout]&&Number.isSafeInteger(steps)&&steps>=0&&steps<=12&&
  Array.isArray(pins)&&pins.every(k=>Number.isInteger(k)&&k>=0&&3*k<p.length),"configuration");
 check(Array.isArray(tracks)&&tracks.length>0&&tracks.length<=50000,"tracks");
 verifiedFrames(data,approved,images);
 const ordered=tracks.map(({vertex,observations})=>{
  check(Array.isArray(observations)&&observations.filter(o=>o.view===holdout).length===1,"global holdout");
  return {vertex,observations:[...observations.filter(o=>o.view!==holdout),observations.find(o=>o.view===holdout)]};
 });
 const normalized={...data,tracks:ordered};
 const samples=solve(normalized,mesh);
 const out=apply(mesh,samples,pins,steps);
 // Verify that the displaced mesh still passes visibility and reprojection.
 solve(normalized,out);
 let before=0,after=0,maxHeld=0,trainMax=0;
 for(const {vertex,observations} of ordered){
  const err=(o,points)=>{
   const projected=projectReference(cameras[o.view],points.slice(3*vertex,3*vertex+3));
   return Math.hypot(...projected.map((x,i)=>x-o.pixel[i]));
  };
  const held=observations.at(-1);
  const old=err(held,p),delivered=err(held,out.positions);
  maxHeld=Math.max(maxHeld,delivered);before+=old**2;after+=delivered**2;
  for(const o of observations.slice(0,-1))trainMax=Math.max(trainMax,err(o,out.positions));
 }
 check(maxHeld<=.75&&trainMax<=.75&&after<before,"no verified held-out improvement");
 return {mesh:out,receipt:{source:data.source,subject,pin,kind:data.kind,holdout,
  heldFrame:cameras[holdout].frame,tracks:tracks.length,trainMaxPx:trainMax,maxHeldPx:maxHeld,
  beforeRmsPx:Math.sqrt(before/tracks.length),afterRmsPx:Math.sqrt(after/tracks.length),
  result:meshDigest(out)}};
}
