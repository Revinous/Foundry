import {applyPortraitSkin} from "./skin-response.mjs";
import {compileSampler} from "../dist/animation.js";
import * as T from "three";
import {buildModel,studio} from "./resources.mjs";
import {skinRGB} from "../modeling/character/bio.mjs";
import {createCheekTissue} from "../modeling/character/tissue.mjs";
import {createStrands} from "../modeling/character/strands.mjs";

export async function portraitView(canvas,character,params,bump){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  const model=await buildModel(T,character.scene,1),{root,parts,key,rim,fill,ground}=model;
  const hair=createStrands(character,{count:params.strandCount});
  const face=parts.get("face"),geo=face.geometry;
  const rest=geo.attributes.position.array.slice();
  const tissue=createCheekTissue(rest);
  const colors=new T.BufferAttribute(new Float32Array(rest.length).fill(1),3);
  geo.setAttribute("color",colors);
  face.material.vertexColors=true;
  const tex=new T.DataTexture(bump.pixels,bump.width,bump.height,T.RedFormat);
  tex.generateMipmaps=true;tex.minFilter=T.LinearMipMapLinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
  face.material.bumpMap=tex;face.material.bumpScale=.000102*params.reliefStrength;
  face.material.needsUpdate=true;
  root.add(hair.mesh);ground.visible=false;
  root.background=new T.Color(0x343943);
  root.environment=studio(T);root.environmentIntensity=.32;
  const camera=new T.PerspectiveCamera(19,canvas.width/canvas.height,.01,3);
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  Object.assign(key.shadow.camera,{left:-.24,right:.24,top:.24,bottom:-.24,near:.1,far:4});
  key.shadow.camera.updateProjectionMatrix();key.shadow.normalBias=.00045;
  key.position.set(params.lightX??-.65,params.lightY??.78,1);key.intensity=params.keyLight;
  rim.position.set(.6,.6,-.6);fill.intensity=params.fill??.85;
  // Approximate a softbox using equal-energy samples. Keep the central
  // lamp as the shadow caster. The strand lobe uses the integrated key.
  const energy=key.intensity,center=key.position.clone();
  const samples=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>{
    const lamp=new T.DirectionalLight(key.color,energy*.2);
    lamp.position.copy(center).add(new T.Vector3(.34*x,.28*y,0));
    root.add(lamp);return lamp;
  });
  key.intensity=energy*.2;
  for(const [id,part] of parts){
    if(id==="wool")part.material.side=T.DoubleSide;
    if(/^(hair|locks|brow|tendril|lash|silver)/.test(id)){
      // Avoid white pinpoints on fibre meshes narrower than a pixel.
      if(part.material.anisotropy>0){
        // Subpixel tubes need explicit tangents. Screen derivatives cross
        // unrelated fibre boundaries, causing isolated white highlights.
        part.geometry.computeTangents();
        part.material.anisotropyRotation=Math.PI/2;
        part.material.specularIntensity=1-part.material.anisotropy;
      }
    }
  }
  // Approximate the air-to-stratum-corneum interface. The default
  // StandardMaterial uses F0=.04 for all dielectrics.
  const response=applyPortraitSkin(T,model,character,params);
  const neutral=compileSampler(character.scene,null),clip=character.scene.clips[0];
  const sample=clip?compileSampler(character.scene,clip.id):null;
  let posed=false;
  function seek(ms){
    if(ms!==null&&(!sample||!Number.isFinite(ms)||ms<0||ms>clip.durationMs))throw Error("Invalid frame");
    const pose=ms===null?neutral(0):sample(ms);
    model.transform(pose);
    hair.mesh.matrixAutoUpdate=false;
    hair.mesh.matrix.copy(parts.get("locks").matrix);hair.mesh.matrixWorldNeedsUpdate=true;
    posed=ms!==null;
    colors.array.fill(1);colors.needsUpdate=true;
  }
  const clay=new T.MeshStandardMaterial({color:0xaaaaaa,roughness:.82});
  const plain=new Map();
  for(const [id,part] of parts)plain.set(id,new T.MeshBasicMaterial({map:part.material.map,color:part.material.color}));
  const original=new Map([...parts].map(([id,part])=>[id,part.material]));
  function pass(mode){
    if(!["beauty","clay","albedo","groom","reverse"].includes(mode))throw Error("Unknown proof pass");
    key.position.x=(params.lightX??-.65)*(mode==="reverse"?-1:1);
    samples.forEach((light,i)=>light.position.x=key.position.x+(i===0||i===3?-.34:.34));
    for(const [id,part] of parts){
      const fibers=/^(locks|hair|brow|tendril|lash)/.test(id);
      part.visible=mode==="clay"?!fibers&&!/Cornea|tear/.test(id):mode==="groom"?fibers:true;
      part.material=mode==="clay"?clay:mode==="albedo"?plain.get(id):original.get(id);
    }
    hair.mesh.visible=!["clay","albedo"].includes(mode);
  }
  const {melanin,blood,oxygen}=params,base=skinRGB(melanin,blood,oxygen);
  function press(dt,drag){
    if(posed)seek(null);
    const state=tissue.step(dt,drag);
    geo.attributes.position.array.set(state.positions);geo.attributes.position.needsUpdate=true;
    geo.computeVertexNormals();
    for(let i=0;i<state.pressure.length;i++){
      const a=state.pressure[i];
      if(!a){colors.setXYZ(i,1,1,1);continue;}
      const rgb=skinRGB(melanin,blood,oxygen,a);
      colors.setXYZ(i,rgb[0]/base[0],rgb[1]/base[1],rgb[2]/base[2]);
    }
    colors.needsUpdate=true;
    return state;
  }
  function draw(angle=0,distance=.97){
    camera.position.set(distance*Math.sin(angle),-.024,distance*Math.cos(angle));
    camera.lookAt(0,-.024,0);camera.updateMatrixWorld();key.intensity=energy;
    try{hair.update(camera,canvas.width,canvas.height,key,rim,fill);}finally{key.intensity=energy*.2;}
    renderer.render(root,camera);
    if(renderer.getContext().getError())throw Error("Portrait WebGL error");
    return renderer.info.render.calls;
  }
  return {draw,press,pass,seek,report:response.report,duration:clip?.durationMs??0,dispose(){clay.dispose();plain.forEach(m=>m.dispose());response.dispose();hair.dispose();tex.dispose();root.environment.dispose();model.dispose();renderer.dispose();}};
}

