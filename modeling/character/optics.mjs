import {gauss as g,mix} from "./surface.mjs";
import {atlas} from "../nature/surfaces.mjs";

// The cornea and tear meniscus are real transmissive meshes. Preserve both
// interfaces and let the room lights, camera and lids determine the reflection.
// In particular, do not paint a catchlight into the iris or pupil.
export function applyOptics(scene,c,world){
  const t=c.eyeResponse??0;
  if(!t)return;
  if(t>=.5)world.thinOptics=["leftCornea","rightCornea","tear"];
  if(t>=.5&&c.ocularDetail)world.opticalSampling=true;
  if(t>=.5&&c.referenceFit)world.innerOptics=["leftIris","rightIris","leftPupil","rightPupil"];
  const integrated=c.orbitalSkin==="continuous";
  const skin=(r,g,b)=>c.skin.map((v,i)=>v*[r,g,b][i]);
  const settings={
    Cornea:[.032],tear:[.058],
    // Iris atlas carries fibres and the limbal ring. Keep a warm, softly
    // shaded sclera and a dark pupil behind the lens, even with eyeClarity.
    Iris:[.72,c.iris.map(v=>Math.min(1,v*1.07))],
    Pupil:[integrated?.71:.94,[.0017,.0013,.001]],
    White:[integrated?.25:.36,integrated?[.279,.243,.224]:[.23,.204,.19]],
    corner:[.35,skin(.77,.43,.38)],waterline:[integrated?.16:.27,skin(.94,.56,.51)],
    lid:[.53,skin(.90,.81,.80)],lower:[.54,skin(.91,.86,.84)],
    lash:[.58,c.hairColor.map(v=>v*.17)],
    lashesLower:[.62,c.hairColor.map(v=>v*.51)]
  };
  for(const material of scene.materials){
    const name=material.id.replace(/^(left|right)/,"");
    if(!Object.hasOwn(settings,name))continue;
    const [roughness,pigment]=settings[name];
    material.roughness=mix(material.roughness,roughness,t);
    if(pigment)material.baseColor=material.baseColor.map((v,i)=>mix(v,pigment[i],t));
    if(c.ocularDetail){
      const wet=c.ocularDetail*t;
      const target={White:[.318,[.381,.335,.314]],Iris:[.72,c.iris.map((v,i)=>v*[1.54,1.26,1.18][i])],
        Pupil:[.96,[.0006,.00042,.0004]],waterline:[.104,skin(.78,.45,.41)],
        corner:[.18,skin(.69,.39,.31)],tear:[.026,null]}[name];
      if(target){
        material.roughness=mix(material.roughness,target[0],wet);
        if(target[1])material.baseColor=material.baseColor.map((v,i)=>mix(v,target[1][i],wet));
      }
    }
    if(c.referenceFit){
      const fit=c.referenceFit;
      if(name==="White"||name==="Iris"||name==="Pupil"){
        const attenuation=name==="White"?[.96,.92,.89]:name==="Iris"?[.99,.93,.89]:[.6,.6,.6];
        material.baseColor=material.baseColor.map((v,i)=>v*mix(1,attenuation[i],fit));
      }
      if(name==="waterline"||name==="tear")material.roughness*=1-.34*fit;
    }
    if(name==="lid"||name==="lower"){
      // Match the cooler orbital skin and feather the vascular lid margin.
      // Keep the chart shared by the two eyelids, independent of lighting.
      const upper=name==="lid";
      material.baseColorPng=atlas(192,80,(u,v)=>{
        const d=upper?v:1-v;
        const flush=g(d/.17);
        const mottling=.015*Math.sin(31*u+12*v)+.009*Math.sin(79*v+24*u);
        const shade=(upper?.25:.21)+.11*g((d-.26)/.19)*c.age+mottling;
        return [1-t*(shade-.047*flush),1-t*(shade+.083*flush),
          1-t*(shade+.051*flush-.013)];
      });
    }
  }
}
