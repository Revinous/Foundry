import {createProduction} from "../../dist/index.js";
import {buildCharacter} from "../../modeling/character/index.mjs";

/**
 * Example two-second silent studio portrait. Use the editable controls
 * from buildCharacter to rebake expression or pause separately from edits
 * to this shot. Angles in degrees and pigment values in linear RGB.
 */
export async function humanoid({fps=12,backdrop="open",angle=11,travel=-5,light=-38,shutter=55,
  exposureEV=0,warmth=-.04,tint=.015,contrast=1.10,saturation=.94,rolloff=.42,
  black=.002,vignette=.16,windowLight=0,gazeYaw,portraitScale=1,windowFocus=0,...options}={}){
  if(!Number.isFinite(portraitScale)||portraitScale<1||portraitScale>2.6)throw Error("Invalid portrait scale");
  if(!Number.isInteger(fps)||fps<1||fps>120)throw Error("Invalid portrait frame rate");
  if(!Number.isFinite(windowLight)||windowLight<0||windowLight>1)throw Error("Invalid portrait light");
  if(gazeYaw!==undefined){
    if(!Number.isFinite(gazeYaw)||Math.abs(gazeYaw)>20||options.gaze)throw Error("Invalid portrait gaze");
    options.gaze={point:[1268*Math.tan(gazeYaw*Math.PI/180),1,1268]};
  }
  const result=buildCharacter(options);
  result.world.grade={exposureEV,warmth,tint,contrast,saturation,rolloff,black,vignette};
  const {scene}=result;
  const production=await createProduction(scene);
  const cut=production.start("glance",fps);
  // Keep portrait staging in physical units when a hairstyle changes the rest bounds.
  const min=[Infinity,Infinity,Infinity],max=min.map(x=>-x);
  for(const mesh of scene.meshes) mesh.positions.forEach((x,i)=>{
    min[i%3]=Math.min(min[i%3],x);
    max[i%3]=Math.max(max[i%3],x);
  });
  const r=Math.hypot(...max.map((x,i)=>x-min[i]))*.5;
  const key=(frame,yaw,distance)=>({
    frame,yaw,distance:distance/r/portraitScale,pitch:1.4,lens:73,ease:"smooth",
    aim:[-.019,-.026,.036].map((x,i)=>(x-(max[i]+min[i])/2)/r)
  });
  cut.shots[0].keys=[key(0,angle,1.255),key(cut.shots[0].frames-1,angle+travel,1.20)];
  cut.shots[0].look=[{frame:0,keyYaw:light,keyPitch:30-7*windowLight,key:1+.13*windowLight,
    fill:.5-.24*windowLight,rim:1-.26*windowLight,warmth:.18,
    reflections:1-.42*windowLight,exposure:1,softness:.5-.17*windowLight,
    focus:-.044/r,aperture:.009,shutter,bloom:.022}];
  if(!["open","shielded"].includes(backdrop))throw Error("Invalid studio backdrop");
  if(backdrop==="shielded"){
    const radius=Math.atan(Math.hypot(12,12*16/9)/(73))*180/Math.PI+Math.abs(travel)/2+3;
    if(radius>80)throw Error("Split the camera sweep for a stationary studio flag");
    result.world.backdrop={yaw:angle+(travel)/2+180,pitch:-(1.4),radius};
  }
  if(!Number.isFinite(windowFocus)||windowFocus<0||windowFocus>1)throw Error("Invalid window focus");
  if(windowFocus)result.world.windowFocus=windowFocus;
  production.compile(cut);
  return {...result,cut};
}
