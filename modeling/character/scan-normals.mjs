import {Vector3} from "three";
import {captureDigest} from "./scan.mjs";

// Top-origin UV registration. The normal map's positive green points
// toward decreasing image rows. Mirrored islands get their own frame.
export function registeredNormals(mesh,bgr,approved,{width,height,strength}){
  const {positions:p,normals:n,uv,indices:t}=mesh;
  if(![width,height].every(s=>Number.isInteger(s)&&s>1&&s<=4096)||
    !(bgr instanceof Uint8Array)||bgr.length!==width*height*3||captureDigest(bgr)!==approved||
    typeof strength!=="function"||uv?.length*3!==p.length*2||p.length!==n?.length||
    !uv.every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw Error("Invalid normal reference");
  const tangent=new Float64Array(p.length),bitangent=new Float64Array(p.length);
  for(let i=0;i<t.length;i+=3){
    const a=t[i],b=t[i+1],c=t[i+2];
    const u=uv[2*b]-uv[2*a],v=uv[2*b+1]-uv[2*a+1];
    const s=uv[2*c]-uv[2*a],w=uv[2*c+1]-uv[2*a+1];
    const det=u*w-v*s;
    if(Math.abs(det)<1e-12)continue;
    for(let j=0;j<3;j++){
      const x=p[3*b+j]-p[3*a+j],y=p[3*c+j]-p[3*a+j];
      for(const k of [3*a+j,3*b+j,3*c+j]){
        tangent[k]+=(w*x-v*y)*Math.sign(det);
        bitangent[k]+=(u*y-s*x)*Math.sign(det);
      }
    }
  }
  const out=n.slice(),N=new Vector3(),T=new Vector3(),B=new Vector3(),V=new Vector3();
  for(let i=0;i<p.length;i+=3){
    const gain=strength(p[i]*1000,p[i+1]*1000,p[i+2]*1000);
    if(!Number.isFinite(gain)||gain<0||gain>2)throw Error("Invalid normal strength");
    if(!gain)continue;
    N.fromArray(n,i).normalize();
    T.fromArray(tangent,i).projectOnPlane(N);
    V.fromArray(bitangent,i);
    B.crossVectors(N,T);
    if(T.lengthSq()<1e-24||Math.abs(V.dot(B))<1e-26)continue;
    B.normalize().multiplyScalar(Math.sign(B.dot(V)));
    T.normalize();
    const x=uv[2*i/3]*width-.5,y=uv[2*i/3+1]*height-.5;
    let red=0,green=0,blue=0;
    for(let a=Math.floor(x);a<=Math.floor(x)+1;a++)for(let b=Math.floor(y);b<=Math.floor(y)+1;b++){
      const k=3*(Math.max(0,Math.min(height-1,b))*width+Math.max(0,Math.min(width-1,a)));
      const f=(1-Math.abs(a-x))*(1-Math.abs(b-y));
      red+=f*(bgr[k+2]-128);green+=f*(bgr[k+1]-128);blue+=f*(bgr[k]-128);
    }
    if(blue<=0)continue;
    const tilt=Math.min(gain/blue,.72/Math.max(1,Math.hypot(red,green)));
    N.addScaledVector(T,red*tilt).addScaledVector(B,-green*tilt).normalize().toArray(out,i);
  }
  return {...mesh,normals:out};
}
