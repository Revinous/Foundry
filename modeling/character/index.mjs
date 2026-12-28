// A portable control record is the master. Foundry scene tracks and sampled
// positions are the playback bake. No scripts or asset paths in the record.
import {checkReference,checkDepth,reconstruct} from "./measurements.mjs";
import {orbitalShell} from "./orbit.mjs";
import {faceBindings} from "./lips.mjs";
import { anatomy, cranium, mouth } from "./anatomy.mjs";
import { brows, eyelids, globes } from "./eyes.mjs";
import { groom } from "./groom.mjs";
import { garment } from "./cloth.mjs";
import { finishes } from "./materials.mjs";
import { animate, transform, metres } from "./performance.mjs";
import { Surface } from "./surface.mjs";

const profiles={
  amber:{seed:739,skin:[.555,.247,.147],hairColor:[.076,.018,.006],wool:[.013,.092,.082],
    iris:[.193,.109,.04],eyeOffset:31,pupil:2.94,aperture:1,cant:1.7,browDepth:4.05,neckRadius:40,
    jawWidth:51.3,chin:-.4,age:.75,noseWidth:.98,mouthWidth:47.8,fullness:.92,
    groom:"knot",beard:false,jewelry:true,freckles:.71,flush:.94,smile:2.82},
  cedar:{seed:593,skin:[.248,.106,.061],hairColor:[.024,.014,.0095],wool:[.117,.046,.029],
    iris:[.158,.069,.024],eyeOffset:33,pupil:2.46,aperture:.95,cant:1.42,browDepth:5.27,neckRadius:44,
    jawWidth:56.8,chin:3.4,age:1.24,noseWidth:1.19,mouthWidth:51.6,fullness:1.29,
    groom:"crop",beard:true,jewelry:false,freckles:.38,flush:.67,smile:1.95}
};

