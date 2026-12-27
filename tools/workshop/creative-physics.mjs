import {Matrix4,Vector3,Box3} from "three";
import {compileSampler} from "../../dist/index.js";

export const physicsGuide={
  contact:{op:"contact",id:"sampled mesh ID",target:"collider node ID",clip:"clip ID",startMs:100,endMs:800,maxMove:.002,gap:0},
  fit:"Fit one unshared sampled mesh to a rigid cylindrical or box proxy at existing non-looping deformation keys. Metres. Use only measured pairs. maxMove caps displacement at each key. Neighboring times interpolate. Check other attached pieces separately.",
  ripples:{op:"ripples",id:"sampled water ID",center:[0,0],radius:3,wavelength:.5,amplitude:.003,depth:.5,startMs:0},
  flow:"Local XZ disturbance. Outgoing damped wave packet using finite-depth dispersion on moving vertices inside radius, preserving static shore. All distances in metres."
};
const check=(v,message)=>{if(!v)throw Error(message)};
const round=x=>Number(x.toPrecision(5));
const vec=(p,i)=>new Vector3().fromArray(p,i);
const mat=n=>new Matrix4().fromArray(n.worldMatrix);
const valid=(box)=>box.getSize(new Vector3()).toArray().every(x=>x>0);

// Recognize convex proxies by coordinates rather than node or material names.
function proxy(mesh){
  const p=mesh.positions;
  if(p.length<24||p.length>12000)return;
  const box=new Box3().setFromArray(p);
  if(!valid(box))return;
  const c=box.getCenter(new Vector3()),h=box.getSize(new Vector3()).multiplyScalar(.5);
  const corners=new Set(),angles=new Set();
  let cylinder=Math.abs(h.x-h.z)<h.x*.01;
  for(let i=0;i<p.length;i+=3){
    const {x,y,z}=vec(p,i).sub(c).divide(h);
    if(Math.abs(y)<.99999)return;
    if(Math.abs(x)>.99999&&Math.abs(z)>.99999)corners.add([x>0,y>0,z>0].join());
    const r=Math.hypot(x,z);
    if(r>1e-5){
      if(Math.abs(r-1)>.01)cylinder=false;
      angles.add(Math.round(Math.atan2(x,z)*1000));
    }
  }
  if(corners.size===8)return {box,c,h,kind:"box"};
  if(cylinder&&angles.size>=12)return {box,c,h,kind:"cylinder"};
}

function distance(point,target){
  const {x,y,z}=point.clone().sub(target.c),h=target.h;
  const dx=target.kind==="box"?Math.abs(x)-h.x:Math.hypot(x,z)-h.x;
  const dy=Math.abs(y)-h.y,dz=target.kind==="box"?Math.abs(z)-h.z:-Infinity;
  return Math.hypot(Math.max(0,dx),Math.max(0,dy),Math.max(0,dz))+Math.min(0,Math.max(dx,dy,dz));
}
function closest(positions,toTarget,target){
  let gap=Infinity,point;
  for(let i=0;i<positions.length;i+=3){
    const p=vec(positions,i).applyMatrix4(toTarget),d=distance(p,target);
    if(d<gap){gap=d;point=p;}
  }
  return {gap,point};
}
function pairs(scene,clip){
  if(clip.loop||!clip.meshSamples?.length||!clip.tracks.some(t=>t.channel==="translation"))return;
  const sampled=new Set(clip.meshSamples.map(m=>m.meshId));
  const meshes=new Map(scene.meshes.map(m=>[m.id,m]));
  const instances=new Map();
  for(const n of scene.nodes)instances.set(n.meshId,(instances.get(n.meshId)??0)+1);
  const movers=new Set(clip.tracks.filter(t=>t.channel==="translation").map(t=>t.nodeId));
  const actors=[],targets=[];
  for(const n of scene.nodes){
    if(!n.meshId)continue;
    const m=meshes.get(n.meshId);
    if(sampled.has(n.meshId)){
      if(m.positions.length<=24000&&instances.get(n.meshId)===1&&movers.has(n.parentId))actors.push(n);
    }else if(movers.has(n.id)||movers.has(n.parentId)){
      const shape=proxy(m);
      if(shape)targets.push({...shape,node:n});
    }
  }
  if(!actors.length||!targets.length)return;
  // Sample only the participating meshes. Keep the transform hierarchy intact.
  const ids=new Set(actors.map(n=>n.meshId));
  const sample=compileSampler({...scene,meshes:scene.meshes.filter(m=>ids.has(m.id)),
    nodes:scene.nodes.map(n=>ids.has(n.meshId)?n:{id:n.id,parentId:n.parentId,transform:n.transform}),
    clips:[{...clip,meshSamples:clip.meshSamples.filter(s=>ids.has(s.meshId))}]},clip.id);
  return {sample,actors,targets};
}

