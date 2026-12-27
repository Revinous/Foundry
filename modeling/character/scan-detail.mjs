import {Vector3} from "three";
import {inspectTopology} from "../../dist/geometry.js";

// One interpolating split. Project the new midpoint onto both tangent planes,
// then blend halfway toward their mean (exact sagitta for a quadratic).
// Original samples and distinct texture charts survive unchanged.
export function interpolateCapture(mesh){
  if(!mesh.normals||!mesh.uv||mesh.indices.length>3*120000)throw Error("Expected a bounded registered scan");
  const {positions:p,uv,normals:n,indices:t}=mesh;
  const vertices=[],directions=[],groups=new Map();
  for(let i=0;i<p.length;i+=3){
    const v=new Vector3().fromArray(p,i),key=v.toArray().join(",");
    if(!groups.has(key))groups.set(key,new Vector3());
    vertices.push(v);
    directions.push(groups.get(key).add(new Vector3().fromArray(n,i)));
  }
  for(const normal of groups.values()){
    if(normal.length()<1e-6)throw Error("Opposing capture normals");
    normal.normalize();
  }
  const out={id:mesh.id,positions:p.slice(),normals:n.slice(),uv:uv.slice(),indices:[]},edges=new Map();
  function split(i,j){
    const a=Math.min(i,j),b=Math.max(i,j),key=a+":"+b;
    if(edges.has(key))return edges.get(key);
    const k=out.positions.length/3,na=directions[a],nb=directions[b];
    const offset=vertices[b].clone().sub(vertices[a]);
    const point=vertices[a].clone().add(vertices[b]).multiplyScalar(.5);
    if(na.dot(nb)>.65)point.addScaledVector(na,-offset.dot(na)/8).addScaledVector(nb,offset.dot(nb)/8);
    out.positions.push(...point.toArray());
    out.normals.push(...na.clone().add(nb).normalize().toArray());
    for(const d of [0,1])out.uv.push((uv[2*a+d]+uv[2*b+d])*.5);
    edges.set(key,k);
    return k;
  }
  for(let i=0;i<t.length;i+=3){
    const a=t[i],b=t[i+1],c=t[i+2],u=split(a,b),v=split(b,c),w=split(c,a);
    out.indices.push(a,u,w,u,b,v,w,v,c,u,v,w);
  }
  const topology=inspectTopology(out);
  if(topology.boundaryEdges||topology.nonManifoldEdges||topology.degenerateFaces||topology.inconsistentEdges)
    throw Error("Capture split opened a seam");
  return out;
}
