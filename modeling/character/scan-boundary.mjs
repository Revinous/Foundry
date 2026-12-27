import {Vector3} from "three";

// A confidence mask covers only unreliable scan margins. Weld before
// relaxation so a split texture chart cannot pull apart under the groom.
export function fairBoundary(head,mask,{passes=16,limitMm=2.4}={}){
  const {positions:P,normals:N,indices:T}=head;
  if(mask?.length!==P.length/3||!mask.every(x=>x>=0&&x<=1&&Number.isFinite(x))||
     !Number.isInteger(passes)||passes<1||passes>64||!(limitMm>0&&limitMm<=5))
    throw Error("Invalid scan boundary");
  const known=new Map(),points=[],indices=[];
  for(let i=0;i<mask.length;i++){
    const v=new Vector3().fromArray(P,3*i),key=v.toArray().join(",");
    if(!known.has(key)){
      known.set(key,points.length);
      points.push({source:v,p:v.clone(),weight:mask[i],ring:new Set(),normal:new Vector3()});
    }
    const q=points[known.get(key)];
    q.weight=Math.min(q.weight,mask[i]);
    indices.push(q);
  }
  for(let i=0;i<T.length;i+=3)for(let j=0;j<3;j++){
    const a=indices[T[i+j]],b=indices[T[i+(j+1)%3]];
    a.ring.add(b);b.ring.add(a);
  }
  const active=points.filter(q=>q.weight&&q.ring.size);
  for(let i=0;i<passes;i++){
    for(const q of active){
      const avg=new Vector3();
      for(const other of q.ring)avg.add(other.p);
      avg.divideScalar(q.ring.size);
      q.next=q.p.clone().lerp(avg,.55*q.weight);
    }
    for(const q of active)q.p=q.next;
  }
  for(const q of active){
    q.p.sub(q.source).clampLength(0,limitMm*.001).multiplyScalar(q.weight).add(q.source);
  }
  for(let i=0;i<T.length;i+=3){
    const a=indices[T[i]],b=indices[T[i+1]],c=indices[T[i+2]];
    if(!a.weight&&!b.weight&&!c.weight)continue;
    const n=b.p.clone().sub(a.p).cross(c.p.clone().sub(a.p));
    for(const point of [a,b,c])point.normal.add(n);
  }
  const positions=P.slice(),normals=N.slice();
  indices.forEach((q,i)=>{
    if(!q.weight)return;
    q.p.toArray(positions,i*3);
    const n=new Vector3().fromArray(N,i*3);
    if(q.normal.dot(n)>0)n.lerp(q.normal.clone().normalize(),q.weight).normalize().toArray(normals,i*3);
  });
  return {...head,positions,normals};
}
