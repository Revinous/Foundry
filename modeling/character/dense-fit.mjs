import {BufferGeometry, Float32BufferAttribute} from "three";
import {faceBindings} from "./lips.mjs";

// Neutral front camera in viewer/portrait.mjs. The detector's z is a learned
// relative quantity, never an observed distance. All fitted motion is in XY.
const cameraZ=.97, cameraY=-.024, tanHalf=Math.tan(19*Math.PI/360);
const smooth=x=>(x=Math.min(1,Math.max(0,x)),x*x*(3-2*x));
function requireFit(ok,detail){if(!ok)throw Error("Dense portrait: "+detail);}
function observe({landmarks,width,height}){
  requireFit([width,height].every(n=>Number.isInteger(n)&&n>=128&&n<=16384)
    &&Array.isArray(landmarks)&&landmarks.length===478,"expected 478 points on a full frontal image");
  const p=landmarks.map(row=>{
    requireFit(Array.isArray(row)&&(row.length===2||row.length===3)&&row.every(Number.isFinite)&&
      row[0]>0&&row[0]<1&&row[1]>0&&row[1]<1,"missing or cropped landmark");
    return [row[0]*width,row[1]*height];
  });
  const [x,y]=p[468],dx=p[473][0]-x,dy=p[473][1]-y,s=Math.hypot(dx,dy);
  requireFit(dx>=48&&Math.abs(dy)<dx*.15&&p[10][1]<y&&p[152][1]>y&&
    Math.abs(p[1][0]-x-dx/2)<.18*s&&p[33][0]<x&&p[263][0]>x+dx&&
    p[61][0]<p[291][0]&&p[234][0]<p[33][0]&&p[454][0]>p[263][0]&&
    new Set(p.map(([u,v])=>Math.round(u*4)+":"+Math.round(v*4))).size>430,
    "collapsed, rotated or non-frontal observation");
  return {x,y,dx,dy,p,s};
}
export function correspondences(src,dst){
  const a=observe(src),b=observe(dst);
  const cosine=(a.dx*b.dx+a.dy*b.dy)/(b.s*b.s),sine=(a.dy*b.dx-a.dx*b.dy)/(b.s*b.s);
  const train=[],validation=[];
  for(let i=0;i<468;i++){
    const [x,y]=a.p[i],tx=b.p[i][0]-b.x,ty=b.p[i][1]-b.y;
    const u=a.x+cosine*tx-sine*ty-x,v=a.y+sine*tx+cosine*ty-y;
    requireFit(Math.hypot(u,v)<a.s*.38,"inconsistent landmark pair "+i);
    (i%5===2?validation:train).push({x,y,u,v});
  }
  return {train,validation,scale:a.s};
}

// A smooth displacement lattice shared by every attached patch and pose.
// Fit in units of pupil distance. Distant observations have vanishing
// influence. Saturate large differences well before the far cheek can fold.
export function field({train,scale},width,height){
  const sigma=.147*scale,step=scale/20,cols=Math.ceil(width/step)+1,rows=Math.ceil(height/step)+1;
  requireFit(cols*rows<150000,"face too small for this frame");
  const dx=new Float64Array(cols*rows),dy=dx.slice(),mass=dx.slice();
  for(const {x,y,u,v} of train){
    const span=4*sigma;
    for(let j=Math.max(0,Math.ceil((y-span)/step));j<rows&&j*step<y+span;j++){
      for(let i=Math.max(0,Math.ceil((x-span)/step));i<cols&&i*step<x+span;i++){
        const w=Math.exp(-((i*step-x)**2+(j*step-y)**2)/(2*sigma*sigma)),k=j*cols+i;
        mass[k]+=w;dx[k]+=w*u;dy[k]+=w*v;
      }
    }
  }
  for(let k=0;k<mass.length;k++){
    const divisor=Math.max(.35+mass[k],Math.hypot(dx[k],dy[k])/(.155*scale));
    dx[k]/=divisor;dy[k]/=divisor;
  }
  return (x,y)=>{
    const i=Math.floor(x/step),j=Math.floor(y/step);
    if(i<0||j<0||i>=cols-1||j>=rows-1)return [0,0];
    const k=i+cols*j,s=x/step-i,t=y/step-j;
    const blend=f=>(1-t)*((1-s)*f[k]+s*f[k+1])+t*((1-s)*f[k+cols]+s*f[k+cols+1]);
    return [blend(dx),blend(dy)];
  };
}