export function portraitInput(canvas,view){
  let yaw=0,dist=.97,grab,anim=0;
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const render=()=>view.draw(yaw,dist);
  const events=new AbortController();
  const on=(type,fn)=>canvas.addEventListener(type,fn,{signal:events.signal});
  canvas.tabIndex=0;
  canvas.style.touchAction="none";
  canvas.title="Drag to orbit · Wheel to zoom · Hold Shift and drag to test cheek compression · Space plays · Home resets";
  canvas.setAttribute("aria-label",canvas.title);
  on("pointerdown",e=>{
    canvas.setPointerCapture(e.pointerId);
    grab={x:e.clientX,y:e.clientY,angle:yaw,press:e.shiftKey};
    if(grab.press){cancelAnimationFrame(anim);view.press(.05,[0,0,-.003]);render();}
  });
  on("pointermove",e=>{
    if(!grab)return;
    const dx=(e.clientX-grab.x)/canvas.clientWidth,dy=(grab.y-e.clientY)/canvas.clientHeight;
    if(grab.press)view.press(.025,[clamp(dx*.05,-.003,.003),clamp(dy*.05,-.003,.003),-.003]);
    else yaw=clamp(grab.angle-3*dx,-Math.PI,Math.PI);
    render();
  });
  on("lostpointercapture",()=>{
    if(grab?.press){
      let n=0;
      const release=()=>{view.press(.033);render();if(++n<22)anim=requestAnimationFrame(release);};
      release();
    }
    grab=null;
  });
  on("wheel",e=>{e.preventDefault();dist=clamp(dist*Math.exp(e.deltaY*.001),.34,1.5);render();});
  on("keydown",e=>{
    if(e.code==="Space"&&view.duration){
      e.preventDefault();cancelAnimationFrame(anim);
      const start=performance.now();
      function play(now){
        const t=Math.min(view.duration,now-start);
        view.seek(t===view.duration?null:t);render();
        if(t<view.duration)anim=requestAnimationFrame(play);
      }
      anim=requestAnimationFrame(play);return;
    }
    if(e.key==="Home"){cancelAnimationFrame(anim);view.seek(null);view.pass("beauty");yaw=0;dist=.97;}
    else if(["ArrowLeft","ArrowRight"].includes(e.key))yaw+=e.key==="ArrowLeft"?-.1:.1;
    else if(["+","=","-"].includes(e.key))dist=clamp(dist+(e.key==="-"?.05:-.05),.34,1.5);
    else return;
    e.preventDefault();render();
  });
  return ()=>{events.abort();cancelAnimationFrame(anim);};
}