const bounds={
  blinkMs:[120,1840],pauseMs:[0,60000],smile:[-4,6],age:[.3,1.9],browLift:[-2,4],
  jawOpen:[0,1.85],yaw:[-.1,.18],eyeOffset:[29,34],pupil:[1.7,3.3],browDepth:[3,6],
  neckRadius:[37,45],cant:[.41,2.62],aperture:[.84,1.16],chin:[-3,4],jawWidth:[48,57],
  noseWidth:[.79,1.26],mouthWidth:[43,54],fullness:[.8,1.38],flush:[0,1.5],freckles:[0,1.5],
  poreHeight:[.000001,.000135],scatter:[.1,4],vermilion:[0,1],complexion:[0,1],
  eyeClarity:[0,1],facialDetail:[0,1],looseHair:[0,1],knitDepth:[0,1],expression:[0,1],portraitAnatomy:[0,1]
};
function controls(options){
  const variant=options.variant??"amber";
  if(!Object.hasOwn(profiles,variant))throw Error("Unknown character variant");
  const version=options.version??2;
  const defaults={variant,version,...(version===2?{bowHeight:1.55,lowerCushion:1.05,
    facialPlanes:0,skinResponse:0,eyeResponse:0,fiberResponse:0,knitResponse:0,orbitalSkin:"separate",softTissue:0,ocularDetail:0,dermalDetail:0,lockVariation:0,hairWind:0,lidContour:0,nasalForm:0,lipRoll:0,strandSpread:0,hairDynamics:0,poreRelief:0,clothEase:0,referenceFit:0,referenceMm:null,depthMm:null,skinSample:"off",skinTransport:0,follicleFit:0}:{}),...profiles[variant],blinkMs:920,pauseMs:0,yaw:0,
    gaze:{point:[204,1,1268]},glance:{point:[217,-157,1254]},detail:"portrait",
    vermilion:0,complexion:0,jawOpen:.87,browLift:1.37,poreHeight:.000039,scatter:.65,
    eyeClarity:0,facialDetail:0,looseHair:0,knitDepth:0,expression:0,portraitAnatomy:0};
  const c=structuredClone({...defaults,...options});
  function ok(pass){if(!pass)throw Error("Invalid portrait controls");}
  ok(Object.keys(c).every(k=>Object.hasOwn(defaults,k))&&[1,2].includes(c.version)&&Number.isSafeInteger(c.seed));
  ok(["portrait","preview"].includes(c.detail)&&["crop","knot"].includes(c.groom));
  ok(typeof c.jewelry==="boolean"&&typeof c.beard==="boolean");
  for(const [key,[lo,hi]] of Object.entries(bounds)){
    ok(Number.isFinite(c[key])&&c[key]>=lo&&c[key]<=hi);
  }
  if(version===2){
    if(c.depthMm!==null){checkDepth(c.depthMm);ok(c.referenceFit>0);}
    if(c.referenceMm!==null)checkReference(c.referenceMm);
    ok(["off","Skin1","Skin2"].includes(c.skinSample));
    ok((c.skinTransport===0)===(c.skinSample==="off"));
    ok(!c.follicleFit||c.fiberResponse>0||c.hairDynamics>0);
  }
  if(version===2)ok(["separate","continuous"].includes(c.orbitalSkin));
  if(version===2)for(const control of ["facialPlanes","skinResponse","eyeResponse","fiberResponse","knitResponse","softTissue","ocularDetail","dermalDetail","lockVariation","lidContour","nasalForm","lipRoll","strandSpread","hairDynamics","poreRelief","clothEase","referenceFit","skinTransport","follicleFit"])
    ok(Number.isFinite(c[control])&&c[control]>=0&&c[control]<=1);
  if(version===2)ok(Number.isFinite(c.hairWind)&&Math.abs(c.hairWind)<=1);
  if(version===2)ok(Number.isFinite(c.bowHeight)&&c.bowHeight>=0&&c.bowHeight<=3&&
    Number.isFinite(c.lowerCushion)&&c.lowerCushion>=0&&c.lowerCushion<=2.5);
  for(const rgb of [c.skin,c.hairColor,c.wool,c.iris]){
    ok(Array.isArray(rgb)&&rgb.length===3&&rgb.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
  }
  for(const target of [c.gaze,c.glance]){
    ok(target&&Object.keys(target).length===1);
    const ray=target.point??target.direction;
    ok(Array.isArray(ray)&&ray.length===3&&ray.every(Number.isFinite)&&ray[2]>0);
  }
  ok(Boolean(c.gaze.point)===Boolean(c.glance.point));
  return c;
}

export function buildCharacter(options={},production=null){
  if(production&&(![production.lidCover,production.alarSoftness].every(x=>Number.isFinite(x)&&x>=0&&x<=1)))
    throw Error("Invalid anatomical settings");
  const source=controls(options), c=production?{...reconstruct(source),production}:reconstruct(source), model=anatomy(c), surfaces=new Map();
  const part=id=>{
    if(!surfaces.has(id))surfaces.set(id,new Surface());
    return surfaces.get(id);
  };
  cranium(part,c,model);
  mouth(part,c,model);
  globes(part,c,model);
  eyelids(part,c,model);
  const orbit=c.orbitalSkin==="continuous"?orbitalShell(c,model,part):null;
  brows(part,c,model);
  groom(part,c,model);
  garment(part,c);
  const scene={version:1,units:"m",up:"Y",nodes:[
    {id:"bust",parentId:null,transform:transform()},
    {id:"head",parentId:"bust",transform:transform(model.marks.neckPivot)},
    {id:"leftEye",parentId:"head",transform:transform(model.center(-1))},
    {id:"rightEye",parentId:"head",transform:transform(model.center(1))}
  ],meshes:[],materials:[],clips:[]};
  for(const [id,surface] of surfaces){
    const parentId=["neck","wool","knit","welt","nap","brass"].includes(id)?"bust":
      id.startsWith("left")?"leftEye":id.startsWith("right")?"rightEye":"head";
    scene.meshes.push(surface.mesh(id));
    scene.nodes.push({id,parentId,transform:transform(),meshId:id,materialId:id});
  }
  const world=finishes(scene,c);
  animate(scene,c,model,orbit);
  const landmarks=Object.fromEntries(Object.entries(model.marks).map(([k,p])=>[k,metres(p)]));
  return {scene,world,landmarks,controls:source,...(c.version===2?{correspondence:faceBindings(scene,c.detail)}:{})};
}

export function saveCharacter(c){return JSON.stringify(controls(c));}
export function openCharacter(text,edits={}){
  return buildCharacter({...controls(JSON.parse(text)),...edits});
}
