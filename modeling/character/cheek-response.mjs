import {createCheekTissue} from "./tissue.mjs";
import {areasSafe} from "./dense-fit.mjs";

// Reduced local volumes driven by an expression track. These displacements
// belong on the soft tissue over the cheek and masseter. The jaw joint and
// teeth remain the responsibility of the articulation rig.
export function tissueResponse(master){
  if(!master.tissue||master.scene.units!=="m"||master.scene.up!=="Y")
    throw Error("Expected registered tissue support");
  const face=master.scene.meshes[0],rest=face.positions;
  const unit=master.recipe.eyeSpacing/63;
  const patches=[];
  for(const side of [-1,1]){
    const create=(x,y,z,radius)=>createCheekTissue(rest,{center:[x*side*unit,y*unit,z*unit],
      radius:radius*unit,depth:radius*.58*unit});
    patches.push({side,malar:create(40,-34,80,18),masseter:create(54,-57,56,17)});
  }
  function reset(){
    for(const {malar,masseter} of patches){malar.reset();masseter.reset();}
  }
  function step(seconds,input={}){
    if(!input||Object.getPrototypeOf(input)!==Object.prototype||
       Object.keys(input).some(k=>!["liftLeft","liftRight","jaw"].includes(k)))
      throw Error("Unknown tissue driver");
    const {liftLeft=0,liftRight=0,jaw=0}=input;
    if(![liftLeft,liftRight,jaw].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||
      !Number.isFinite(seconds)||seconds<0||seconds>1)throw Error("Invalid tissue driver");
    const positions=rest.slice(),volumes=[];
    for(const {side,malar,masseter} of patches){
      const lift=side<0?liftLeft:liftRight;
      const cheek=malar.step(seconds,[side*.72*lift,2.74*lift-.22*jaw,1.14*lift].map(v=>v*unit));
      const muscle=masseter.step(seconds,[-side*.47*jaw,-2.9*jaw,.36*lift-.58*jaw].map(v=>v*unit));
      for(const {minJ,maxJ,volumeRatio} of [cheek,muscle]){
        if(!(minJ>0&&Number.isFinite(maxJ)&&Number.isFinite(volumeRatio))){
          reset();throw Error("Inverted tissue cell");
        }
        volumes.push({side,minJ,maxJ,volumeRatio});
      }
      for(let i=0;i<positions.length;i++)
        positions[i]+=cheek.displacements[i]+muscle.displacements[i];
    }
    if(!areasSafe(rest,positions,face.indices)){
      reset();throw Error("Inverted tissue response");
    }
    return {positions,volumes};
  }
  return {step,reset};
}
