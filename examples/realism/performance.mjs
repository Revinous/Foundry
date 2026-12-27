import {createProduction} from "../../dist/index.js";
import {Vector3,Box3,Matrix4} from "three";
import {buildPerformance} from "../../modeling/performance/index.mjs";
import {anthropometry,sampleAction} from "../../modeling/performance/motion.mjs";

// Follow the hand in world space for a detail take. Wide takes keep the
// entire figure, both feet and both support surfaces in one uninterrupted shot.
export async function performance({fps=12,backdrop="open",view="wide",yaw=-9,light=-37,shutter=48,
  exposureEV=0,warmth=-.04,tint=.015,contrast=1.10,saturation=.94,rolloff=.42,
  black=.002,vignette=.16,...options}={}){
  if(!["wide","hands"].includes(view)||!Number.isInteger(fps)||fps<2||fps>60)
    throw Error("Invalid body camera");
  const result=buildPerformance(options);
  result.world.grade={exposureEV,warmth,tint,contrast,saturation,rolloff,black,vignette};
  const {scene,controls}=result;
  const production=await createProduction(scene);
  const cut=production.start("carry",fps);
  const shot=cut.shots[0];
  const rest=production.rest();
  const bounds=new Box3();
  for(const [i,n] of scene.nodes.entries()) if(n.meshId){
    const mesh=scene.meshes.find(m=>m.id===n.meshId);
    const box=new Box3().setFromArray(Float32Array.from(mesh.positions));
    bounds.union(box.applyMatrix4(new Matrix4().fromArray(rest.nodes[i].worldMatrix)));
  }
  const radius=bounds.getSize(new Vector3()).length()/2,center=bounds.getCenter(new Vector3());
  const close=view==="hands";
  const b=anthropometry(controls), lens=close?66:50;
  const distances=close?1.08:controls.height*2.53;
  function key(frame){
    const u=frame/shot.frames;
    const {prop,moving}=sampleAction(controls,b,u);
    const target=close?[prop[0]/1000+moving/1000,prop[1]/1000,prop[2]/1000]:[.073,controls.height*.49,0];
    return {frame,yaw:yaw+u*4,pitch:close?12:4,lens,distance:distances/radius,
      aim:new Vector3(...target).sub(center).divideScalar(radius).toArray(),ease:"linear"};
  }
  shot.keys=(close?Array.from({length:shot.frames},(_,i)=>i):[0,shot.frames-1]).map(key);
  shot.look=[{frame:0,keyYaw:light,keyPitch:29,key:1.23,fill:.72,rim:1,warmth:.19,
    exposure:1.14,softness:.59,aperture:close?.001:0,shutter,bloom:.044}];
  if(!["open","shielded"].includes(backdrop))throw Error("Invalid studio backdrop");
  if(backdrop==="shielded"){
    const radius=Math.atan(Math.hypot(12,12*16/9)/(lens))*180/Math.PI+Math.abs(4)/2+3;
    if(radius>80)throw Error("Split the camera sweep for a stationary studio flag");
    result.world.backdrop={yaw:yaw+(4)/2+180,pitch:-(close?12:4),radius};
  }
  production.compile(cut);
  return {...result,cut};
}
