// Opt-in local capture. Source bytes and measurements belong to the host.
// No asset, camera, registration or filename can be supplied by a model.
import {join} from "node:path";
import {createProduction} from "../../dist/index.js";
import {capturePortrait} from "../../modeling/character/scan.mjs";
import {reconstructAnatomy} from "../../modeling/character/scan-anatomy.mjs";
import {check,bytes,key,digest} from "../organic/evidence.mjs";

const scalar=(minimum,maximum,initial,description,capability="skinResponse")=>
  ({type:"number",minimum,maximum,initial,description,capability});

// A fresh inventory descriptor. Real discovery always uses the validated registration.
export function captureControls(reg={}){
  const params={
    roughness:scalar(.1,.95,.52,"Surface roughness. Higher broadens highlights."),
    reliefMm:scalar(0,2,.36,"Strength of the measured skin height texture in mm. Zero disables it."),
    specContrast:scalar(0,1,.5,"Spatial contrast from the reflectance texture."),
    skinTransport:scalar(0,1,.42,"Weight of subsurface skin transport."),
    scatter:scalar(.1,4,1.12,"Skin scattering radius multiplier."),
  };
  if(reg.color){
    params.repair=scalar(0,1,0,"Strength of registered seam correction. Zero skips it.","skinRepair");
    if(reg.color.references)params.balance=scalar(0,1,0,"Shift toward registered reference skin. Requires positive repair.","skinRepair");
  }
  if(reg.eyes){
    params.wetMm=scalar(.06,.24,.145,"Lid rim size in millimetres.","lidContact");
    params.tearFilm=scalar(.001,.05,.013,"Corneal roughness with registered wet lid contact.","lidContact");
    params.contact={enum:["original","fitted"],initial:"original",capability:"lidContact",
      description:"Fitted traces measured eyelid junctions and enables tearFilm. Original keeps the legacy rim."};
  }
  return params;
}

export async function registeredCapture(root,config){
  const g=config.capture;
  check(config.builder==="capture" && !config.portraitGrant && !config.placements?.length &&
    g?.scope===config.scope && g.derive===true && digest(g.master) &&
    Number.isFinite(Date.parse(g.expires)) && Date.parse(g.expires)>Date.now(),"Capture not authorized");
  const source=await bytes(join(root,"capture.json"),g.master);
  const original=capturePortrait(source,g.master);
  const mesh=original.scene.meshes[0];
  const identity=key({positions:mesh.positions,indices:mesh.indices});
  let reg={digest:g.master};
  if(g.registration!==undefined){
    check(digest(g.registration),"Invalid measurement pin");
    reg=JSON.parse(await bytes(join(root,"registration.json"),g.registration));
    check(reg.digest===g.master&&Object.keys(reg).every(k=>["digest","eyes","color"].includes(k)),
      "Unbound registration");
  }
  const params=captureControls(reg);
  async function build(p){
    const {repair,balance,wetMm,contact,tearFilm,...skin}=p;
    check(!balance||repair>0,"Tone correction requires active repair");
    check(tearFilm===undefined||contact==="fitted"||tearFilm===params.tearFilm?.initial,"Inactive tear film");
    const controls={skin};
    if(reg.eyes){
      controls.eyes={refract:true};
      controls.contact={wetMm,...(contact==="fitted"?{tearFilm:tearFilm??params.tearFilm.initial}:{})};
    }
    if(repair)controls.color={strength:repair,limit:Math.ceil(255*repair),...(balance?{balance}:{})};
    const fit=reg.eyes||repair?reconstructAnatomy(source,g.master,reg,controls):capturePortrait(source,g.master,skin);
    if(repair)check(fit.color?.accepted,"No supported local repair");
    const {scene,world}=fit;
    const min=[Infinity,Infinity,Infinity],max=min.map(x=>-x);
    mesh.positions.forEach((v,i)=>{let j=i%3;min[j]=Math.min(v,min[j]);max[j]=Math.max(v,max[j])});
    const [w,h,d]=max.map((v,i)=>v-min[i]),r=Math.hypot(w,h,d)/2;
    const production=await createProduction(scene),cut=production.start(null,12);
    const shot=cut.shots[0];
    shot.keys=[{frame:0,yaw:-12,pitch:1.4,lens:73,distance:h*2.55/r,aim:[0,h*.16/r,d*.29/r],ease:"smooth"}];
    shot.look=[{frame:0,keyYaw:-42,keyPitch:28,key:1.08,fill:.34,rim:.61,warmth:.15,
      reflections:.74,exposure:1,softness:.56,focus:0,aperture:.002,shutter:0,bloom:.012}];
    Object.assign(world,{backdrop:{yaw:168,pitch:-1.4,radius:24},roomLight:.65,windowFocus:.48});
    return {scene,world,cut,capture:{master:g.master,identity,registration:g.registration??null,
      ...(fit.color?{atlas:fit.color.after.atlas,applied:fit.color.applied}:{}),
      ...(fit.junctions?{junctions:fit.junctions}:{})}};
  }
  return {lock:key(g),identity,build,params,description:"Registered scan. Keep identity and camera. Choose a single capability per trial. Only the listed fields are available. Report missing measurements."};
}
