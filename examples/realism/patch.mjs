// Two joined UV islands, with duplicated vertices and a common tangent plane.
import {createProduction} from "../../dist/index.js";
export async function patch({material="wet",distance=3,oblique=0,...controls}={}){
  const positions=[],indices=[],normals=[],uv=[];
  const N=24;
  for(let side=0;side<2;side++){
    for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
      const x=(side-1+i/N)*.24, y=(j/N-.5)*.30, a=positions.length/3;
      positions.push(x,y,0);normals.push(0,0,1);uv.push(i/N,j/N);
      if(i*j)indices.push(a-N-2,a-N-1,a,a-N-2,a,a-1);
    }
  }
  const bent = positions.map((v,i)=> i%3===2 ? -1.1*positions[i-2]**2+.2*positions[i-1] : v);
  const scene={version:1,units:"m",up:"Y",nodes:[{id:"sample",parentId:null,meshId:"swatch",materialId:material,
    transform:{translation:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1],pivot:[0,0,0]}}],
    meshes:[{id:"swatch",positions,indices,normals,uv}],
    materials:[{id:material,baseColor:material==="wet"?[.21,.23,.23]:[.04,.16,.11],metallic:0,roughness:material==="wet"?.2:.55}],
    clips:[{id:"bend",durationMs:1000,loop:false,tracks:[],meshSamples:[{meshId:"swatch",timesMs:[0,500,1000],positions:[positions,bent,positions]}]}]};
  const studio=await createProduction(scene), cut=studio.start("bend",6);
  cut.shots[0].keys=[{frame:0,yaw:oblique,pitch:0,distance,aim:[0,0,0],lens:55,ease:"hold"}];
  cut.shots[0].look=[{frame:0,keyYaw:-30,keyPitch:15},{frame:5,keyYaw:30}];
  const world={fabric:material==="wet"?[]:[material],
    relief:{[material]:{scale:.0007,cycles:18,seed:41}},
    pigment:{[material]:{strength:.53,cycles:6,seed:38}},
    roughnessMap:{[material]:{strength:.5,cycles:36,seed:37}}};
  if(controls.wetFilm)world.wetFilm={[material]:{strength:controls.wetFilm,cycles:4,seed:41}};
  for(const key of ["exposureEV","warmth","tint","contrast","saturation","rolloff","black","vignette"])
    if(Object.hasOwn(controls,key))(world.grade??={})[key]=controls[key];
  return {scene,cut,world};
}
