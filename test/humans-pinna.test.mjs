import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {shapeTissue,shapeAperture,shapeLowerFace,sculptEars,shapeExpressionPlanes} from "../modeling/character/clay-aperture.mjs";
import {inspectContact} from "../modeling/character/clay-contact.mjs";
import {areasSafe} from "../modeling/character/dense-fit.mjs";
import {Ray,Vector3,Box3} from 'three';
function crossings(mesh,sign){
 const p=mesh.positions,triangles=[],out=[];
 for(let i=0;i<mesh.indices.length;i+=3){
  const ids=mesh.indices.slice(i,i+3);
  if(!ids.some(v=>sign*p[3*v]>.064&&p[3*v+1]>-.07&&p[3*v+1]<.009&&p[3*v+2]<.011&&p[3*v+2]>-.039))continue;
  const v=ids.map(j=>new Vector3().fromArray(p,3*j));
  triangles.push({i,v,ids,box:new Box3().setFromPoints(v)});
 }
 triangles.sort((a,b)=>a.box.min.y-b.box.min.y);
 const ray=new Ray(),hit=new Vector3();
 function cuts(a,b){
  for(let j=0;j<3;j++){
   const from=a.v[j],to=a.v[(j+1)%3];
   ray.origin.copy(from);ray.direction.subVectors(to,from).normalize();
   if(ray.intersectTriangle(...b.v,false,hit)&&hit.distanceTo(from)>1e-9&&hit.distanceTo(from)<from.distanceTo(to)-1e-9)return true;
  }
  return false;
 }
 for(const [i,a] of triangles.entries()){
  for(let j=i+1;j<triangles.length;j++){
   const b=triangles[j];
   if(b.box.min.y>a.box.max.y)break;
   if(a.box.intersectsBox(b.box)&&!a.ids.some(k=>b.ids.includes(k))&&(cuts(a,b)||cuts(b,a)))out.push([a.i,b.i]);
  }
 }
 return out;
}

const study=process.env.FOUNDRY_GNM_STUDY;
test("both pinnae form a raised helix and tragus around a recessed scapha and fossa without edge crossings",{skip:!study},()=>{
 const head=JSON.parse(readFileSync(join(study,"fitClosed.json")));
 const base=shapeExpressionPlanes(sculptEars(shapeLowerFace(shapeAperture(head))));
 const old=base.scene.meshes[0],p=old.positions;
 for(const ear of [1,1.5]){
  const take=shapeTissue(base,{ear,nose:0,cheek:0});
  const mesh=take.scene.meshes[0];
  assert.deepEqual(mesh.indices,old.indices);
  assert.ok(areasSafe(p,mesh.positions,old.indices));
  assert.deepEqual(inspectContact(base),inspectContact(take));
  for(const sign of [-1,1]){
   assert.deepEqual(crossings(mesh,sign),[]);
   function mean(ry,rz,threshold){
    let delta=0,count=0;
    for(let i=0;i<p.length;i+=3){
     if(sign*p[i]*1000<threshold||Math.hypot(p[i+1]*1000-ry,p[i+2]*1000-rz)>3)continue;
     delta+=sign*(mesh.positions[i]-p[i])*1000;
     count++;
    }
    assert.ok(count>4);
    return delta/count;
   }
   assert.ok(mean(-18,-27,83)>.5);
   assert.ok(mean(-20,-22,82)<-.3);
   assert.ok(mean(-12,-14,79)<-.2);
   assert.ok(mean(-27,-4,72)>.6);
   assert.ok(mean(-20,-6,74)>.35);
  }
 }
});
