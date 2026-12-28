// Optional Node provider. The host supplies converted local data on each open.
import {createHash} from "node:crypto";
import {areasSafe,withNormals} from "./dense-fit.mjs";

const coords=5023*3,count=9976*3,header=40;
const size=header+4*(coords*401+count);
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const notice=Object.freeze({
  name:"FLAME 2023 Open",
  owner:"Max-Planck-Gesellschaft zur Förderung der Wissenschaften e.V.",
  source:"https://flame.is.tue.mpg.de/modellicense.html",
  license:"https://creativecommons.org/licenses/by/4.0/",
  citation:"Li et al. (2017), Learning a model of facial shape and expression from 4D scans. https://doi.org/10.1145/3130800.3130813",
  changes:"Local conversion to float32 and evaluation of identity and expression coefficients."
});
function weights(values,max){
  if(!Array.isArray(values)||values.length>max)throw Error("Invalid head coefficient count");
  return Array.from(values,x=>{
    if(!Number.isFinite(x))throw Error("Non-finite head coefficient");
    return x;
  });
}
export function openHeadData(bytes,expectedSha256){
  if(!(bytes instanceof Uint8Array)||bytes.byteLength!==size||sha(bytes)!==expectedSha256)
    throw Error("Missing or changed head data");
  const data=Uint8Array.from(bytes),prefix=Buffer.from(data.buffer,0,header);
  if(prefix.toString("utf8",0,8)!=="FHEAD001")throw Error("Unsupported head data");
  const sourceSha256=prefix.toString("hex",8);
  const neutral=new Float32Array(data.buffer,header,coords);
  const indices=new Uint32Array(data.buffer,header+coords*4,count);
  const basis=new Float32Array(data.buffer,header+(coords+count)*4);
  if(!neutral.every(Number.isFinite)||!basis.every(Number.isFinite)||!indices.every(i=>i<5023))
    throw Error("Invalid head arrays");
  const identity={version:1,provider:"flame-2023-open",sourceSha256,dataSha256:expectedSha256};
  function build(direction={}){
    if(!direction||typeof direction!=="object"||Array.isArray(direction)||
        Object.keys(direction).some(k=>!["shape","expression"].includes(k)))throw Error("Unsupported head edit");
    const shape=weights(direction.shape===undefined?[]:direction.shape,300);
    const expression=weights(direction.expression===undefined?[]:direction.expression,100);
    const positions=Array.from(neutral);
    for(const [start,values] of [[0,shape],[300,expression]]){
      values.forEach((w,j)=>{
        if(!w)return;
        const base=(start+j)*coords;
        for(let i=0;i<coords;i++)positions[i]+=w*basis[base+i];
      });
    }
    if(!positions.every(v=>Number.isFinite(Math.fround(v)))||!areasSafe(neutral,positions,indices))
      throw Error("Invalid head geometry");
    const face=withNormals({id:"face",indices:Array.from(indices)},positions);
    const scene={version:1,units:"m",up:"Y",clips:[],meshes:[face],
      materials:[{id:"clay",baseColor:[.54,.48,.42],metallic:0,roughness:.86}],
      nodes:[{id:"head",parentId:null,meshId:"face",materialId:"clay",
        transform:{translation:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1],pivot:[0,0,0]}}]};
    return {scene,recipe:{...identity,shape,expression,notice:{...notice}}};
  }
  function reopen(recipe){
    if(!recipe||Object.entries(identity).some(([k,v])=>recipe[k]!==v)||
       !Array.isArray(recipe.shape)||!Array.isArray(recipe.expression))
      throw Error("Head recipe does not match installed data");
    return build({shape:recipe.shape,expression:recipe.expression});
  }
  return Object.freeze({build,reopen});
}
