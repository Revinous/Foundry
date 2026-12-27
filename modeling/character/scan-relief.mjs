import {Vector3} from "three";
import {inspectTopology} from "../../dist/geometry.js";
import {interpolateCapture} from "./scan-detail.mjs";

// A field in head-local millimetres. Move the actual surface, then rotate
// its smooth shading normals by the change in the area-weighted normals.
// Group by rest position, independently of UV and material chart splits.
export function sculptCapture(source,field,{refine=true,guardSlivers=false}={}){
  if(typeof field!=="function"||typeof refine!=="boolean"||typeof guardSlivers!=="boolean")throw Error("Invalid relief controls");
  const mesh=refine?interpolateCapture(source):source;
  const {positions,indices,normals}=mesh;
  const groups=new Map(),sites=[];
  for(let i=0;i<positions.length;i+=3){
    const p=new Vector3().fromArray(positions,i),key=p.toArray().join(",");
    if(!groups.has(key))groups.set(key,{p,n:new Vector3(),before:new Vector3(),after:new Vector3()});
    const site=groups.get(key);
    site.n.add(new Vector3().fromArray(normals,i));
    sites.push(site);
  }
  const moved=positions.slice(),outNormals=normals.slice();
  if(guardSlivers){
    // The narrowest altitude limits the reliable offset near thin folds.
    // Use one shared attenuation per physical vertex across texture seams.
    const u=new Vector3(),v=new Vector3();
    for(let i=0;i<indices.length;i+=3){
      const a=sites[indices[i]],b=sites[indices[i+1]],c=sites[indices[i+2]];
      const side=Math.max(a.p.distanceTo(b.p),b.p.distanceTo(c.p),c.p.distanceTo(a.p));
      const altitude=u.subVectors(b.p,a.p).cross(v.subVectors(c.p,a.p)).length()/side;
      const t=Math.max(0,Math.min(1,(altitude/side-.045)/.12,altitude/.00010));
      for(const site of [a,b,c])site.gain=Math.min(site.gain??1,t*t*(3-2*t));
    }
  }
  for(const site of groups.values()){
    const {p,n}=site;
    const shift=field(p.x*1000,p.y*1000,p.z*1000);
    if(!Number.isFinite(shift)||Math.abs(shift)>1.5||n.lengthSq()<1e-10)
      throw Error("Invalid local displacement");
    site.q=p.clone().addScaledVector(n.normalize(),shift*.001*(site.gain??1));
  }
  const edge=new Vector3(),old=new Vector3(),next=new Vector3(),du=new Vector3(),dv=new Vector3();
  for(let i=0;i<indices.length;i+=3){
    const a=sites[indices[i]],b=sites[indices[i+1]],c=sites[indices[i+2]];
    old.subVectors(b.p,a.p).cross(edge.subVectors(c.p,a.p));
    next.subVectors(b.q,a.q).cross(edge.subVectors(c.q,a.q));
    // Signed projected area is quadratic in displacement. Check the
    // intervening minimum too, since inversion can flip both edges.
    const area=old.lengthSq(),end=next.dot(old);
    du.subVectors(b.q,b.p).sub(a.q).add(a.p);
    dv.subVectors(c.q,c.p).sub(a.q).add(a.p);
    const quadratic=du.cross(dv).dot(old),linear=end-area-quadratic;
    const minimum=quadratic>0&&linear<0&&-linear<2*quadratic?
      area-linear*linear/(4*quadratic):Math.min(area,end);
    if(minimum<=.08*area)throw Error("Relief would fold a triangle at "+i/3);
    for(const s of [a,b,c]){
      s.before.add(old);
      s.after.add(next);
    }
  }
  for(const site of groups.values()){
    site.before.normalize();
    site.after.normalize();
  }
  const normal=new Vector3();
  for(const [i,s] of sites.entries()){
    s.q.toArray(moved,3*i);
    if(s.before.equals(s.after))continue;
    normal.fromArray(normals,3*i).add(s.after).sub(s.before).normalize().toArray(outNormals,3*i);
  }
  const result={...mesh,positions:moved,normals:outNormals};
  const t=inspectTopology(result);
  if(t.boundaryEdges||t.degenerateFaces||t.inconsistentEdges||t.nonManifoldEdges)
    throw Error("Displaced capture is not closed");
  return result;
}
