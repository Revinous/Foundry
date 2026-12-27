import {fitDetail,inspectSurfaces} from "./creative-spatial.mjs";
// Only mutate a private resolved native scene. The caller discards the entire
// copy on failure and compiles the composed result before admitting a bake.
import {samplePose} from "../../dist/index.js";

const check=(ok,msg)=>{if(!ok)throw Error("Workshop: "+msg)};
const finite=(n,min=-Infinity,max=Infinity)=>Number.isFinite(n)&&n>=min&&n<=max;
const vec=(v,min,max)=>Array.isArray(v)&&v.length===3&&v.every(x=>finite(x,min,max));
const unit=(v)=>finite(v,0,1);
const fixed=x=>+x.toPrecision(6);
const fields=(row,allowed)=>check(Object.keys(row).every(k=>allowed.includes(k)),"unexpected field");
const find=(rows,id)=>{
  const row=rows.find(x=>x.id===id);
  check(row,"unknown target");
  return row;
};
export const editGuide={
  fit:{op:"fit",id:"fresh-anchor",target:"existing node ID",near:[0,0,0],tolerance:.002,program:"Studio build program object"},
  fitting:"Issue fits last. Specify target mesh instance by node ID. Snap anchor to nearest triangle within tolerance in mesh-local metres. See inspection.surfaces for sample points and normals. Program uses mm relative to anchor, +Y aligned with face winding normal. Use fresh part and material IDs. Follows rigid parent. Excludes sampled meshes. Place program geometry at its own origin for actual contact.",
  coordinates:"Y up. All distances metres. Use actual target IDs from inspection. Edits to a mesh affect all its instances and follow clip samples. Material edits affect all uses of the material.",
  material:{op:"material",id:"material ID",baseColor:[.25,.18,.1],roughness:.42,metallic:.3},
  finish:"Include any subset of these three finish fields, linear RGB and fractions 0..1.",
  sculpt:{op:"sculpt",id:"mesh ID",center:[0,0,0],radius:.01,delta:[.001,0,0]},
  brush:"Mesh local rest space. Smooth radial displacement, length of delta at most half radius. Must touch vertices.",
  reshape:{op:"reshape",id:"mesh ID",pivot:[0,0,0],scale:[1,.99,1],offset:[0,0,0]},
  transform:"Mesh local scaling around pivot then offset. Positive scale only. Pivot and offset default to zero.",
  waves:{op:"waves",id:"sampled water mesh ID",retain:.15,layers:[{heading:27,wavelength:2.5,amplitude:.002,phase:1}]},
  spectrum:"Scale original sampled water heights by retain 0..1. Add optional directional waves in layers (can be empty). Heading degrees from +X to +Z, phase radians. Use long wavelengths on coarse meshes. Only affects oscillating vertices."
};

function bounds(p) {
  const b=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
  for(let i=0;i<p.length;i++) {
    const j=i%3;
    b[j]=Math.min(b[j],p[i]); b[j+3]=Math.max(b[j+3],p[i]);
  }
  return b;
}

export function inspectCreative(scene,world){
  const pose=samplePose(scene,null,0);
  const b=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
  const local=new Map(scene.meshes.map(m=>[m.id,bounds(m.positions)]));
  const groups=new Map();
  const animated=new Set(),sampled=new Set();
  for(const clip of scene.clips){
    for(const track of [...clip.tracks,...(clip.motion?.joints??[])])animated.add(track.nodeId);
    for(const sample of clip.meshSamples??[])sampled.add(sample.meshId);
  }
  for(const [i,n] of scene.nodes.entries()){
    if(!n.meshId)continue;
    const m=pose.nodes[i].worldMatrix,box=local.get(n.meshId);
    for(let j=0;j<3;j++){
      let lo=m[12+j],hi=lo;
      for(let k=0;k<3;k++){
        const a=m[j+4*k]*box[k],v=m[j+4*k]*box[k+3];
        lo+=Math.min(a,v); hi+=Math.max(a,v);
      }
      b[j]=Math.min(b[j],lo); b[j+3]=Math.max(b[j+3],hi);
    }
    const key=JSON.stringify([n.meshId,n.materialId]);
    if(!groups.has(key))groups.set(key,[n.id,n.parentId,n.meshId,n.materialId,box.map(fixed),m.slice(12,15).map(fixed),0,animated.has(n.id),sampled.has(n.meshId)]);
    groups.get(key)[6]++;
  }
  check(b.every(Number.isFinite),"empty bounds");
  return {surfaces:inspectSurfaces(scene,pose,sampled),units:"m Y up. Bounds minXYZ,maxXYZ",bounds:b.map(fixed),
    columns:"representative node ID, parent, mesh ID, material ID, mesh-local rest bounds, world rest origin, instances, node animated, mesh sampled",
    nodes:[...groups.values()],materials:scene.materials.map(m=>[m.id,m.baseColor,m.roughness,m.metallic]),
    finishColumns:"id, linear RGB, roughness, metallic",clips:scene.clips.map(c=>[c.id,c.durationMs]),
    water:scene.nodes.filter(n=>world.water?.includes(n.materialId)&&sampled.has(n.meshId)).map(n=>n.meshId)};
}

