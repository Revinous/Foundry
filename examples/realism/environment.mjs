import {createProduction} from "../../dist/index.js";
import {landscape} from "./landscape.mjs";

// World-space dolly. Fit the normalized Film camera once against the static
// bounds, so changing the size of a distant ridge never changes eye height.
export function dolly(scene,eye,target,frame,lens) {
  const lo=[Infinity,Infinity,Infinity], hi=lo.map(v=>-v);
  for(const {positions} of scene.meshes) {
    for(let i=0;i<positions.length;i++) {
      const j=i%3, n=Math.fround(positions[i]);
      lo[j]=Math.min(lo[j],n);
      hi[j]=Math.max(hi[j],n);
    }
  }
  const r=Math.hypot(...hi.map((n,i)=>n-lo[i]))/2;
  const delta=eye.map((n,i)=>n-target[i]);
  const length=Math.hypot(...delta);
  return {
    frame,lens,ease:"linear",distance:length/r,
    yaw:Math.atan2(delta[0],delta[2])*180/Math.PI,
    pitch:Math.asin(delta[1]/length)*180/Math.PI,
    aim:target.map((v,i)=>(v-(lo[i]+hi[i])/2)/r),
  };
}

export function wetSurfaceOptics(scene){
  const relief={"glacial-water":{scale:.00185,cycles:38,seed:381,tiles:[1,2.4]},
    uplands:{scale:.012,cycles:53,tiles:[12,27],seed:361}};
  const roughnessMap={uplands:{strength:.45,cycles:53,tiles:[12,27],seed:361}};
  for(const m of scene.materials.filter(m=>["shale","granite","wet-gneiss","basalt","brine"].includes(m.id))){
    relief[m.id]={scale:.005,cycles:28,seed:925};
    roughnessMap[m.id]={strength:.36,cycles:11,seed:372};
  }
  const pigment={uplands:{strength:.68,cycles:181,seed:71}};
  if(scene.materials.some(m=>m.id==="bark")){
    relief.bark={scale:.005,cycles:53,seed:73,tiles:[2,.47]};
    pigment.bark={strength:.93,cycles:56,seed:73};
  }
  return {water:["glacial-water"],absorption:{"glacial-water":[.24,.082,.045]},relief,roughnessMap,pigment};
}

export function daylight(world,options){
  for(const key of ["sunYaw","sunPitch","clouds","sunRadius"])
    if(Object.hasOwn(options,key))world[key]=options[key];
  for(const key of ["exposureEV","warmth","tint","contrast","saturation","rolloff","black","vignette"])
    if(Object.hasOwn(options,key))(world.grade??={})[key]=options[key];
  return world;
}

export async function environment({view="travel",...options}={}) {
  const diagnostics={};
  const scene=landscape({...options,diagnostics});
  const frames={
    travel:[[-.67,2.25,0],[-1.5,3.6,-43],[.51,2.43,-.83],[-1.1,4,-43],31],
    bank:[[-5.38,.7,-7.85],[-6.6,.63,-14.7],[-5.04,.74,-9.1],[-6.4,.47,-14.7],43],
    gust:[[.25,2,0],[0,2,-43],[.25,2,0],[0,2,-43],32],
    wide:[[-1,3.3,0],[0,3.4,-48],[1.5,3.5,0],[0,3.4,-48],26]
  };
  if(!Object.hasOwn(frames,view))throw Error("Unknown view");
  const [eye,a,end,b,lens]=frames[view];
  const film=await createProduction(scene);
  const cut={version:1,revision:film.revision,fps:12,shots:[{
    id:"crossing",frames:24,clip:"swell",inMs:0,outMs:2000,
    keys:[dolly(scene,eye,a,0,lens),dolly(scene,end,b,23,lens)],
  }]};
  film.compile(cut);
  const world={sunYaw:75,sunPitch:11,power:2.1,turbidity:3.75,sky:.62,haze:.00115,
               clouds:.36,...wetSurfaceOptics(scene)};
  if(options.cushion&&scene.materials.some(m=>m.id==="bank-moss")){
    world.pigment["bank-moss"]={strength:.82,cycles:92,seed:773};
    world.relief["bank-moss"]={scale:.0018,cycles:93,seed:773};
  }
  if(options.ripple!==undefined)world.relief["glacial-water"].scale*=options.ripple;
  if(options.alpineDetail){
    const calm=options.alpineDetail/(1+2.5*(options.wind??.245)**2);
    // Keep the existing wave schedule. Reduce the separate micro-normal
    // and high-frequency rock noise where the geometry carries relief.
    world.relief["glacial-water"].scale*=1-.61*calm;
    world.relief.uplands.scale*=1-.29*options.alpineDetail;
  }
  if(options.haze!==undefined)world.haze=options.haze;
  if(options.sky!==undefined)world.sky=options.sky;
  if(diagnostics.stand)world.leaf=Object.fromEntries(scene.materials.filter(m=>/^(fir|spruce)\./.test(m.id))
    .map(m=>[m.id,m.id.endsWith("flush")?.31:m.id.endsWith("needles")?.24:m.id.endsWith("light")?.21:.11]));
  return {scene,cut,world:daylight(world,options),...(diagnostics.stand?{ecology:diagnostics}:{})};
}
