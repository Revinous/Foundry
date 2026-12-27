// Optional measurement and capture metadata belongs to the trusted catalog.
// Operate on decoded, validated, static GLBs. Never repair source data on import.
import {samplePose} from "../../dist/index.js";
import {inspectTopology,modifyGeometry} from "../../dist/geometry.js";
import {check,digest,key,text} from "./evidence.mjs";

const point=(a,i)=>a.slice(3*i,3*i+3);
const vector=(a,b)=>a.map((x,i)=>b[i]-x);
const distance=(a,b)=>Math.hypot(...vector(a,b));
const finitePositive=x=>Number.isFinite(x)&&x>0;
const worldPoint=(m,p)=>[0,1,2].map(i=>m[i]*p[0]+m[i+4]*p[1]+m[i+8]*p[2]+m[i+12]);

function audit(mesh){
  const {positions:p,normals,indices,uv}=mesh;
  const topology=inspectTopology(mesh);
  let duplicateFaces=0,reversedNormals=0,collapsedUV=0;
  const faces=new Set();
  const links=new Map(),groups=new Map();
  const find=i=>{
    while(groups.get(i)!==i){groups.set(i,groups.get(groups.get(i)));i=groups.get(i);}
    return i;
  };
  for(let i=0;i<indices.length;i+=3){
    const tri=indices.slice(i,i+3);
    const [a,b,c]=tri.map(v=>point(p,v));
    const id=[a.join(),b.join(),c.join()].sort().join("|");
    if(faces.has(id))duplicateFaces++;
    faces.add(id);
    if(normals){
      const [x,y,z]=vector(a,b),[u,v,w]=vector(a,c);
      const n=[y*w-z*v,z*u-x*w,x*v-y*u];
      if(tri.every(j=>n.reduce((s,d,k)=>s+d*normals[j*3+k],0)<=0))reversedNormals++;
    }
    if(uv){
      groups.set(i,i);
      const [j,k,l]=tri.map(x=>x*2);
      if((uv[k]-uv[j])*(uv[l+1]-uv[j+1])===(uv[l]-uv[j])*(uv[k+1]-uv[j+1]))collapsedUV++;
      for(let x=0;x<3;x++){
        const a=tri[x],b=tri[(x+1)%3],edge=a<b?a+":"+b:b+":"+a;
        if(links.has(edge))groups.set(find(i),find(links.get(edge)));
        else links.set(edge,i);
      }
    }
  }
  return {id:mesh.id,...topology,duplicateFaces,reversedNormals,collapsedUV,
    indexedUVIslands:uv?new Set([...groups.keys()].map(find)).size:null,normals:!!normals};
}

export function inspectSpecimen(scene){
  const meshes=scene.meshes.map(audit);
  const losses=meshes.flatMap(m=>["duplicateFaces","inconsistentEdges","nonManifoldEdges",
    "degenerateFaces","reversedNormals","collapsedUV"].filter(k=>m[k]).map(k=>({mesh:m.id,issue:k,count:m[k]})));
  return {meshes,losses};
}

export function measurementError(measured,measurement){
  const {metres,tolerance}=measurement??{};
  check(finitePositive(measured)&&finitePositive(metres)&&Number.isFinite(tolerance)&&tolerance>=0&&tolerance<metres,
    "Missing or inconsistent scale reference");
  const error=measured-metres;
  check(Math.abs(error)<=tolerance,"Inconsistent scale reference or held landmark");
  return {metres,observed:measured,signedError:error,tolerance};
}

function landmark(scene,mapping,{nodeId,vertex},pose){
  const index=scene.nodes.findIndex(n=>n.id===(mapping?mapping[nodeId]:nodeId));
  const mesh=scene.meshes.find(m=>m.id===scene.nodes[index]?.meshId);
  check(mesh&&Number.isSafeInteger(vertex)&&vertex>=0&&3*vertex<mesh.positions.length,"Invalid specimen landmark");
  return worldPoint(pose.nodes[index].worldMatrix,point(mesh.positions,vertex));
}

export function survey(scene,mapping,pair,pose=samplePose(scene,null,0)){
  const a=landmark(scene,mapping,pair.a,pose),b=landmark(scene,mapping,pair.b,pose);
  return {a,b,...measurementError(distance(a,b),pair)};
}