function waves(scene,world,mesh,frames,cmd){
  fields(cmd,["op","id","retain","layers"]);
  check(scene.nodes.some(n=>n.meshId===mesh.id&&world.water?.includes(n.materialId))&&frames.length,"expected sampled water");
  check(unit(cmd.retain)&&Array.isArray(cmd.layers)&&cmd.layers.length<=32,"invalid spectrum");
  const layers=cmd.layers.map(l=>{
    fields(l,["heading","wavelength","amplitude","phase"]);
    check(finite(l.heading,-360,360)&&finite(l.wavelength,.001)&&finite(l.amplitude,0,l.wavelength*.1)&&finite(l.phase),"invalid wave layer");
    const a=l.heading*Math.PI/180,k=2*Math.PI/l.wavelength;
    return [Math.cos(a)*k,Math.sin(a)*k,Math.sqrt(9.81*k),l.amplitude,l.phase];
  });
  let changed=false;
  for(const sample of frames){
    const rest=mesh.positions;
    for(let i=1;i<rest.length;i+=3){
      // Keep sides, bed and shoreline where the original driver held them still.
      if(!sample.positions.some(p=>p[i]!==rest[i]))continue;
      for(const [j,p] of sample.positions.entries()){
        const t=sample.timesMs[j]/1000;
        let h=rest[i]+(p[i]-rest[i])*cmd.retain;
        for(const [x,z,w,a,phase] of layers)h+=a*Math.sin(rest[i-1]*x+rest[i+1]*z-w*t+phase);
        check(Number.isFinite(h),"invalid water height");
        if(h!==p[i])changed=true;
        p[i]=h;
      }
    }
  }
  check(changed,"no sampled water change");
}

export function applyEdit(scene,world,cmd){
  check(cmd&&typeof cmd==="object"&&typeof cmd.id==="string","expected command with id");
  if(cmd.op==="fit")return fitDetail(scene,world,cmd);
  if(cmd.op==="material"){
    fields(cmd,["op","id","baseColor","roughness","metallic"]);
    const m=find(scene.materials,cmd.id);
    check(Object.keys(cmd).length>2,"empty material change");
    for(const k of ["baseColor","roughness","metallic"])if(Object.hasOwn(cmd,k)){
      check(k==="baseColor"?vec(cmd[k],0,1):unit(cmd[k]),"invalid "+k);
      m[k]=k==="baseColor"?[...cmd[k]]:cmd[k];
    }
    return;
  }
  const mesh=find(scene.meshes,cmd.id);
  const frames=scene.clips.flatMap(c=>c.meshSamples??[]).filter(f=>f.meshId===mesh.id);
  if(cmd.op==="waves")return waves(scene,world,mesh,frames,cmd);
  const p=mesh.positions,n=mesh.normals;
  const sculpt=cmd.op==="sculpt";
  const {scale,pivot=[0,0,0],offset=[0,0,0],center,radius,delta}=cmd;
  if(sculpt){
    fields(cmd,["op","id","center","radius","delta"]);
    check(vec(center)&&finite(radius,Number.EPSILON)&&vec(delta)&&Math.hypot(...delta)<=radius*.5,"invalid brush");
  }else{
    fields(cmd,["op","id","scale","pivot","offset"]);
    check(cmd.op==="reshape"&&vec(scale,Number.EPSILON)&&vec(pivot)&&vec(offset),"invalid reshape");
  }
  let changed=false;
  for(let i=0;i<p.length;i+=3){
    let weight,gradient;
    if(sculpt){
      const x=(p[i]-center[0])/radius,y=(p[i+1]-center[1])/radius,z=(p[i+2]-center[2])/radius;
      const f=1-x*x-y*y-z*z;
      if(f<=0)continue;
      weight=f*f;
      gradient=[x,y,z].map(v=>-4*f*v/radius);
    }
    for(let j=0;j<3;j++){
      const k=i+j;
      const transform=v=>sculpt?v+weight*delta[j]:(v-pivot[j])*scale[j]+pivot[j]+offset[j];
      const next=transform(p[k]);
      check(Number.isFinite(next),"invalid coordinate");
      if(next!==p[k])changed=true;
      p[k]=next;
      for(const frame of frames)for(const sample of frame.positions)sample[k]=transform(sample[k]);
    }
    if(n){
      // Inverse transpose of the brush Jacobian I + delta * gradient^T.
      const normal=n.slice(i,i+3);
      const dot=v=>v[0]*delta[0]+v[1]*delta[1]+v[2]*delta[2];
      const factor=sculpt?dot(normal)/(1+dot(gradient)):0;
      const v=normal.map((x,j)=>sculpt?x-factor*gradient[j]:x/scale[j]);
      const length=Math.hypot(...v);
      check(finite(length,Number.EPSILON),"invalid normal");
      for(let j=0;j<3;j++)n[i+j]=v[j]/length;
    }
  }
  check(changed,"no vertices moved");
}
