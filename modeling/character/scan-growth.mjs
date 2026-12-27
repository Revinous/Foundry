import {Vector3} from "three";
import {Surface,sequence} from "./surface.mjs";
import {transform} from "./performance.mjs";

// Accept an operator-supplied deterministic density field in head-local
// millimetres. The caller maps its own subject. No image-space scattering.
export function shortGrowth(capture,field,{seed=5,density=1,length=.46,layer="stubble"}={}){
  if(!["stubble","vellus"].includes(layer)||typeof field!=="function"||!Number.isSafeInteger(seed)||!Number.isFinite(density)||density<0||
    density>3||!Number.isFinite(length)||length<.15||length>2||[...capture.scene.meshes,...capture.scene.nodes,...capture.scene.materials].some(m=>m.id===layer))
    throw Error("Invalid short growth");
  const {scene,world}=capture;
  const {positions,indices,normals}=scene.meshes[0];
  const points=[],directions=[];
  for(let i=0;i<positions.length;i+=3){
    points.push(new Vector3().fromArray(positions,i).multiplyScalar(1000));
    directions.push(new Vector3().fromArray(normals,i));
  }
  const rand=sequence(seed),strands=[],proxy=new Surface(),cross=new Vector3(),other=new Vector3();
  let attempts=0;
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    const area=.5*cross.subVectors(points[b],points[a]).cross(other.subVectors(points[c],points[a])).length();
    const count=Math.floor(area*density+rand());
    attempts+=count;
    if(attempts>1500000)throw Error("Short growth requires a portrait-scale surface");
    for(let k=0;k<count;k++){
      const r=Math.sqrt(rand()),u=1-r,v=rand()*r,w=r-v;
      const sample=arr=>arr[a].clone().multiplyScalar(u).addScaledVector(arr[b],v).addScaledVector(arr[c],w);
      const root=sample(points),n=sample(directions).normalize();
      const coverage=field(root.x,root.y,root.z);
      if(!(Number.isFinite(coverage)&&coverage>=0&&coverage<=1))throw Error("Invalid follicle coverage");
      if(rand()>=coverage)continue;
      if(strands.length>=36000)throw Error("Short growth exceeds the independent curve budget");
      const tangent=new Vector3(rand()-.5,-.9,rand()-.5).projectOnPlane(n).normalize();
      const dir=n.clone().multiplyScalar(.55+rand()*.65).addScaledVector(tangent,.32+rand()*.65).normalize();
      const extent=length*(.52+.87*rand()),radius=(.023+.023*rand())*(layer==="vellus"?.39:1);
      const path=t=>root.clone().addScaledVector(n,-.046).addScaledVector(dir,t*extent);
      const strand=Array.from({length:4},(_,j)=>[...path(j/3).multiplyScalar(.001).toArray(),.001*radius*(1-j*.11)]);
      strands.push(strand);
      // Very short tapered splines produced invalid radiance on the CUDA
      // path. Use the same swept shaft in native frames and in the viewport.
      proxy.sweep(t=>path(t).toArray(),t=>radius*(1-.33*t),1,4);
    }
  }
  if(!strands.length)return capture;
  const id=layer,m=proxy.mesh(id);
  scene.meshes.push(m);
  scene.materials.push({id,baseColor:id==="vellus"?[.28,.16,.095]:[.049,.033,.028],metallic:0,roughness:.58,anisotropy:0});
  scene.nodes.push({id,transform:transform(),meshId:id,materialId:id,parentId:null});
  if(id==="vellus")capture.vellusStrands=strands;
  else capture.shortStrands=strands;
  world.hair=[...(world.hair??[]),id];
  return capture;
}
