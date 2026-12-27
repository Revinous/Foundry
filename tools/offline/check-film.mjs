// Analytic test: only a mirror can show the off-camera red emitter. Two
// otherwise equal frames toggle it without changing the camera or surface.
import {writeFile} from "node:fs/promises";
import {createProduction} from "../../dist/index.js";
const id = {rotation:[0,0,0,1],scale:[1,1,1],pivot:[0,0,0]};
const scene = {
  version:1,units:"m",up:"Y",
  nodes:[
    {id:"mirror",parentId:null,meshId:"plane",materialId:"polished",transform:{...id,translation:[0,0,0]}},
    {id:"lamp",parentId:null,transform:{...id,translation:[0,0,0]}},
    {id:"light",parentId:"lamp",meshId:"plane",materialId:"ruby",transform:{...id,
      rotation:[0,1,0,0],translation:[0,0,4],scale:[.28,.28,.28]}}
  ],
  meshes:[{id:"plane",positions:[-1,-1,0,1,-1,0,1,1,0,-1,1,0],indices:[0,1,2,0,2,3]}],
  materials:[
    {id:"polished",metallic:1,roughness:.04,baseColor:[.96,.96,.96]},
    {id:"ruby",metallic:0,roughness:1,baseColor:[0,0,0],emission:[1,0,0],emissionStrength:5}
  ],
  clips:[{id:"flash",durationMs:1000,loop:false,tracks:[{nodeId:"lamp",channel:"visibility",
    interpolation:"step",keys:[{timeMs:0,value:true},{timeMs:500,value:false}]}]}]
};
const production=await createProduction(scene);
const cut=production.start("flash",2);
// Center z=2, radius sqrt(6). Eye is between the mirror and lamp, looking down -Z.
cut.shots[0].keys=[{frame:0,yaw:0,pitch:0,lens:42,distance:3/Math.sqrt(6),aim:[0,0,-2/Math.sqrt(6)],ease:"hold"}];
cut.shots[0].look=[{frame:0,key:.04,fill:.01,rim:.01,reflections:.1}];
await writeFile(process.argv[2],production.save(cut),{flag:"wx"});