// Compare oriented area with the original triangle. Mesh poles and tiny
// exporter slivers are excluded from the ratio test, never from the mesh.
export function areasSafe(a,b,indices){
  function normal(p,i,j,k){
    const x=p[j]-p[i],y=p[j+1]-p[i+1],z=p[j+2]-p[i+2],
      u=p[k]-p[i],v=p[k+1]-p[i+1],w=p[k+2]-p[i+2];
    return [y*w-v*z,z*u-w*x,x*v-u*y];
  }
  for(let n=0;n<indices.length;n+=3){
    const i=3*indices[n],j=3*indices[n+1],k=3*indices[n+2];
    const [x,y,z]=normal(a,i,j,k),s=x*x+y*y+z*z;
    if(s<1e-22)continue;
    const [u,v,w]=normal(b,i,j,k);
    if(!(x*u+y*v+z*w>.16*s))return false;
  }
  return true;
}
export function withNormals(mesh,positions){
  const geo=new BufferGeometry();
  geo.setIndex(mesh.indices);
  geo.setAttribute("position",new Float32BufferAttribute(positions,3));
  geo.computeVertexNormals();
  const normals=Array.from(geo.attributes.normal.array);
  geo.dispose();
  return {...mesh,positions,normals};
}

// Reprojection estimate at the original skin intersections. Reserve one
// fifth of the measurements for validation. Do not infer agreement at
// invisible landmarks or claim independent re-detection of the result.
export function intersections(face,held,cx,cy,f){
  const p=face.positions,t=face.indices;
  const x=[],y=[];
  for(let i=0;i<p.length;i+=3){
    const k=f/(cameraZ-p[i+2]);
    x.push(cx+p[i]*k);y.push(cy-(p[i+1]-cameraY)*k);
  }
  return held.map(point=>{
    let best=null;
    for(let n=0;n<t.length;n+=3){
      const i=t[n],j=t[n+1],k=t[n+2];
      if(point.x<Math.min(x[i],x[j],x[k])||point.x>Math.max(x[i],x[j],x[k])||
         point.y<Math.min(y[i],y[j],y[k])||point.y>Math.max(y[i],y[j],y[k]))continue;
      const det=(x[i]-x[k])*(y[j]-y[k])-(x[j]-x[k])*(y[i]-y[k]);
      if(Math.abs(det)<1e-8)continue;
      const a=((point.x-x[k])*(y[j]-y[k])-(point.y-y[k])*(x[j]-x[k]))/det;
      const b=((point.y-y[k])*(x[i]-x[k])-(point.x-x[k])*(y[i]-y[k]))/det;
      if(a<0||b<0||a+b>1)continue;
      const depth=a*p[3*i+2]+b*p[3*j+2]+(1-a-b)*p[3*k+2];
      if(depth>0&&(!best||best.depth<depth))best={...point,depth,i,j,k,a,b};
    }
    return best;
  }).filter(Boolean);
}
function error(hits,p,cx,cy,f){
  let sum=0;
  for(const {x,y,u,v,i,j,k,a,b} of hits){
    const xx=n=>cx+p[3*n]*f/(cameraZ-p[3*n+2]);
    const yy=n=>cy-(p[3*n+1]-cameraY)*f/(cameraZ-p[3*n+2]);
    const at=g=>a*g(i)+b*g(j)+(1-a-b)*g(k);
    sum+=(at(xx)-x-u)**2+(at(yy)-y-v)**2;
  }
  return Math.sqrt(sum/hits.length);
}

