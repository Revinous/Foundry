import {record,validateScene} from "../../dist/scene.js";
import {applyBuild} from "./creative-build.mjs";

const requireValue=(ok,message)=>{if(!ok)throw Error(message)};
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d];
const unit=v=>{const l=Math.hypot(...v);return l>0&&Number.isFinite(l)?v.map(x=>x/l):null};
const vertex=(m,i)=>m.positions.slice(i*3,i*3+3);
const compact=v=>v.map(x=>+x.toPrecision(6));
const xyz=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);

function triangle(m,face){
  const [a,b,c]=m.indices.slice(3*face,3*face+3).map(i=>vertex(m,i));
  const normal=unit(cross(sub(b,a),sub(c,a)));
  return normal?{face,a,b,c,normal}:null;
}

// Project into the triangle's plane. Outside its three oriented half-planes
// the closest point must lie on an edge, including its end points.
export function nearestSurface(mesh,near,tolerance){
  requireValue(xyz(near)&&Number.isFinite(tolerance)&&tolerance>0,"Expected local XYZ and positive tolerance");
  let best;
  const accept=(tri,point)=>{
    const distance=Math.hypot(...sub(point,near));
    if(distance<=tolerance&&(!best||distance<best.distance))
      best={face:tri.face,normal:tri.normal,point,distance};
  };
  const {indices,positions}=mesh;
  for(let face=0;face<indices.length/3;face++){
    // The axis bounds are a cheap conservative rejection for dense scans.
    const i=indices[3*face]*3,j=indices[3*face+1]*3,k=indices[3*face+2]*3;
    const d=best?.distance??tolerance;
    let outside=false;
    for(let a=0;a<3;a++){
      if(near[a]+d<Math.min(positions[i+a],positions[j+a],positions[k+a])||
         near[a]-d>Math.max(positions[i+a],positions[j+a],positions[k+a])){
        outside=true;break;
      }
    }
    if(outside)continue;
    const tri=triangle(mesh,face);
    if(!tri)continue;
    const {a,b,c,normal}=tri;
    const height=dot(sub(near,a),normal);
    const projected=near.map((v,h)=>v-height*normal[h]);
    const edges=[[a,b],[b,c],[c,a]];
    if(edges.every(([x,y])=>dot(cross(sub(y,x),sub(projected,x)),normal)>=0)){
      accept(tri,projected);
    }else for(const [x,y] of edges){
      const delta=sub(y,x);
      const t=Math.max(0,Math.min(1,dot(sub(near,x),delta)/dot(delta,delta)));
      accept(tri,x.map((v,h)=>v+t*delta[h]));
    }
  }
  requireValue(best,"No nondegenerate triangle within fit tolerance");
  return best;
}

export function inspectSurfaces(scene,pose,sampled){
  const meshes=new Map(scene.meshes.map(m=>[m.id,m]));
  const eligible=scene.nodes.map((n,i)=>({n,i})).filter(({n})=>n.meshId&&!sampled.has(n.meshId));
  const seen=new Set(),first=[],siblings=[];
  for(const row of eligible){
    (seen.has(row.n.meshId)?siblings:first).push(row);
    seen.add(row.n.meshId);
  }
  // Keep inspection bounded regardless of instance count. Distribute the
  // remaining samples across triangle ranges on each represented mesh.
  const rows=[...first.slice(0,12),...siblings.slice(0,4)];
  const targets=[];
  for(const {n,i} of rows){
    const mesh=meshes.get(n.meshId),count=mesh.indices.length/3;
    const limit=Math.min(count,Math.floor(32/rows.length));
    const samples=[];
    for(let j=0;j<limit;j++){
      const tri=triangle(mesh,Math.floor((j+.5)*count/limit));
      if(!tri)continue;
      const {a,b,c,face,normal}=tri;
      samples.push([face,compact(a.map((x,k)=>(x+b[k]+c[k])/3)),compact(normal)]);
    }
    if(samples.length)targets.push([n.id,n.meshId,compact(pose.nodes[i].worldMatrix),samples]);
  }
  return {columns:"node, mesh, column-major rest world matrix, samples [face index, local centroid m, local face normal]. Geometric samples only, no inferred anatomy.",
    eligibleInstances:eligible.length,targets};
}

export async function fitDetail(scene,world,cmd){
  record(cmd,"fit",["op","id","target","near","tolerance","program"]);
  const parent=scene.nodes.find(n=>n.id===cmd.target);
  const mesh=scene.meshes.find(m=>m.id===parent?.meshId);
  requireValue(mesh,"Expected a specific mesh node target");
  requireValue(!scene.clips.some(c=>c.meshSamples?.some(f=>f.meshId===mesh.id)),
    "Cannot rigidly fit to deforming samples");
  const {point,normal}=nearestSurface(mesh,cmd.near,cmd.tolerance);
  // Shortest rotation from +Y to the winding normal, including antipodal -Y.
  const rotation=unit([normal[2],0,-normal[0],1+normal[1]])??[1,0,0,0];
  const anchor={id:cmd.id,parentId:parent.id,transform:{translation:point,rotation,pivot:[0,0,0],scale:[1,1,1]}};
  const draft={...scene,nodes:[...scene.nodes,anchor]};
  validateScene(draft);
  await applyBuild(draft,world,{op:"build",parent:cmd.id,program:cmd.program});
  Object.assign(scene,draft);
}
