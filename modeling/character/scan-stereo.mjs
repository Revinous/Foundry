import {Matrix3,Vector3,BufferGeometry,Float32BufferAttribute,Mesh,Raycaster,DoubleSide} from "three";
import {captureDigest} from "./scan.mjs";

const check=(ok,label)=>{if(!ok)throw Error("Invalid stereo "+label)};
const finite=(p,n)=>Array.isArray(p)&&p.length===n&&p.every(Number.isFinite);
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const vector=a=>new Vector3(...a);
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;

function calibrated(c){
  check([c.eye,c.right,c.down,c.forward].every(v=>finite(v,3))&&
    [c.width,c.height].every(v=>Number.isSafeInteger(v)&&v>1)&&
    [c.fx,c.fy].every(v=>Number.isFinite(v)&&v>0)&&[c.cx,c.cy].every(Number.isFinite),"camera");
  const [eye,right,down,forward]=[c.eye,c.right,c.down,c.forward].map(vector);
  check([right,down,forward].every(v=>Math.abs(v.length()-1)<1e-6)&&
    Math.abs(right.dot(down))<1e-6&&right.clone().cross(down).distanceTo(forward)<1e-6,"basis");
  return {eye,ray([x,y]){
    check(x>=0&&x<c.width&&y>=0&&y<c.height,"frame");
    return forward.clone().addScaledVector(right,(x-c.cx)/c.fx).addScaledVector(down,(y-c.cy)/c.fy).normalize();
  },project(p){
    const d=p.clone().sub(eye),z=d.dot(forward);
    check(z>0,"depth");
    return [c.cx+c.fx*d.dot(right)/z,c.cy+c.fy*d.dot(down)/z];
  }};
}

export const projectReference=(camera,point)=>calibrated(camera).project(vector(point));

// Least squares intersection of calibrated rays. Reserve one camera per
// correspondence, including its radiometric data, for validation only.
function intersect(fit){
  const matrix=new Matrix3().multiplyScalar(0),b=new Vector3();
  for(const {cam,ray} of fit){
    const {x,y,z}=ray;
    const m=new Matrix3().set(1-x*x,-x*y,-x*z,-y*x,1-y*y,-y*z,-z*x,-z*y,1-z*z);
    for(let k=0;k<9;k++)matrix.elements[k]+=m.elements[k];
    b.add(cam.eye.clone().applyMatrix3(m));
  }
  check(matrix.determinant()/fit.length**3>1e-6,"parallax");
  return b.applyMatrix3(matrix.invert());
}

// Paired samples are already black-level corrected, linear, and normalized
// to a common white reference. Gloss width is a separate fitted observation.
function response(obs){
  const {cross,parallel,width,root}=obs;
  check(finite(cross,3)&&finite(parallel,3)&&cross.every((v,i)=>unit(v)&&v<=.5&&
    unit(parallel[i])&&parallel[i]>=v&&parallel[i]<1)&&unit(width)&&width>.01&&
    typeof root==="boolean","polarization");
  return [...cross.map(v=>2*v),...parallel.map((v,i)=>v-cross[i]),width];
}

// A frame is an undistorted, interleaved 16-bit little-endian raster:
// linear cross RGB, parallel RGB, independently fitted lobe width,
// and a registered root mask. No paths or model-supplied sample values.
function frameSampler(c,frames){
  const image=frames?.get(c.frame);
  check(image instanceof Uint8Array&&image.byteLength===c.width*c.height*16&&
    captureDigest(image)===c.frame,"frame binding");
  const data=new DataView(image.buffer,image.byteOffset,image.byteLength);
  return ([x,y])=>{
    const offset=(Math.floor(y)*c.width+Math.floor(x))*16;
    const values=Array.from({length:8},(_,k)=>data.getUint16(offset+2*k,true)/65535);
    check(values[7]===0||values[7]===1,"root mask");
    return {cross:values.slice(0,3),parallel:values.slice(3,6),width:values[6],root:values[7]===1};
  };
}

