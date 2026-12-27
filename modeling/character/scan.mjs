// Local, already decoded capture. No file lookup, URLs, scripts or scene graph from a model.
import {createHash} from "node:crypto";
import {validateScene} from "../../dist/index.js";
import {inspectTopology} from "../../dist/geometry.js";
import {transform} from "./performance.mjs";

export const captureDigest=bytes=>createHash("sha256").update(bytes).digest("hex");
const requireValue=(value,label)=>{if(!value)throw Error("Invalid portrait capture "+label);};
const inRange=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;

// The caller pins this digest from its approved capture, never from a proposed edit.
// Geometry is already in metres. Maps share top-origin UVs. Specular intensity
// guides the lobe width, not an absolute measurement of surface roughness.
export function capturePortrait(bytes,approvedDigest,options={}){
  requireValue(bytes instanceof Uint8Array&&bytes.length<=64*1024**2&&
    captureDigest(bytes)===approvedDigest,"binding");
  const {mesh,baseColorPng,spec,height}=JSON.parse(new TextDecoder().decode(bytes));
  const {roughness=.52,reliefMm=.36,specContrast=.5,skinTransport=.42,
    scatter=1.12,skinSample="Skin2"}=options;
  requireValue(Object.keys(options).every(k=>["roughness","reliefMm","specContrast","skinTransport","scatter","skinSample"].includes(k))
    &&inRange(roughness,.1,.95)&&inRange(reliefMm,0,2)&&inRange(specContrast,0,1)
    &&inRange(skinTransport,0,1)&&inRange(scatter,.1,4)&&["Skin1","Skin2"].includes(skinSample),"response");
  const id="skin";
  const scene={version:1,units:"m",up:"Y",clips:[],meshes:[mesh],
    nodes:[{id:"portrait",transform:transform(),meshId:mesh.id,materialId:id,parentId:null}],
    materials:[{id,baseColor:[1,1,1],metallic:0,roughness,baseColorPng}]};
  validateScene(scene);
  requireValue(mesh.uv?.length&&mesh.uv.every(x=>inRange(x,0,1))&&mesh.normals?.length&&
    baseColorPng?.length,"registration");
  const topology=inspectTopology(mesh);
  requireValue(!topology.degenerateFaces&&!topology.nonManifoldEdges&&!topology.boundaryEdges&&!topology.inconsistentEdges,"topology");
  for(const map of [spec,height])requireValue(Array.isArray(map)&&map.length===512*512&&
    map.every(x=>Number.isInteger(x)&&inRange(x,0,255)),"map");
  const response=values=>({width:512,height:512,values});
  const world={skin:{[id]:scatter}};
  if(skinTransport)world.skinOptics={[id]:{sample:skinSample,weight:skinTransport}};
  if(reliefMm)world.relief={[id]:{scale:reliefMm*.001,cycles:1,seed:0,response:response(height)}};
  if(specContrast)world.roughnessMap={[id]:{strength:.001,cycles:1,seed:0,
    response:response(spec.map(x=>Math.round(128+(96-x)*specContrast*.65)))}};
  return {scene,world,topology};
}
