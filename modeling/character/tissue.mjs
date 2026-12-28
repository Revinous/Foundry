// Head-local metres. This is a reduced CPU cheek volume, independent of the
// baked expression tracks. Add its displacements to a sampled track before
// transforming the head. Rebuild bindings after rest-shape/topology edits.
import {Vector3} from "three";

const Hz=240, subdivisions=6, layers=2;
const isBuffer=a=>Array.isArray(a)||a instanceof Float32Array||a instanceof Float64Array;
function triple(v) {
  if(!isBuffer(v)||v.length!==3||!Number.isFinite(v[0])||!Number.isFinite(v[1])||!Number.isFinite(v[2]))throw new TypeError("Expected a finite XYZ triple");
  return new Vector3().fromArray(v);
}
function nodeAt(x,y,z){return x+(subdivisions+1)*(y+(subdivisions+1)*z);}

// Every cell shares the low-to-high diagonal of each common face. Six
// tetrahedra around the body diagonal prevent internal faces from slipping.
function lattice(center,radius,depth,bindings){
  const points=[],edges=[],tets=[],seen=new Set();
  const planes=Array.from({length:(subdivisions+1)**2},()=>[0,0]);
  for(const {x,y,z} of bindings){
    for(let j=0;j<=subdivisions;j++)for(let i=0;i<=subdivisions;i++){
      const w=Math.exp(-((x-i)**2+(y-j)**2)*1.5);
      const p=planes[nodeAt(i,j,0)];
      p[0]+=z*w;p[1]+=w;
    }
  }
  for(let k=0;k<=layers;k++)for(let j=0;j<=subdivisions;j++)for(let i=0;i<=subdivisions;i++){
    const x=2*i/subdivisions-1,y=2*j/subdivisions-1;
    const [sum,w]=planes[nodeAt(i,j,0)];
    const r=new Vector3(x*radius,y*radius,sum/w-depth*(1-k/layers)).add(center);
    const free=k!==0&&Math.max(Math.abs(x),Math.abs(y))<1;
    points.push({r,p:r.clone(),old:r.clone(),massInv:+free,
      contact:k===layers&&free?Math.exp(-6*(x*x+y*y)):0});
  }
  const strides=[1,subdivisions+1,(subdivisions+1)**2];
  for(let k=0;k<layers;k++)for(let j=0;j<subdivisions;j++)for(let i=0;i<subdivisions;i++){
    const a=nodeAt(i,j,k),d=nodeAt(i+1,j+1,k+1);
    for(const u of strides)for(const v of strides)if(u!==v){
      const ids=[a,a+u,a+u+v,d];
      const nodes=ids.map(id=>points[id]);
      const rest=volume(...nodes);
      tets.push({nodes,rest});
      for(const hi of ids)for(const lo of ids)if(hi>lo){
        const key=lo*points.length+hi;
        if(seen.has(key))continue;
        seen.add(key);
        const l=points[lo],h=points[hi];
        if(l.massInv+h.massInv) edges.push({l,h,length:l.r.distanceTo(h.r)});
      }
    }
  }
  return {points,edges,tets};
}

// Six times signed volume, and its exact gradients in current space.
// Scratch vectors never escape these synchronous constraint projections.
const ab=new Vector3(),ac=new Vector3(),ad=new Vector3();
const ga=new Vector3(),gb=new Vector3(),gc=new Vector3(),gd=new Vector3();
function volume(a,b,c,d){
  ab.subVectors(b.p,a.p);ac.subVectors(c.p,a.p);ad.subVectors(d.p,a.p);
  gb.crossVectors(ac,ad);
  return ab.dot(gb);
}
function project(tet){
  const [a,b,c,d]=tet.nodes, error=volume(a,b,c,d)-tet.rest;
  gc.crossVectors(ad,ab);gd.crossVectors(ab,ac);
  ga.copy(gb).add(gc).add(gd).negate();
  const norm=a.massInv*ga.lengthSq()+b.massInv*gb.lengthSq()+c.massInv*gc.lengthSq()+d.massInv*gd.lengthSq();
  if(!norm)return;
  const factor=-.72*error/norm;
  a.p.addScaledVector(ga,factor*a.massInv);
  b.p.addScaledVector(gb,factor*b.massInv);
  c.p.addScaledVector(gc,factor*c.massInv);
  d.p.addScaledVector(gd,factor*d.massInv);
}
function integrate({points,edges,tets},drag){
  for(const {p,old,massInv} of points)if(massInv){
    ab.subVectors(p,old);old.copy(p);
    p.addScaledVector(ab,.84);
  }
  // Fixed steps make spring stiffness and damping independent of display FPS.
  for(let pass=0;pass<3;pass++){
    for(const {p,r,contact} of points)if(contact)p.lerp(ab.copy(r).add(drag),.48*contact);
    for(const {l,h,length} of edges){
      ab.subVectors(h.p,l.p);
      const span=ab.length();
      if(span<1e-12)continue;
      const f=.095*(span-length)/(span*(l.massInv+h.massInv));
      l.p.addScaledVector(ab,l.massInv*f);
      h.p.addScaledVector(ab,-h.massInv*f);
    }
    for(const t of tets)project(t);
  }
}