export function fitPortrait(character,{source,target,weight=1}){
  const {scene,landmarks}=character;
  requireFit(Number.isFinite(weight)&&weight>=0&&weight<=1&&scene.units==="m"&&scene.up==="Y"&&
    !character.denseFit,"invalid weight, scene or repeated fit");
  const pairs=correspondences(source,target);
  const cx=source.width/2,cy=source.height/2,f=cy/tanHalf;
  const face=scene.meshes.find(m=>m.id==="face");
  const eyes=[landmarks.leftGlobe,landmarks.rightGlobe];
  for(const [i,g] of eyes.entries()){
    const [u,v]=source.landmarks[i?473:468],k=f/(cameraZ-g[2]);
    requireFit(Math.hypot(cx+g[0]*k-u*source.width,cy-(g[1]-cameraY)*k-v*source.height)<.09*pairs.scale,
      "source does not match neutral camera");
  }
  const hits=intersections(face,pairs.validation,cx,cy,f);
  requireFit(hits.length>=pairs.validation.length*.7,"insufficient face coverage");
  const beforePx=error(hits,face.positions,cx,cy,f);
  const sample=field(pairs,source.width,source.height);
  let maxDisplacementMm=0;
  function warp(p,w){
    const out=p.slice();
    for(let i=0;i<p.length;i+=3){
      const x=p[i],y=p[i+1],z=p[i+2];
      if(z<=-.014||y<-.145||y>.11)continue;
      const g=eyes[x<0?0:1];
      const orbital=smooth((Math.hypot(x-g[0],y-g[1],z-g[2])-.016)/.016);
      const gain=w*orbital*smooth((z+.014)/.054)*smooth((y+.145)/.045)*smooth((.11-y)/.06);
      if(!gain)continue;
      const k=f/(cameraZ-z),[u,v]=sample(cx+x*k,cy-(y-cameraY)*k);
      const factor=gain/Math.max(k,Math.hypot(u,v)/.011);
      out[i]+=factor*u;out[i+1]-=factor*v;
      maxDisplacementMm=Math.max(maxDisplacementMm,1000*factor*Math.hypot(u,v));
    }
    return out;
  }
  const metadata={beforePx,heldOut:hits.length,uncovered:pairs.validation.length-hits.length,training:pairs.train.length,depth:null};
  if(!weight||beforePx<1e-6)return {...metadata,afterPx:beforePx,weight:0,maxDisplacementMm:0};
  // Stage in isolation. Never partly modify a retained master on a failed fit.
  const movable=m=>!m.id.startsWith("left")&&!m.id.startsWith("right")&&
    !["knit","welt","nap","wool","brass"].includes(m.id);
  for(let w=weight;w>0&&w>=weight/16;w/=2){
    maxDisplacementMm=0;
    const moved=warp(face.positions,w);
    const afterPx=error(hits,moved,cx,cy,f);
    if(!(afterPx<beforePx&&areasSafe(face.positions,moved,face.indices)))continue;
    const changes=new Map();
    let safe=true;
    for(const m of scene.meshes){
      if(!movable(m))continue;
      const p=m===face?moved:warp(m.positions,w);
      if(!areasSafe(m.positions,p,m.indices)){safe=false;break;}
      changes.set(m.id,withNormals(m,p));
    }
    if(!safe)continue;
    const meshes=scene.meshes.map(m=>changes.get(m.id)??m);
    const clips=scene.clips.map(c=>({...c,meshSamples:c.meshSamples.map(track=>{
      if(!changes.has(track.meshId))return track;
      const ids=changes.get(track.meshId).indices;
      const positions=track.positions.map(frame=>{
        if(!safe)return frame;
        const warped=warp(frame,w);
        if(!areasSafe(frame,warped,ids))safe=false;
        return warped;
      });
      return {...track,positions};
    })}));
    if(!safe)continue;
    const candidate={...scene,meshes,clips};
    const correspondence=character.correspondence?faceBindings(candidate,character.controls.detail):undefined;
    const marks=Object.fromEntries(Object.entries(landmarks).map(([key,p])=>[key,warp(p,w)]));
    const metrics={...metadata,afterPx,weight:w,maxDisplacementMm};
    character.scene=candidate;
    character.landmarks=marks;
    if(correspondence)character.correspondence=correspondence;
    character.denseFit={...metrics};
    return metrics;
  }
  throw Error("Dense portrait: no safe improving fit");
}

// Re-detect a rendered image, then measure in the original control's pixel
// scale. Never substitute the fitted mesh's predicted residual here.
export function heldOutPixels(baseline,target,render){
  requireFit(render.width===baseline.width&&render.height===baseline.height&&
    baseline.detector===target.detector&&render.detector===baseline.detector&&
    /^[a-f0-9]{64}$/.test(render.detector)&&render.image!==baseline.image&&render.image!==target.image,
    "mismatched observation");
  const a=correspondences(baseline,target),b=correspondences(render,target);
  const rms=pair=>Math.sqrt(pair.validation.reduce((sum,p)=>sum+p.u**2+p.v**2,0)/pair.validation.length)*a.scale/pair.scale;
  return {count:a.validation.length,before:rms(a),after:rms(b)};
}
