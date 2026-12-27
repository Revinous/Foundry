import {writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {createProduction} from "../dist/index.js";

export async function fixture({expanded=false,leaf=false,cutout=false,curves=false}={}){
  const mesh={id:"blade",positions:[-.38,-.5,0,.38,-.5,0,.19,.43,0,-.3,.29,0],
    uv:[0,1,1,1,1,0,0,0],indices:[0,1,2,0,2,3]};
  const meshes=[mesh];
  const nodes=Array.from({length:5},(_,i)=>{
    if(expanded && i) meshes.push({...mesh,id:"blade"+i});
    return {id:"copy"+i,parentId:null,meshId:expanded && i?"blade"+i:mesh.id,
      materialId:i===4?"red":"green",transform:{translation:[i-2,0,0],
        rotation:[0,0,Math.sin(i*.09),Math.cos(i*.09)],
        scale:i===3?(curves?[.9,.9,.9]:[.9,1,1]):[1,1,1],pivot:[0,0,0]}};
  });
  const scene={version:1,units:"m",up:"Y",nodes,meshes,materials:[
    {id:"green",baseColor:[.05,.76,.12],roughness:.65,metallic:0},
    {id:"red",baseColor:[.85,.06,.03],roughness:.5,metallic:0}],
    clips:[{id:"motion",durationMs:1000,loop:false,tracks:[
      {nodeId:"copy2",channel:"translation",interpolation:"linear",
        keys:[{timeMs:0,value:[0,0,0]},{timeMs:1000,value:[0,.8,0]}]},
      {nodeId:"copy0",channel:"visibility",interpolation:"step",
        keys:[{timeMs:0,value:true},{timeMs:500,value:false}]}
    ]}]};
  const studio=await createProduction(scene), cut=studio.start("motion",2);
  cut.shots[0].keys=[{frame:0,yaw:0,pitch:0,lens:44,distance:2.4,aim:[0,0,0],ease:"hold"}];
  const world={};
  if(curves)world.curves=Object.fromEntries(meshes.map(m=>[m.id,[
    [[-.1,-.45,0,.09],[.12,0,0,.07],[0,.39,0,.045]],
    [[.25,-.45,0,.06],[.28,.3,0,.045]]]]));
  if(leaf)world.leaf={green:.35};
  if(cutout)world.cutout={green:{width:4,height:2,values:[1,0,0,1,1,0,0,1]}};
  return {scene,text:studio.save(cut),world};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const {text,world}=await fixture(JSON.parse(process.argv[2]??"{}"));
  await writeFile("film.json",text,{flag:"wx"});
  await writeFile("world.json",JSON.stringify({world,filmSha256:createHash("sha256").update(text).digest("hex")}),{flag:"wx"});
}