export function captureRecord(scene,entry,box,inspection){
  const {specimen:s,measurement:m}=entry;
  const primary=measurementError(box.metres[m?.axis],m);
  check([0,1,2].includes(m.axis),"Invalid scale axis");
  if(!s)return null;
  check(s.version===1&&["catalog","measured","fixture"].includes(s.basis)&&s.units==="m"&&s.up==="Y"&&
    text(s.coverage)&&text(s.method)&&text(s.reference)&&Number.isFinite(s.uncertainty)&&s.uncertainty>=0&&
    s.uncertainty<=m.tolerance&&Array.isArray(s.holes)&&s.holes.every(text),"Invalid capture calibration");
  check(s.basis!=="measured"||s.held&&s.held.tolerance>=s.uncertainty&&text(s.held.reference)&&
    s.held.reference!==s.reference,"Missing independent calibration");
  const held=s.held?survey(scene,null,s.held):null;
  if(s.derivative){
    const d=s.derivative;
    check(digest(d.master)&&d.master!==entry.sha256&&text(d.method)&&
      Array.isArray(d.losses)&&d.losses.every(text)&&
      (d.repairs===false||digest(d.repairMask)),"Unverified derivative");
    check(!d.losses.length||entry.rights.diagnostic===true,"Lossy derivative requires explicit diagnostic approval");
  }
  return {metadata:structuredClone(s),primary,held,inspection,
    qualification:s.derivative?.losses.length?"diagnostic":s.basis,source:entry.sha256};
}

// Evaluates just the nominated source landmarks in the delivered scene.
// This is a camera-plane diagnostic, never a full silhouette score.
export function projectedLandmark(survey,view){
  const {cameraDistance,focalPixels}=view;
  check(finitePositive(cameraDistance)&&finitePositive(focalPixels),"Invalid projection");
  const pixels=focalPixels/cameraDistance;
  return {...view,signedErrorPixels:survey.signedError*pixels,tolerancePixels:survey.tolerance*pixels};
}

// Upper bound on bidirectional object-space surface deviation. Every source
// triangle is covered by a ball about a real target vertex. This intentionally
// overestimates error and retains full geometry when the approximation is poor.
function envelope(a,b){
  const points=[];
  for(const i of new Set(b.indices))points.push(point(b.positions,i));
  const tree=(p,axis=0)=>{
    if(!p.length)return null;
    p.sort((a,b)=>a[axis]-b[axis]);
    const i=p.length>>1;
    return {p:p[i],axis,l:tree(p.slice(0,i),(axis+1)%3),r:tree(p.slice(i+1),(axis+1)%3)};
  };
  function nearest(n,query,best){
    if(!n)return best;
    const d=distance(query,n.p);
    if(d<best.d)best={d,p:n.p};
    const delta=query[n.axis]-n.p[n.axis];
    best=nearest(delta<0?n.l:n.r,query,best);
    return Math.abs(delta)<best.d?nearest(delta<0?n.r:n.l,query,best):best;
  }
  const root=tree(points);
  let worst=0;
  for(let i=0;i<a.indices.length;i+=3){
    const points=a.indices.slice(i,i+3).map(j=>point(a.positions,j));
    const center=points[0].map((x,k)=>(x+points[1][k]+points[2][k])/3);
    const match=nearest(root,center,{d:Infinity});
    for(const p of points)worst=Math.max(worst,distance(p,match.p));
  }
  return worst;
}

export function previewLevels(scene,{triangles,budget}){
  check(Array.isArray(triangles)&&triangles.length===2&&triangles.every(n=>Number.isSafeInteger(n)&&n>0)&&
    triangles[0]>triangles[1]&&scene.meshes.length===1,"Need one source mesh and descending detail targets");
  const [mesh]=scene.meshes;
  check(!mesh.uv&&!scene.materials.some(m=>m.baseColorPng),"Never discard UVs to simplify");
  const pose=samplePose(scene,null,0);
  const scales=scene.nodes.flatMap((n,i)=>{
    if(!n.meshId)return [];
    const m=pose.nodes[i].worldMatrix;
    return [Math.hypot(...[0,1,2,4,5,6,8,9,10].map(k=>m[k]))];
  });
  check(scales.length,"No visible geometry");
  const scale=scales.reduce((x,y)=>Math.max(x,y));
  return triangles.map(target=>{
    const proxy=modifyGeometry(mesh,[{kind:"simplify",triangles:target}],budget);
    const report=audit(proxy);
    check(!report.degenerateFaces&&!report.duplicateFaces&&!report.inconsistentEdges&&
      !report.nonManifoldEdges&&report.triangles<mesh.indices.length/3,"Unsafe proxy");
    const deviation=scale*Math.max(envelope(mesh,proxy),envelope(proxy,mesh));
    return {mesh:proxy,target,triangles:report.triangles,sha256:key(proxy),maxDeviation:deviation};
  });
}
