import {createHash} from "node:crypto";
import {validateScene} from "../../dist/scene.js";
import {Writer,unpack} from "../../dist/glb-binary.js";
import {encodeLayers} from "../../dist/material-layers.js";

// Workbench swatches are artist-editable linear RGB, not measured reflectance.
// The provider supplies masks and shape, not the subject's real pigmentation.
const swatches={
 skin:[[.45,.245,.16],.57],upperLip:[[.32,.098,.073],.45],lowerLip:[[.39,.127,.096],.37],
 mouth:[[.078,.013,.016],.48],tongue:[[.41,.105,.12],.36],
 gums:[[.36,.118,.109],.39],teeth:[[.77,.686,.54],.29],
 sclera:[[.72,.671,.608],.39],iris:[[.093,.141,.105],.42],pupil:[[.002,.002,.003],.43],
 eyeShell:[[1,1,1],.055,{transmission:1,clearcoat:1,clearcoatRoughness:.05,opacity:.18}]
};
const permit=(o,fields)=>{
 if(!o||Object.getPrototypeOf(o)!==Object.prototype||Object.keys(o).some(k=>!fields.includes(k)))
   throw Error("Unrecognized performance field");
};
function palette(changes){
 permit(changes,Object.keys(swatches));
 return Object.entries(swatches).map(([id,[color,roughness,extra]])=>{
  const delta=Object.hasOwn(changes,id)?changes[id]:{};
  permit(delta,["baseColor","roughness","metallic","clearcoat","clearcoatRoughness","transmission","opacity"]);
  return {id,baseColor:color.slice(),roughness,metallic:0,...extra,...structuredClone(delta)};
 });
}
// Boundaries overlap. Own a triangle exactly once, preferring an entire
// three-vertex region over two votes. Never average split seam normals.
const areas={
 face:["upperLip","lowerLip","mouth"],leftEye:["eyeShell","pupil","iris","sclera"],
 rightEye:["eyeShell","pupil","iris","sclera"],upperTeeth:["teeth","gums"],lowerTeeth:["teeth","gums"],tongue:["tongue"]
};
function partition(mesh,regions,corners){
 if(corners?.length!==mesh.indices.length*2)throw Error("Missing provider UVs");
 const masks=areas[mesh.id].map(key=>[key,new Set(regions[key][mesh.id])]);
 if(masks.some(([,set])=>!set.size))throw Error("Missing GNM material region");
 const groups=new Map();
 for(let i=0;i<mesh.indices.length;i+=3){
  const tri=mesh.indices.slice(i,i+3);
  // A half-covered lip quad would cut a sawtooth edge down the vermilion.
  // The provider's lip and iris boundaries include the entire boundary ring.
  let highest=mesh.id==="face"?2:0,winner=mesh.id==="face"?"skin":null;
  for(const [key,set] of masks){
   const votes=+set.has(tri[0]) + +set.has(tri[1]) + +set.has(tri[2]);
   if(votes>highest){winner=key;highest=votes}
  }
  if(!winner)throw Error("Uncovered GNM triangle");
  if(!groups.has(winner))groups.set(winner,{id:mesh.id+"."+winner,source:mesh.id,material:winner,
    indices:[],remap:new Map(),vertices:[],uv:[]});
  const g=groups.get(winner);
  for(const [k,j] of tri.entries()){
   const u=corners[2*(i+k)],v=corners[2*(i+k)+1];
   const key=j+"/"+u+"/"+v;
   if(!g.remap.has(key)){
    g.remap.set(key,g.remap.size);g.vertices.push(j);g.uv.push(u,1-v);
   }
   g.indices.push(g.remap.get(key));
  }
 }
 if(masks.some(([key])=>!groups.has(key)))throw Error("Empty GNM region");
 return Array.from(groups.values(),({remap,...rest})=>rest);
}
const flat=(p,list)=>list.flatMap(i=>[p[3*i],p[3*i+1],p[3*i+2]]);
const sha=b=>createHash("sha256").update(b).digest("hex");

