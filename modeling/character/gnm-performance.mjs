import {Matrix4,Quaternion,Vector3} from "three";
import {stamp} from "./anatomy-master.mjs";

// Four local axis-angle vectors, radians, in the pinned GNM joint order.
// The human model has no separate jaw bone. Mouth motion lives in its basis.
const parents=[-1,0,1,1];
const vec=(v,i)=>new Vector3().fromArray(v,3*i);
const rotation=(a,i)=>{
  const v=vec(a,i),angle=v.length();
  return new Quaternion().setFromAxisAngle(v.normalize(),angle);
};
export function skinHead(v,j,pose,{weights,correctives}){
  const transforms=[],count=v.length/3;
  for(const [i,parent] of parents.entries()){
    const local=new Matrix4().makeRotationFromQuaternion(pose.rotations[i]);
    for(let row=0;row<3;row++)for(let col=0;col<3;col++){
      const w=local.elements[4*col+row]-(row===col?1:0);
      if(w)for(let k=0,offset=(9*i+3*row+col)*v.length;k<v.length;k++)v[k]+=w*correctives[offset+k];
    }
    local.setPosition(parent<0?vec(j,i).add(vec(pose.translation,0)):vec(j,i).sub(vec(j,parent)));
    transforms.push(parent<0?local:local.premultiply(transforms[parent]));
  }
  for(const [i,matrix] of transforms.entries()){
    const p=vec(j,i);
    new Vector3().setFromMatrixPosition(matrix).toArray(j,3*i);
    matrix.multiply(new Matrix4().makeTranslation(-p.x,-p.y,-p.z));
  }
  const tmp=new Vector3(),out=new Vector3();
  for(let i=0;i<count;i++){
    out.set(0,0,0);
    for(let k=0;k<4;k++){
      const w=weights[k*count+i];
      if(w)out.addScaledVector(tmp.fromArray(v,3*i).applyMatrix4(transforms[k]),w);
    }
    out.toArray(v,3*i);
  }
}
const channels=(values,n)=>{
  if(!Array.isArray(values)||values.length!==n||!Array.from(values).every(Number.isFinite))throw Error("Invalid GNM key");
  return values;
};
export function animateHead(track,timeMs,evaluate,parts,groups,count,sha){
  const {keys,identity=[],frame}=track;
  if(track.sha256!==sha||!["provider","canonical"].includes(frame)||!Array.isArray(keys)||!keys.length||
    !Number.isFinite(timeMs)||timeMs<0||timeMs>keys.at(-1).ms||keys[0].ms!==0)throw Error("Invalid GNM performance");
  keys.forEach((key,i)=>{
    if(!Number.isSafeInteger(key.ms)||(i&&key.ms<=keys[i-1].ms))throw Error("Unordered GNM keys");
    channels(key.rotations,12);channels(key.translation,3);
    if(!Array.isArray(key.expression)||key.expression.length>383)throw Error("Invalid GNM expression");
    channels(key.expression,key.expression.length);
  });
  const b=keys.findIndex(k=>k.ms>=timeMs),right=keys[b],left=keys[Math.max(0,b-1)];
  const u=b?(timeMs-left.ms)/(right.ms-left.ms):0;
  const interpolate=(field,n)=>Array.from({length:n},(_,i)=>(left[field][i]??0)*(1-u)+(right[field][i]??0)*u);
  const rotations=parents.map((_,i)=>rotation(left.rotations,i).slerp(rotation(right.rotations,i),u));
  const posed=evaluate({identity,expression:interpolate("expression",383)},
    {frame,rotations,translation:interpolate("translation",3)});
  const {scene}=posed;
  scene.materials=parts.map(({id},i)=>{
    scene.nodes[i].materialId=id;
    return {id,baseColor:[.5,.5,.5],roughness:.5,metallic:0};
  });
  // Keep local vertex masks, including overlapping regions, for surface editing.
  const regions={};
  for(const [name,g] of Object.entries({gums:9,teeth:10,tongue:8,sclera:19,iris:20,pupil:21,upperLip:5,lowerLip:6,mouth:7,eyeShell:18,ears:22})){
    regions[name]={};
    for(const {id,vertices} of parts){
      const local=vertices.flatMap((v,i)=>groups[g*count+v]>.5?[i]:[]);
      if(local.length)regions[name][id]=local;
    }
  }
  return {scene,landmarks:posed.landmarks,track:structuredClone(track),timeMs,regions,revision:stamp(track),
    scaleBasis:frame==="canonical"?"canonical-63mm":"provider-native"};
}
