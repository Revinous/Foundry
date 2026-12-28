// Local hemispherical visibility on a static triangle mesh in metres.
// Cast cosine-weighted rays into a median-split BVH at authoring time.
// No view, texture, subject-specific landmarks or lights enter this pass.
export function localVisibility(mesh,{rays=64,range=.019,bias=.000035,occluder=null,reach=null}={}){
  const {positions:base,normals:n,indices:faces}=mesh;
  if(base.length!==n.length||faces.length%3||faces.some(i=>3*i>=base.length)||
     (occluder && (occluder.positions.length%3||occluder.indices.some(i=>i<0||!Number.isInteger(i)))))
    throw Error("Invalid occluder");
  const p=occluder?[...base,...occluder.positions]:base;
  const t=occluder?[...faces,...Array.from(occluder.indices,i=>i+base.length/3)]:faces;
  if(!p.length||p.length%3||!t.length||t.length%3||
     !p.every(Number.isFinite)||!n.every(Number.isFinite)||
     !t.every(i=>Number.isInteger(i)&&i>=0&&3*i<p.length)||
     !Number.isInteger(rays)||rays<=0||!(bias>0&&bias<range&&Number.isFinite(range)))
    throw Error("Invalid visibility input");
  const triangles=[],links=Array.from({length:p.length/3},()=>new Set());
  for(let i=0;i<t.length;i+=3){
    const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
    for(let k=0;k<3;k++){
      const j=t[i+k],l=t[i+(k+1)%3];
      links[j].add(l);links[l].add(j);
    }
    triangles.push({a,b,c,center:[0,1,2].map(k=>(p[a+k]+p[b+k]+p[c+k])/3),
      x:p[a],y:p[a+1],z:p[a+2],ux:p[b]-p[a],uy:p[b+1]-p[a+1],uz:p[b+2]-p[a+2],
      vx:p[c]-p[a],vy:p[c+1]-p[a+1],vz:p[c+2]-p[a+2]});
  }
  function build(items){
    const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
    for(const q of items)for(let k=0;k<3;k++){
      low[k]=Math.min(low[k],p[q.a+k],p[q.b+k],p[q.c+k]);
      high[k]=Math.max(high[k],p[q.a+k],p[q.b+k],p[q.c+k]);
    }
    if(items.length<=8)return {low,high,items};
    const extent=high.map((x,k)=>x-low[k]),axis=extent.indexOf(Math.max(...extent));
    items.sort((a,b)=>a.center[axis]-b.center[axis]);
    const mid=items.length>>1;
    return {low,high,left:build(items.slice(0,mid)),right:build(items.slice(mid))};
  }
  const root=build(triangles),origin=[0,0,0],inv=[0,0,0];
  let dx,dy,dz,nearest,source;
  function visit(node){
    let lo=0,hi=nearest;
    for(let k=0;k<3;k++){
      const a=(node.low[k]-origin[k])*inv[k],b=(node.high[k]-origin[k])*inv[k];
      lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
      if(hi<lo)return;
    }
    if(!node.items){visit(node.left);visit(node.right);return;}
    for(const q of node.items){
      if(source===q.a||source===q.b||source===q.c)continue;
      const x=dy*q.vz-dz*q.vy,y=dz*q.vx-dx*q.vz,z=dx*q.vy-dy*q.vx;
      const det=x*q.ux+y*q.uy+z*q.uz;
      if(Math.abs(det)<1e-16)continue;
      const a=origin[0]-q.x,b=origin[1]-q.y,c=origin[2]-q.z;
      const u=(a*x+b*y+c*z)/det;
      if(u<0||u>1)continue;
      const j=b*q.uz-c*q.uy,k=c*q.ux-a*q.uz,l=a*q.uy-b*q.ux;
      const v=(dx*j+dy*k+dz*l)/det;
      if(v<0||u+v>1)continue;
      const hit=(q.vx*j+q.vy*k+q.vz*l)/det;
      if(hit>0&&hit<nearest)nearest=hit;
    }
  }
  const visible=[];
  for(source=0;source<base.length;source+=3){
    const x=n[source],y=n[source+1],z=n[source+2];
    if(Math.abs(Math.hypot(x,y,z)-1)>.001){
      if(!links[source/3].size){visible.push(1);continue;}
      throw Error("Expected unit face normals");
    }
    for(let k=0;k<3;k++)origin[k]=p[source+k]+n[source+k]*bias;
    const h=Math.hypot(x,y),tx=h?-y/h:1,ty=h?x/h:0;
    const radius=reach?reach(p[source],p[source+1],p[source+2]):range;
    if(!(radius>bias&&Number.isFinite(radius)))throw Error("Invalid reach");
    let occlusion=0;
    for(let j=0;j<rays;j++){
      const r=Math.sqrt((j+.5)/rays),a=j*2.399963229728653+source*.45679;
      const s=Math.cos(a)*r,t=Math.sin(a)*r,w=Math.sqrt(1-r*r);
      dx=x*w+s*tx-t*z*ty;
      dy=y*w+s*ty+t*z*tx;
      dz=z*w+t*(x*ty-y*tx);
      inv[0]=1/(dx||1e-20);inv[1]=1/(dy||1e-20);inv[2]=1/(dz||1e-20);
      nearest=radius;visit(root);
      occlusion+=1-(nearest/radius)**2;
    }
    visible.push(1-occlusion/rays);
  }
  // Filter only over connected neighbours. Opposite lips can be closer
  // in Euclidean space than adjacent vertices on the same lip.
  return visible.map((x,i)=>{
    let sum=0,mass=0;
    for(const j of links[i]){
      const w=Math.max(0,n[i*3]*n[j*3]+n[i*3+1]*n[j*3+1]+n[i*3+2]*n[j*3+2])**3;
      sum+=w*visible[j];mass+=w;
    }
    return mass ? .6*x+.4*sum/mass : x;
  });
}