function relation(nodes,a,target){
  const b=nodes.get(target.node.id),n=nodes.get(a.id);
  if(n.hidden||b.hidden)return;
  const m=mat(b),scale=new Vector3().setFromMatrixScale(m);
  if(Math.abs(scale.x-scale.y)>1e-7||Math.abs(scale.x-scale.z)>1e-7||scale.x<=0)return;
  return {matrix:m.invert().multiply(mat(n)),scale:scale.x};
}

export function inspectPhysics(scene,world){
  const contacts=[];
  for(const clip of scene.clips){
    const data=pairs(scene,clip);
    if(!data)continue;
    const rows=new Map();
    for(let i=0;i<=16;i++){
      const t=clip.durationMs*i/16,pose=data.sample(t);
      const nodes=new Map(pose.nodes.map(n=>[n.id,n]));
      const pos=new Map(pose.meshSamples.map(m=>[m.meshId,m.positions]));
      for(const a of data.actors){
        const p=pos.get(a.meshId),box=new Box3().setFromArray(p);
        for(const target of data.targets){
          if(a.parentId===target.node.parentId)continue;
          const r=relation(nodes,a,target);
          if(!r||!box.clone().applyMatrix4(r.matrix).expandByScalar(.01/r.scale).intersectsBox(target.box))continue;
          const hit=closest(p,r.matrix,target);
          const gap=hit.gap*r.scale;
          if(gap>.01)continue;
          const key=JSON.stringify([a.id,target.node.id]);
          if(!rows.has(key))rows.set(key,{id:a.meshId,target:target.node.id,proxy:target.kind,
            clip:clip.id,minGap:gap,intervals:[],slip:0});
          const row=rows.get(key);
          row.minGap=Math.min(row.minGap,gap);
          if(gap>.001)continue;
          if(row.i!==i-1){
            row.intervals.push([t,t]);
            row.anchor=hit.point;
          }
          row.i=i;
          row.intervals.at(-1)[1]=t;
          row.slip=Math.max(row.slip,row.anchor.distanceTo(hit.point)*r.scale);
        }
      }
    }
    for(const {anchor,i,...row} of rows.values())contacts.push({...row,minGap:round(row.minGap),slip:round(row.slip)});
  }
  return {scope:"Sampled vertex to rigid proxy estimates in metres. 17 times per non-looping translated assembly. Negative minGap indicates proxy penetration. intervals are consecutive samples within 1 mm or penetrating, in ms. slip is relative closest witness drift, including rolling. No force or continuous collision proof.",
    contacts};
}
function fit(scene,cmd){
  const clip=scene.clips.find(c=>c.id===cmd.clip);
  const data=clip&&pairs(scene,clip);
  const a=data?.actors.find(n=>n.meshId===cmd.id),b=data?.targets.find(t=>t.node.id===cmd.target);
  check(a&&b&&a.parentId!==b.node.parentId,"Unknown contact pair");
  const {startMs,endMs,maxMove,gap}=cmd;
  check([startMs,endMs,maxMove,gap].every(Number.isFinite)&&0<=startMs&&startMs<=endMs&&
    endMs<=clip.durationMs&&maxMove>0&&gap>=0,"Invalid contact range");
  const track=clip.meshSamples.find(s=>s.meshId===cmd.id);
  let changed=false;
  const result=track.timesMs.map((t,i)=>{
    const p=track.positions[i];
    if(t<startMs||t>endMs)return p;
    const nodes=new Map(data.sample(t).nodes.map(n=>[n.id,n]));
    const r=relation(nodes,a,b);
    check(r,"Hidden or nonuniform contact target");
    const hit=closest(p,r.matrix,b);
    const amount=gap-hit.gap*r.scale;
    if(Math.abs(amount)<1e-10)return p;
    check(Math.abs(amount)<=maxMove,"Contact displacement exceeds maxMove");
    const normal=new Vector3(...[0,1,2].map(j=>{
      const h=new Vector3().setComponent(j,1e-7);
      return distance(hit.point.clone().add(h),b)-distance(hit.point.clone().sub(h),b);
    })).normalize();
    const inv=r.matrix.clone().invert();
    const delta=hit.point.clone().addScaledVector(normal,amount/r.scale).applyMatrix4(inv)
      .sub(hit.point.clone().applyMatrix4(inv)).toArray();
    const next=p.map((v,j)=>v+delta[j%3]);
    check(Math.abs(closest(next,r.matrix,b).gap*r.scale-gap)<Math.abs(amount),"Unresolved contact");
    changed=true;
    return next;
  });
  check(changed,"No contact keys changed");
  track.positions=result;
}

