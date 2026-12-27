// Author in millimetres and emit ordinary indexed Foundry meshes in metres.
import { Vector3, BufferGeometry, Float32BufferAttribute } from "three";
export const tau = 2 * Math.PI;
export const clip = t => Math.min(1,Math.max(0,t));
export const mix = (a,b,t) => a+(b-a)*t;
export const gauss = t => Math.exp(-t*t);

export function contour(knots,y) {
  let i=1;
  while(i<knots.length-1 && y>knots[i][0]) ++i;
  const a=knots[i-1], b=knots[i], c=knots[i-2]??a, d=knots[i+1]??b;
  const dy=b[0]-a[0], t=clip((y-a[0])/dy);
  return a.slice(1).map((x,j)=>{
    const l=(b[j+1]-c[j+1])/(b[0]-c[0]);
    const r=(d[j+1]-a[j+1])/(d[0]-a[0]);
    return mix(x,b[j+1],t*t*(3-2*t))+t*(1-t)*dy*((1-t)*l-t*r);
  });
}

export class Surface {
  constructor(){this.xyz=[];this.st=[];this.tri=[];}
  vertex(p,uv){
    this.st.push(...uv);
    this.xyz.push(...p.map(x=>Math.round(x*1e4)*1e-7));
    return this.xyz.length/3-1;
  }
  // Collapsing the two polar rows welds the surface at both ends.
  patch(n,m,point,{wrap=false,poles=false,flip=false,uv=(p,u,v)=>[u,v]}={}){
    let prev;
    for(let j=0;j<=m;++j){
      const row=[];
      for(let i=0;i<=n;++i) {
        if((poles&&(j===0||j===m)&&i)||(i===n&&wrap)) row.push(row[0]);
        else {
          const p=point(i/n,j/m);
          row.push(this.vertex(p,uv(p,i/n,j/m)));
        }
      }
      if(prev) for(let i=0;i<n;++i) {
        const a=prev[i],b=prev[i+1],c=row[i],d=row[i+1];
        if(a!==b) this.tri.push(...(flip?[a,c,b]:[a,b,c]));
        if(c!==d) this.tri.push(...(flip?[c,d,b]:[c,b,d]));
      }
      prev=row;
    }
  }
  oval([x,y,z],[w,h,r],n=18,m=10,tilt=0){
    this.patch(n,m,(u,v)=>{
      const a=tau*u, b=Math.PI*(v-.5), p=Math.cos(b)*Math.sin(a)*w, q=Math.sin(b)*h;
      return [x+p*Math.cos(tilt)-q*Math.sin(tilt),y+p*Math.sin(tilt)+q*Math.cos(tilt),z+r*Math.cos(b)*Math.cos(a)];
    },{wrap:true,poles:true});
  }
  sweep(path,radius,steps=20,sides=6){
    let normal;
    this.patch(sides,steps,(u,t)=>{
      const p=new Vector3(...path(t));
      const tangent=new Vector3(...path(clip(t+.0001))).sub(new Vector3(...path(clip(t-.0001)))).normalize();
      if(!normal)normal=Math.abs(tangent.x)<.8 ? new Vector3(1,0,0) : new Vector3(0,0,1);
      normal.addScaledVector(tangent,-tangent.dot(normal)).normalize();
      const b=new Vector3().crossVectors(tangent,normal);
      const r=typeof radius==="number"?radius:radius(t);
      return p.addScaledVector(normal,r*Math.cos(tau*u)).addScaledVector(b,r*Math.sin(tau*u)).toArray();
    },{wrap:true});
  }
  mesh(id){
    const geo=new BufferGeometry();
    geo.setIndex(this.tri);
    geo.setAttribute("position",new Float32BufferAttribute(this.xyz,3));
    geo.computeVertexNormals();
    const normals=Array.from(geo.getAttribute("normal").array,x=>Math.round(x*1e6)/1e6);
    geo.dispose();
    return {id, positions:this.xyz,indices:this.tri,normals,uv:this.st.map(x=>Math.round(x*1e5)/1e5)};
  }
}

// Random order in one groom region must not perturb the actor's other regions.
export function sequence(seed){
  return ()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
}
export const smooth=t=>clip(t)**2*(3-2*clip(t));