// The contact center is snapped to the rest mesh. Pressure is a normalized
// proxy for through-thickness compression for perfusion, not a reading in Pa.
export function createCheekTissue(positions,{center=[.036,-.024,.067],radius=.021,depth=.012}={}){
  const origin=triple(center);
  if(!isBuffer(positions)||!positions.length||positions.length%3||!positions.every(Number.isFinite)||
    !Number.isFinite(radius)||radius<.006||radius>.03||
    !Number.isFinite(depth)||depth<radius*.3||depth>radius)
    throw new RangeError("Invalid cheek volume or vertex buffer");
  const rest=Float64Array.from(positions);
  let best=radius**2,nearest=-1;
  for(let i=0;i<rest.length;i+=3){
    const dist=ab.fromArray(rest,i).distanceToSquared(origin);
    if(!Number.isFinite(dist))throw new RangeError("Invalid cheek vertex");
    if(dist<best){best=dist;nearest=i;}
  }
  if(nearest<0)throw new RangeError("No skin near cheek target");
  origin.fromArray(rest,nearest);
  const bindings=[];
  for(let i=0;i<rest.length;i+=3){
    ab.fromArray(rest,i).sub(origin);
    const t=ab.length()/radius;
    if(t>=1)continue;
    const x=(1+ab.x/radius)*subdivisions/2, y=(1+ab.y/radius)*subdivisions/2;
    const ix=Math.min(subdivisions-1,Math.floor(x)),iy=Math.min(subdivisions-1,Math.floor(y));
    const u=x-ix,v=y-iy;
    // Barycentrics on the two triangles of the exposed tetrahedron face.
    const ids=[nodeAt(ix,iy,layers),nodeAt(ix+(u>v?1:0),iy+(u>v?0:1),layers),nodeAt(ix+1,iy+1,layers)];
    const weights=[1-Math.max(u,v),Math.abs(u-v),Math.min(u,v)];
    const fade=Math.min(1,(1-t)*3);
    bindings.push({i,x,y,z:ab.z,ids,weights,fade:fade*fade*(3-2*fade)});
  }
  if(bindings.length<3) throw new RangeError("Insufficient skin vertices for a cheek patch");
  const grid=lattice(origin,radius,depth,bindings);
  let carry=0;
  function sample(){
    const positions=Float32Array.from(rest), pressure=new Float32Array(rest.length/3);
    const displacements=new Float32Array(rest.length);
    let minJ=Infinity,maxJ=-Infinity,volumeSum=0,restSum=0;
    for(const t of grid.tets){
      const ratio=volume(...t.nodes)/t.rest;
      minJ=Math.min(minJ,ratio);maxJ=Math.max(maxJ,ratio);
      restSum+=Math.abs(t.rest);volumeSum+=Math.abs(t.rest)*ratio;
    }
    for(const {i,ids,weights,fade} of bindings){
      ac.set(0,0,0);
      for(let k=0;k<3;k++){
        const {p,r}=grid.points[ids[k]];
        ac.addScaledVector(ab.subVectors(p,r),weights[k]*fade);
      }
      ac.toArray(displacements,i);
      for(let k=0;k<3;k++)positions[i+k]+=displacements[i+k];
      pressure[i/3]=Math.min(1,Math.max(0,-ac.z/(depth*.35)));
    }
    return {positions,pressure,displacements,minJ,maxJ,volumeRatio:volumeSum/restSum};
  }
  return {
    center:origin.toArray(),boundVertices:bindings.length,tetrahedra:grid.tets.length,
    step(dtSeconds,dragXYZMetres=[0,0,0]){
      const drag=triple(dragXYZMetres);
      if(!Number.isFinite(dtSeconds)||dtSeconds<0||dtSeconds>1||drag.length()>depth*.55)
        throw new RangeError("Cheek step or contact exceeds supported range");
      carry+=dtSeconds*Hz;
      const steps=Math.floor(carry+1e-10);
      carry-=steps;
      for(let i=0;i<steps;i++)integrate(grid,drag);
      return sample();
    },
    reset(){
      carry=0;
      for(const {p,r,old} of grid.points){p.copy(r);old.copy(r);}
      return sample();
    }
  };
}