export function solveViews(bytes,pin,master,mesh,rasters){
  check(bytes instanceof Uint8Array&&bytes.length<=32*1024**2&&captureDigest(bytes)===pin,"digest");
  const {source,kind,units,cameras,tracks}=JSON.parse(new TextDecoder().decode(bytes));
  check(hash(master)&&source===master&&units==="m"&&["fixture","projected","capture"].includes(kind),"lineage");
  check(Array.isArray(cameras)&&cameras.length>=3&&cameras.length<=64&&Array.isArray(tracks)&&
    tracks.length>0&&tracks.length<=50000,"coverage");
  const frames=new Set(),rig=cameras.map(c=>{
    check(hash(c.frame)&&!frames.has(c.frame),"duplicate frame");
    frames.add(c.frame);
    const cam=calibrated(c);
    if(kind==="capture")cam.sample=frameSampler(c,rasters);
    return cam;
  });
  for(let i=0;i<rig.length;i++)for(let j=0;j<i;j++)
    check(rig[i].eye.distanceTo(rig[j].eye)>1e-6,"duplicate camera");
  // The direct visibility test scales with both mesh and track count.
  check(tracks.reduce((s,t)=>s+(t.observations?.length??0),0)*mesh.indices.length/3<=2e8,"visibility workload");
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(mesh.positions,3));
  geometry.setIndex(mesh.indices);
  const surface=new Mesh(geometry),test=new Raycaster(),used=new Set();
  surface.material.side=DoubleSide;
  try{
    const samples=tracks.map(({vertex,observations})=>{
      check(Number.isSafeInteger(vertex)&&vertex>=0&&vertex*3<mesh.positions.length&&!used.has(vertex),"anchor");
      used.add(vertex);
      check(Array.isArray(observations)&&observations.length>=3&&observations.length<=rig.length,"observations");
      const views=new Set();
      const all=observations.map(o=>{
        check(Number.isInteger(o.view)&&rig[o.view]&&!views.has(o.view)&&finite(o.pixel,2),"view");
        views.add(o.view);
        const cam=rig[o.view];
        const ray=cam.ray(o.pixel);
        const value=cam.sample?cam.sample(o.pixel):o;
        return {cam,ray,pixel:o.pixel,data:kind==="projected"?null:response(value),root:value.root};
      });
      const fit=all.slice(0,-1),p=intersect(fit);
      const anchor=new Vector3().fromArray(mesh.positions,3*vertex);
      const normal=new Vector3().fromArray(mesh.normals,3*vertex).normalize();
      const delta=p.clone().sub(anchor);
      check(delta.length()<=.0015&&normal.lengthSq()>.99,"registration");
      const errors=all.map(({cam,ray,pixel})=>{
        const q=cam.project(p),err=Math.hypot(q[0]-pixel[0],q[1]-pixel[1]);
        check(err<=.75&&normal.dot(ray)<0,"reprojection");
        const direct=anchor.clone().sub(cam.eye);
        test.set(cam.eye,direct.clone().normalize());
        test.far=direct.length()-.00005;
        check(!test.intersectObject(surface,false).length,"occlusion");
        return err;
      });
      const drift=delta.clone().addScaledVector(normal,-normal.dot(delta));
      check(drift.length()<=.0003,"tangential mismatch");
      const result={vertex,point:p.toArray(),anchor:anchor.toArray(),offsetMm:1000*normal.dot(delta),
        fitMaxPx:Math.max(...errors.slice(0,-1)),heldPx:errors.at(-1)};
      if(kind==="projected")return result;
      const profile=fit[0].data.map((_,i)=>mean(fit.map(o=>o.data[i])));
      check(all.every(o=>o.data.every((v,i)=>Math.abs(v-profile[i])<=.08)&&o.root===fit[0].root),"inconsistent samples");
      return {...result,diffuse:profile.slice(0,3),specular:profile.slice(3,6),width:profile[6],root:fit[0].root};
    });
    return {source,pin,kind,samples};
  }finally{geometry.dispose();surface.material.dispose();}
}
