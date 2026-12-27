import {BufferGeometry,Float32BufferAttribute,Mesh,Raycaster,Vector3} from "three";
import {captureDigest} from "./scan.mjs";

// Redistribute guide samples along a registered lid. The path itself
// belongs to the artist. Local dark contrast contributes density only.
export function registerFringe(mesh,camera,points,bgr,digest,{width,height,strength=1}={}){
  if(!(bgr instanceof Uint8Array)||![width,height].every(n=>Number.isInteger(n)&&n>=8&&n<=4096)||
     bgr.length!==width*height*3||captureDigest(bgr)!==digest||
     !Number.isFinite(strength)||strength<0||strength>1||
     !Array.isArray(points)||points.length<2||points.length>64||
     ![camera.width,camera.height,camera.halfWidth].every(n=>Number.isFinite(n)&&n>0)||
     ![camera.center,camera.eye].every(a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite))||
     !points.every(p=>Array.isArray(p)&&p.length===2&&p.every((x,i)=>Number.isFinite(x)&&x>=0&&x<(i?camera.height:camera.width)))||
     mesh.uv?.length*3!==mesh.positions.length*2||!mesh.uv.every(x=>Number.isFinite(x)&&x>=0&&x<=1))
    throw Error("Invalid fringe registration");
  const geo=new BufferGeometry();
  geo.setAttribute("position",new Float32BufferAttribute(mesh.positions,3));
  geo.setAttribute("uv",new Float32BufferAttribute(mesh.uv,2));
  geo.setIndex(mesh.indices);
  const subject=new Mesh(geo),origin=new Vector3(...camera.eye),ray=new Raycaster();
  const f=new Vector3(...camera.center).sub(origin);
  const right=f.clone().cross(new Vector3(0,1,0)).normalize(),up=right.clone().cross(f).normalize();
  const scale=2*camera.halfWidth/camera.width;
  function contrast([x,y]){
    const d=f.clone().addScaledVector(right,(x-camera.width/2)*scale).addScaledVector(up,(camera.height/2-y)*scale);
    ray.set(origin,d.normalize());
    const [hit]=ray.intersectObject(subject,false);
    if(!hit?.uv)throw Error("Missing lid contact");
    const i=Math.floor(hit.uv.x*width),j=Math.floor(hit.uv.y*height);
    if(i<3||j<3||i>=width-3||j>=height-3)return 0;
    const g=(x,y)=>bgr[3*((j+y)*width+i+x)+1];
    let low=255,sum=0;
    for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
      low=Math.min(low,g(x,y));
      sum+=g(3*x,3*y);
    }
    return Math.max(0,sum/9-low);
  }
  try{
    const steps=63,at=t=>{
      const a=t*(points.length-1),i=Math.min(Math.floor(a),points.length-2);
      return points[i].map((p,k)=>p+(points[i+1][k]-p)*(a-i));
    };
    const scores=Array.from({length:steps},(_,i)=>contrast(at((i+.5)/steps)));
    const mean=scores.reduce((a,b)=>a+b)/steps;
    let total=0;
    const cdf=[0,...scores.map(v=>total+=1-strength+strength*(.14+Math.min(4,(v/(mean+1))**2)))];
    const path=[points[0].slice()];
    for(let k=1,i=1;k<steps;k++){
      const t=k*total/steps;
      while(cdf[i]<t)i++;
      path.push(at((i-1+(t-cdf[i-1])/(cdf[i]-cdf[i-1]))/steps));
    }
    path.push(points.at(-1).slice());
    return {points:path,scores};
  }finally{geo.dispose();subject.material.dispose();}
}
