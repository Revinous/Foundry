// Bind-pose adapter for Google's Apache-2.0 GNM Head v4.0. Model data stays
// outside the package. Only the verified, little-endian NPZ is decoded.
import {createHash} from "node:crypto";
import {unzipSync} from "three/addons/libs/fflate.module.js";
import {withNormals,fitPortrait,correspondences,intersections} from "./dense-fit.mjs";
import {animateHead,skinHead} from "./gnm-performance.mjs";
import {exportHeadClip,reopenHeadClip} from "./gnm-clip.mjs";

export const gnmSha="89bfb586614cf9baf7afbbe552877d6e96ea9d1877117fb8d01ebca0b0a2fc44";
const V=17821, ids=["face","rightEye","leftEye","upperTeeth","lowerTeeth","tongue"];
const groupIndices=[0,14,15,11,12,8]; // Foundry names eyes by screen side
const sha=b=>createHash("sha256").update(b).digest("hex");
const hash=o=>sha(JSON.stringify(o));
function unpack(bytes,...names){
  const arrays=unzipSync(bytes,{filter:f=>names.includes(f.name.slice(0,-4))});
  return (name,shape,int=false)=>{
    const b=arrays[name+".npy"], start=10+b[8]+256*b[9];
    const meta=new TextDecoder().decode(b.subarray(10,start));
    const dtype=int?"<i4":"<f4";
    if(!meta.includes("'shape': ("+shape.join(", ")+")")||!meta.includes("'descr': '"+dtype+"'")||
      !meta.includes("'fortran_order': False")||b.length!==start+4*shape.reduce((a,b)=>a*b))
      throw Error("Unsupported GNM array "+name);
    return new (int?Int32Array:Float32Array)(b.buffer,b.byteOffset+start);
  };
}
function coefficients(a,n){
  if(!Array.isArray(a)||a.length>n)throw Error("Invalid GNM coefficient array");
  return Array.from(a,x=>{
    if(!Number.isFinite(x))throw Error("Invalid GNM coefficient");
    return x;
  });
}
function add(dst,basis,weights){
  weights.forEach((w,i)=>{
    if(w)for(let j=0;j<dst.length;j++)dst[j]+=w*basis[i*dst.length+j];
  });
}
export function openGNM(input){
  if(!(input instanceof Uint8Array)||sha(input)!==gnmSha)throw Error("Expected pinned GNM v4.0 Head");
  const bytes=Uint8Array.from(input);
  const data=unpack(bytes,"template_vertex_positions","template_joint_positions","triangles","vertex_groups");
  const template=data("template_vertex_positions",[V,3]),rest=data("template_joint_positions",[4,3]);
  const tri=data("triangles",[35324,3],true),groups=data("vertex_groups",[46,V]);
  const parts=ids.map(id=>({id,vertices:[],indices:[]}));
  const remap=new Int32Array(V),owner=new Int32Array(V);
  for(let i=0;i<V;i++){
    const k=groupIndices.findIndex(g=>groups[g*V+i]>.5);
    owner[i]=k;remap[i]=parts[k].vertices.push(i)-1;
  }
  for(const i of tri)parts[owner[i]].indices.push(remap[i]);
  let shape,joints,expressions;
  function bases(){
    if(!shape){
      const a=unpack(bytes,"vertex_identity_basis","joint_identity_basis");
      shape=a("vertex_identity_basis",[253,V,3]);
      joints=a("joint_identity_basis",[253,4,3]);
    }
    return {shape,joints};
  }
  let rig;
  function evaluate(direction={},pose,restOffset){
    if(!direction||typeof direction!=="object"||Array.isArray(direction)||
       Object.keys(direction).some(k=>!["identity","expression"].includes(k)))throw Error("Invalid GNM direction");
    const identity=coefficients(direction.identity??[],253);
    const expression=coefficients(direction.expression??[],383);
    const v=Float64Array.from(template),j=Float64Array.from(rest);
    if(identity.some(Boolean)){bases();add(v,shape,identity);add(j,joints,identity);}
    if(expression.some(Boolean)){
      expressions??=unpack(bytes,"expression_basis")("expression_basis",[383,V,3]);
      add(v,expressions,expression);
    }
    const center=[0,1,2].map(k=>(j[6+k]+j[9+k])/2),eyeSpacing=.063;
    const scale=pose?.frame==="provider"?1:eyeSpacing/(j[6]-j[9]);
    if(!(scale>0&&Number.isFinite(scale)))throw Error("Invalid GNM registration");
    const point=(a,i)=>pose?.frame==="provider"?Array.from(a.slice(i*3,i*3+3)):center.map((c,k)=>(a[i*3+k]-c)*scale+(k===2?.06325:0));
    if(pose){
      if(restOffset)for(let i=0;i<v.length;i++)v[i]+=restOffset[i]/scale;
      if(!rig){
        const a=unpack(bytes,"skinning_weights","pose_correctives_regressor");
        rig={weights:a("skinning_weights",[4,V]),correctives:a("pose_correctives_regressor",[36,V*3])};
      }
      skinHead(v,j,pose,rig);
    }
    const meshes=parts.map(({id,vertices,indices})=>{
      const positions=vertices.flatMap(i=>point(v,i));
      if(!positions.every(x=>Number.isFinite(Math.fround(x))))throw Error("Invalid GNM deformation");
      return withNormals({id,indices:indices.slice()},positions);
    });
    const nodes=ids.map(id=>({id,meshId:id,parentId:null,materialId:"clay",
      transform:{translation:[0,0,0],scale:[1,1,1],rotation:[0,0,0,1],pivot:[0,0,0]}}));
    return {recipe:{provider:"google-gnm-head-v4.0",sha256:gnmSha,identity,expression,eyeSpacing,
      license:"Apache-2.0",source:"https://huggingface.co/google/gnm-v4/tree/main/v4_0"},
      scene:{version:1,units:"m",up:"Y",meshes,nodes,clips:[],
        materials:[{id:"clay",baseColor:[.54,.48,.42],roughness:.86,metallic:0}]},
      landmarks:{leftGlobe:point(j,3),rightGlobe:point(j,2)}};
  }
  function fit(direction,{source,target,weight=1}){
    if(source.width!==720||source.height!==800||source.detector!==target.detector||
      ![source.image,target.image,source.detector].every(x=>/^[a-f0-9]{64}$/.test(x))||source.image===target.image)
      throw Error("Expected matched GNM landmark observations");
    const c=build(direction);
    fitPortrait(c,{source,target,weight});
    c.recipe.registration={source:hash(source),target:hash(target),weight};
    return c;
  }
  function reopen(recipe,pair){
    if(recipe?.sha256!==gnmSha||recipe.provider!=="google-gnm-head-v4.0")throw Error("Stale GNM recipe");
    const direction={identity:recipe.identity,expression:recipe.expression},r=recipe.registration;
    if(r&&(!pair||hash(pair.source)!==r.source||hash(pair.target)!==r.target))throw Error("Stale GNM observations");
    const c=r?fit(direction,{...pair,weight:r.weight}):build(direction);
    if(hash(recipe)!==hash(c.recipe))throw Error("Changed GNM recipe");
    return c;
  }
  // Estimate identity in the bind pose. Use only training points and the
  // derivative of perspective projection including eye-centred scaling.
  // No learned 2D detector depth is taken as a measurement.
  function estimateIdentity({source,target}){
    if(source.width!==720||source.height!==800||source.detector!==target.detector||
        ![source.image,target.image,source.detector].every(v=>/^[a-f0-9]{64}$/.test(v))||
        source.image===target.image)throw Error("Unmatched GNM input");
    const face=build().scene.meshes[0],f=400/Math.tan(19*Math.PI/360);
    const {train}=correspondences(source,target);
    const hits=intersections(face,train,360,400,f);
    if(hits.length<.7*train.length)throw Error("Insufficient GNM skin coverage");
    const n=170,span=rest[6]-rest[9],scale=.063/span;
    bases();
    const matrix=Array.from({length:n},()=>new Float64Array(n));
    const rhs=new Float64Array(n);
    for(const {i,j,k,a,b,u,v} of hits){
      const rows=[new Float64Array(n),new Float64Array(n)];
      for(const [id,w] of [[i,a],[j,b],[k,1-a-b]]){
        const pos=face.positions,t=3*id,depth=.97-pos[t+2],vertex=parts[0].vertices[id];
        for(let m=0;m<n;m++){
          const l=m*12,offset=3*(m*V+vertex),rel=(joints[l+6]-joints[l+9])/span;
          const delta=h=>scale*(shape[offset+h]-(joints[l+6+h]+joints[l+9+h])/2)
            -rel*(pos[t+h]-(h===2?.06325:0));
          const dz=delta(2)/depth;
          rows[0][m]+=w*f/depth*(delta(0)+pos[t]*dz);
          rows[1][m]-=w*f/depth*(delta(1)+(pos[t+1]+.024)*dz);
        }
      }
      for(const [h,row] of rows.entries()){
        for(let m=0;m<n;m++){
          rhs[m]+=row[m]*(h?v:u);
          for(let l=0;l<=m;l++)matrix[m][l]+=row[m]*row[l];
        }
      }
    }
    // Isotropic unit coefficient prior, 1 mm image-plane observation noise.
    const penalty=(f*.001/(.97-.06325))**2;
    for(let i=0;i<n;i++){
      matrix[i][i]+=penalty;
      for(let j=0;j<=i;j++){
        let x=matrix[i][j];
        for(let k=0;k<j;k++)x-=matrix[i][k]*matrix[j][k];
        matrix[i][j]=i===j?Math.sqrt(x):x/matrix[j][j];
      }
      for(let k=0;k<i;k++)rhs[i]-=matrix[i][k]*rhs[k];
      rhs[i]/=matrix[i][i];
    }
    for(let i=n-1;i>=0;i--){
      for(let j=i+1;j<n;j++)rhs[i]-=matrix[j][i]*rhs[j];
      rhs[i]/=matrix[i][i];
    }
    const identity=Array.from(rhs);
    if(!identity.every(Number.isFinite))throw Error("Unstable identity fit");
    // One view poorly constrains ears and depth. Shrink the entire estimated
    // vector to the typical prior radius and published component range.
    // Authored coefficients remain independent of this fitting prior.
    const factor=Math.max(1,Math.hypot(...identity)/Math.sqrt(n),...identity.map(x=>Math.abs(x)/3));
    return {identity:identity.map(x=>x/factor)};
  }
  const build=direction=>evaluate(direction);
  let corners;
  function cornerUV(){
    if(!corners){
      const raw=unpack(bytes,"triangle_uvs")("triangle_uvs",[35324,3,2]);
      corners=Object.fromEntries(ids.map(id=>[id,[]]));
      for(const [i,v] of tri.entries())corners[ids[owner[v]]].push(raw[2*i],raw[2*i+1]);
    }
    return corners;
  }
  function motionTools(offset,binding){
    function performance(track,timeMs){
      if(binding&&(track.frame!=="canonical"||hash(track.identity??[])!==binding.identity))
        throw Error("Registered animation requires the original identity and canonical frame");
      const pose=animateHead(track,timeMs,(direction,pose)=>evaluate(direction,pose,offset),parts,groups,V,gnmSha);
      if(binding){
        pose.registration=binding.revision;
        pose.revision=hash([pose.revision,binding.revision]);
      }
      return pose;
    }
    const exportPerformance=(track,options)=>exportHeadClip(performance,track,options,cornerUV());
    const reopenPerformance=(bytes,revision)=>reopenHeadClip(exportPerformance,bytes,revision);
    return {performance,exportPerformance,reopenPerformance};
  }
  // Fit once in rest space. Carry only the displacement through skinning.
  // The optional private registration is recovered separately on reopen.
  function registerPerformance(recipe,pair){
    if(!recipe?.registration)throw Error("Missing GNM registration");
    const fitted=reopen(recipe,pair);
    const original=build({identity:recipe.identity,expression:recipe.expression});
    const offset=new Float64Array(V*3);
    for(const [i,part] of parts.entries()){
      const a=fitted.scene.meshes[i].positions,b=original.scene.meshes[i].positions;
      for(const [j,v] of part.vertices.entries())
        for(let k=0;k<3;k++)offset[3*v+k]=a[3*j+k]-b[3*j+k];
    }
    return motionTools(offset,{identity:hash(recipe.identity),revision:hash(recipe)});
  }
  return {build,estimateIdentity,fit,reopen,registerPerformance,...motionTools()};
}
