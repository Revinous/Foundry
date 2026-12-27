import {createProduction} from "../../dist/index.js";
import {meadowScene} from "../../modeling/nature/meadow.mjs";
import {dolly,daylight} from "./environment.mjs";

export async function meadow({
  sunYaw=153,sunPitch=10.68,clouds=.31,travel=.235,focusDistance=2.27,apertureMM=8.3,...controls
}={}){
  if(!Number.isFinite(apertureMM)||apertureMM<0||apertureMM>16)throw Error("Invalid meadow aperture");
  const scene=meadowScene(controls);
  const film=await createProduction(scene);
  const key=(t)=>dolly(scene,[-.091+travel*t,.776-.06*t,-.081*t],
    [-.19,.68,-4.48],23*t,32);
  const a=key(0),b=key(1);
  const look=k=>{
    // Convert the intended focal distance in metres to the camera's rest radius units.
    const eye=[-.091+travel*(k.frame/23),.776-.06*(k.frame/23),-.081*(k.frame/23)];
    const r=Math.hypot(eye[0]+.19,eye[1]-.68,eye[2]+4.48)/k.distance;
    return {frame:k.frame,focus:focusDistance/r-k.distance,aperture:apertureMM/1000/r,exposure:1.24,shutter:0,bloom:.06};
  };
  const cut={version:1,revision:film.revision,fps:12,shots:[{
    id:"through-grass",frames:24,clip:"wind",inMs:0,outMs:2000,
    keys:[a,b],look:[look(a),look(b)]
  }]};
  film.compile(cut);
  const world={
    sunYaw,sunPitch,clouds,sky:1.06,haze:.0043,power:3.33,turbidity:3.86,
    relief:{oak:{scale:.0011,cycles:67,seed:71,tiles:[1,1.7]},loam:{scale:.018,cycles:52,seed:24,tiles:[11,14]}},
    pigment:{loam:{strength:.61,cycles:114,seed:52}},
    roughnessMap:{oak:{strength:.27,cycles:32,seed:48}}
  };
  if(controls.botanicalDetail==="fine"||controls.petalDetail>0){
    const transmission={poppy:.38,vermilion:.47,scarlet:.29,daisy:.33,leaves:.23,
      blade:.19,grass:.26,hay:.23,olive:.17,straw:.26,hedgeTips:.2,calyx:.12};
    world.leaf=Object.fromEntries(scene.materials.filter(m=>Object.hasOwn(transmission,m.id))
      .map(m=>[m.id,transmission[m.id]]));
  }else if(controls.detail==="production"||["phenology","bloom","hedge","branching","patchiness","petalFold","fenceSetback"]
    .some(k=>Object.hasOwn(controls,k)))
    world.leaf=Object.fromEntries(scene.materials.filter(m=>["poppy","vermilion","daisy","leaves","blade","grass"].includes(m.id))
      .map(m=>[m.id,["poppy","vermilion","daisy"].includes(m.id)?.32:.21]));
  return {scene,cut,world:daylight(world,controls)};
}
