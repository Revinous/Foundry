import { compileStudio } from "../../dist/studio.js";
import { check, record, validateScene } from "../../dist/scene.js";
import { expandProgram } from "./program.mjs";
import { simulate, rigidTimeline } from "./physics.mjs";

export const buildGuide = {
  command: "build adds a Studio program. Use new unique IDs. Coordinates in mm (1000 per metre), Y up, +Z forward, in world or optional parent node LOCAL frame. Parent tracks inherited; vertex deformation is not inherited.",
  program: "version:1, materials:{id:[sRGB hex,metallic 0..1,roughness 0..1]}, parts:[[id,materialId,shape,optionalJointId]]. Shapes: [ellipsoid,centerXYZ,radiiXYZ], [box,centerXYZ,sizeXYZ,bevel], [cylinder,startXYZ,endXYZ,radius], [tube,[[x,y,z,r],...]], [loft,[[y,x,z,rx,rz],...]], [revolve,centerXYZ,[[radius,height],...],segments]. Use quoted strings. Studio stack and mesh supported. 512 parts total per program.",
  graph: "Optional params and graph. Repeat rows as below. Use {$node:name} graph references, {$var:name} params/indices, {$op:[operator,...args]} numeric expressions (+ - * / % min max sin cos rad), {$id:[prefix,index]} unique IDs. Trig radians.",
  example: {op:"build",program:{version:1,params:{spacing:2},materials:{bronze:["#c89653",.85,.32]},
    graph:{x:["*",{$var:"i"},{$var:"spacing"}]},
    parts:[{repeat:3,index:"i",parts:[ [{$id:["stud-",{$var:"i"}]},"bronze",
      ["ellipsoid",[{$node:"x"},0,0],[.4,.4,.4]]] ]}]}},
  animation: "Optional program.joints:[[id,pivotXYZ,unitAxisXYZ,periodSeconds,swingDegrees]]. For continuous rotation replace swingDegrees with {kind:'rotor',easing:'linear',keys:[[0,0],[1,360]]}. Match host duration exactly. Supply clipId when multiple clips. No extra tracks on host motion rigs.",
  simulation: "Optional command.pose:{kind:'rigid',part:id,timeMs:200,floor:0} bakes an unrigged sphere or box; cloth mesh pose supports pins and wind. Alternatively command.timeline: rigid translation only on non-looping host with matching duration, no joints. Colliders limited to added parts."
};

function requireBuild(condition, message) {
  check(condition, "workshop.build", message);
}

// Keep the program in the enclosing receipt. Only compiled data reaches the
// render path; host clip identity, shot timing and original tracks stay intact.
export async function applyBuild(scene, world, command) {
  record(command,"build",["op","program"],["units","parent","clipId","pose","timeline"]);
  const {op,program,units="mm",parent=null,clipId,pose,timeline}=command;
  requireBuild(op==="build" && units==="mm" && scene.units==="m" && scene.up==="Y","expected mm program and Y-up metre scene");
  requireBuild(parent===null || scene.nodes.some(n=>n.id===parent),"unknown parent");
  const recipe=expandProgram(program);
  requireBuild(!(pose!==undefined && timeline!==undefined),"choose pose or timeline");
  let compiled;
  if(timeline!==undefined){
    requireBuild(!recipe.joints.length,"cannot combine joints and rigid timeline");
    compiled=rigidTimeline(recipe,timeline).scene;
  } else {
    compiled=compileStudio(pose===undefined ? recipe : simulate(recipe,pose).source);
  }
  for(const table of ["nodes","meshes","materials"]){
    const ids=new Set(scene[table].map(item=>item.id));
    for(const {id} of compiled[table])requireBuild(!ids.has(id),"duplicate "+table+" ID "+id);
  }
  const [motion]=compiled.clips;
  let clips=scene.clips;
  if(motion){
    const host=clipId===undefined && clips.length===1 ? clips[0] : clips.find(c=>c.id===clipId);
    requireBuild(host && !host.motion,"select one existing clip without a motion rig");
    requireBuild(host.durationMs===motion.durationMs,"motion duration differs from host clip");
    requireBuild(!host.loop || motion.loop,"rigid timeline requires a non-looping host");
    clips=clips.map(c=>c===host?{...c,tracks:[...c.tracks,...motion.tracks]}:c);
  } else requireBuild(clipId===undefined,"clipId requires motion");
  const nodes=compiled.nodes.map(n=>({...n,parentId:n.parentId??parent}));
  const merged={...scene,clips,nodes:[...scene.nodes,...nodes],
    materials:[...scene.materials,...compiled.materials],meshes:[...scene.meshes,...compiled.meshes]};
  validateScene(merged);
  Object.assign(scene,merged);
}