export function exportHeadClip(sample,track,options={},corners){
 permit(options,["materials","timesMs"]);
 permit(track,["frame","keys","identity","sha256"]);
 const start=sample(track,0);
 for(const key of track.keys)permit(key,["ms","expression","rotations","translation"]);
 const durationMs=track.keys.at(-1).ms;
 if(!durationMs)throw Error("At least two GNM keys required");
 const {materials={},timesMs=[]}=options;
 if(!Array.isArray(timesMs)||!Array.from(timesMs).every(t=>Number.isFinite(t)&&t>=0&&t<=durationMs))throw Error("Invalid sample times");
 const times=[...new Set([...track.keys.map(k=>k.ms),...timesMs])].sort((a,b)=>a-b);
 const scene={...start.scene,nodes:[],materials:palette(materials),meshes:[]};
 const clip={id:"head",durationMs,loop:false,tracks:[],meshSamples:[]};
 const groups=start.scene.meshes.flatMap(m=>partition(m,start.regions,corners[m.id]));
 const parent=new Map(start.scene.nodes.map(n=>[n.id,n]));
 const normals=[];
 for(const [i,group] of groups.entries()){
  const {id,source,material,indices}=group;
  scene.nodes.push({...structuredClone(parent.get(source)),id,meshId:id,materialId:material});
  scene.meshes.push({id,positions:[],normals:[],indices,uv:group.uv});
  clip.meshSamples.push({meshId:id,timesMs:times,positions:[]});
  normals[i]=[];
 }
 for(const ms of times){
  const current=ms===0?start:sample(track,ms);
  const parts=new Map(current.scene.meshes.map(m=>[m.id,m]));
  for(const [i,g] of groups.entries()){
   const m=parts.get(g.source);
   const positions=flat(m.positions,g.vertices),n=flat(m.normals,g.vertices);
   clip.meshSamples[i].positions.push(positions);
   normals[i].push(n);
   if(ms===0)Object.assign(scene.meshes[i],{positions:positions.slice(),normals:n.slice()});
  }
 }
 scene.clips=[clip];
 validateScene(scene);
 const recipe=structuredClone({version:1,track,materials,timesMs:times});
 if(start.registration)recipe.registration=start.registration;
 const report=[];
 const glb=encode(scene,recipe,normals,report);
 return {scene,glb,recipe,revision:sha(glb),groups,report,scaleBasis:start.scaleBasis};
}

// A standard glTF consumer can play the linear interpolation of baked shapes.
// Exact author keys live in extras so the optional provider can retime and rebake.
function encode(scene,recipe,normals,report){
 const writer=new Writer(report),used=new Set(),clip=scene.clips[0];
 const materials=scene.materials.map(m=>({
  name:m.id,pbrMetallicRoughness:{baseColorFactor:[...m.baseColor,m.opacity??1],metallicFactor:m.metallic,roughnessFactor:m.roughness},
  alphaMode:m.opacity<1?"BLEND":"OPAQUE",extensions:encodeLayers(m,used)
 }));
 const nodes=scene.nodes.map((n,mesh)=>({name:n.id,mesh}));
 const meshes=scene.meshes.map((m,i)=>{
  const material=materials.findIndex(k=>k.name===scene.nodes[i].materialId);
  const write=(arr,kind)=>writer.write(arr,3,m.id,kind);
  const attributes={POSITION:write(m.positions,"position"),NORMAL:write(m.normals,"attribute"),
    TEXCOORD_0:writer.write(m.uv,2,m.id,"attribute")};
  const targets=clip.meshSamples[i].positions.slice(1).map((p,k)=>({
    POSITION:write(p.map((v,j)=>v-m.positions[j]),"position"),
    NORMAL:write(normals[i][k+1].map((v,j)=>v-m.normals[j]),"attribute")
  }));
  return {name:m.id,weights:targets.map(()=>0),primitives:[{attributes,material,indices:writer.write(m.indices,1,m.id,"index"),targets}]};
 });
 const times=recipe.timesMs;
 const input=writer.write(times.map(ms=>ms/1000),1,"head.time","time");
 const output=writer.write(times.flatMap((_,i)=>Array.from({length:times.length-1},(_,k)=>i===k+1?1:0)),1,"head.weights","key");
 const channels=nodes.map((_,node)=>({sampler:0,target:{node,path:"weights"}}));
 const doc={asset:{version:"2.0",generator:"Foundry GNM Head v4",extras:{foundryHead:recipe}},
   scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],materials,nodes,meshes,
   animations:[{name:clip.id,samplers:[{input,output,interpolation:"LINEAR"}],channels}]};
 if(used.size)doc.extensionsUsed=[...used];
 return writer.finish(doc);
}

export function reopenHeadClip(bake,bytes,expected){
 if(!(bytes instanceof Uint8Array)||sha(bytes)!==expected)throw Error("Stale GNM clip");
 const recipe=unpack(bytes).data.asset?.extras?.foundryHead;
 if(recipe?.version!==1)throw Error("Missing editable GNM source");
 const result=bake(recipe.track,{materials:recipe.materials,timesMs:recipe.timesMs});
 if(result.revision!==expected)throw Error("Changed GNM playback");
 return result;
}