function ripples(scene,world,cmd){
  const {id,center,radius,wavelength,amplitude,depth,startMs}=cmd;
  check(Array.isArray(center)&&center.length===2&&[...center,radius,wavelength,amplitude,depth,startMs].every(Number.isFinite)
    &&radius>0&&wavelength>0&&depth>0&&amplitude>0&&amplitude<=.1*wavelength&&startMs>=0,"Invalid wave packet");
  const nodes=scene.nodes.filter(n=>n.meshId===id);
  check(nodes.length&&nodes.every(n=>world.water?.includes(n.materialId)),"Water only");
  const p=scene.meshes.find(m=>m.id===id).positions;
  const k=2*Math.PI/wavelength,omega=Math.sqrt(9.81*k*Math.tanh(k*depth));
  const group=.5*omega/k*(1+2*k*depth/Math.sinh(2*k*depth));
  let changed=false;
  for(const c of scene.clips)for(const s of c.meshSamples??[]){
    if(s.meshId!==id)continue;
    const heights=s.positions.map(q=>q.slice());
    for(let i=1;i<p.length;i+=3){
      const r=Math.hypot(p[i-1]-center[0],p[i+1]-center[1]);
      if(r>=radius||s.positions.every(q=>q[i]===p[i]))continue;
      const envelope=amplitude*(1-r*r/(radius*radius))**2/Math.sqrt(1+k*r);
      for(const [j,q] of heights.entries()){
        const t=(s.timesMs[j]-startMs)/1000;
        if(t<=0)continue;
        const taper=c.loop?Math.sin(Math.PI*s.timesMs[j]/c.durationMs)**2:1;
        q[i]+=taper*envelope*(1-Math.exp(-omega*t))*Math.exp(-(((r-group*t)/wavelength)**2))*Math.sin(k*r-omega*t);
        check(Number.isFinite(q[i]),"Nonfinite height");
        if(q[i]!==s.positions[j][i])changed=true;
      }
    }
    s.positions=heights;
  }
  check(changed,"No moving water inside disturbance");
}

export function applyPhysics(scene,world,cmd){
  const spec=cmd.op==="contact"?physicsGuide.contact:cmd.op==="ripples"?physicsGuide.ripples:null;
  check(spec&&Object.keys(cmd).every(k=>Object.hasOwn(spec,k))&&typeof cmd.id==="string","Invalid physics command");
  if(cmd.op==="contact")fit(scene,cmd);
  else ripples(scene,world,cmd);
}
