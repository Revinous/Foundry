import { Quaternion,Vector3 } from "three";
import { compileRig,validateScene } from "../../dist/index.js";
import { buildCharacter } from "../character/index.mjs";
import { anthropometry,sides,times,metres,sampleAction,rotation,loadAt } from "./motion.mjs";
import { smooth } from "../character/surface.mjs";
import { wardrobe,sleeve,fitKnit } from "./tailor.mjs";
import { digit,stage,palmSample } from "./props.mjs";
import {checkRespiration,applyRespiration} from "./respiration.mjs";

const limits={naturalPose:[0,1],load:[0,1],tailoring:[0,1],drape:[0,1],weightShift:[0,1],height:[1.53,1.98],legRatio:[.96,1.04],armRatio:[.96,1.08],
  lift:[.09,.225],step:[.229,.32],platform:[-.085,.085],rise:[0,.08],durationMs:[2000,10000]};
function validate(input){
  const defaults={version:1,naturalPose:0,variant:"amber",detail:"preview",action:"carry",height:1.72,legRatio:1,load:0,
    gripStyle:"straight",tailoring:0,drape:0,weightShift:0,armRatio:1,step:.28,platform:.025,rise:.025,lift:.161,durationMs:2600,face:{}};
  const c=structuredClone({...defaults,...input});
  if(Object.keys(c).some(k=>k!=="respiration"&&!Object.hasOwn(defaults,k)) || c.version!==1 || c.action!=="carry")
    throw Error("Unknown performance controls");
  if(Object.hasOwn(c,"respiration"))checkRespiration(c.respiration);
  for(const [name,[min,max]] of Object.entries(limits))
    if(!Number.isFinite(c[name]) || c[name]<min || c[name]>max)throw Error("Invalid "+name);
  if(!["straight","wrapped"].includes(c.gripStyle))throw Error("Invalid grip style");
  if(!Number.isInteger(c.durationMs))throw Error("Invalid clip length");
  return c;
}

const zero=[0,0,0];
const transform=(p=zero,scale=1)=>({
  translation:metres(p),rotation:[0,0,0,1],scale:[scale,scale,scale],pivot:zero
});
function skeleton(c,b,identity){
  const action={id:"intent",durationMs:c.durationMs,loop:false,tracks:[]};
  const body={version:1,units:"m",up:"Y",meshes:[],nodes:[],materials:[],clips:[action]};
  const chains=[],deform=[];
  const samples=times.map(t=>sampleAction(c,b,t));
  const ticks=times.map(t=>t*c.durationMs);
  function node(id,parentId,p=zero){
    body.nodes.push({id,parentId,transform:transform(p)});
  }
  function material(id,baseColor,roughness,metallic=0){
    body.materials.push({id,baseColor,roughness,metallic});
  }
  function mesh(id,parentId,materialId,surface) {
    const m=surface.mesh(id);
    body.meshes.push(m);
    body.nodes.push({id,parentId,transform:transform(),meshId:id,materialId});
    return m;
  }
  function keys(nodeId,channel,sample){
    const keys=samples.map((s,j)=>({timeMs:ticks[j],value:channel==="translation"?metres(sample(s)):sample(s)}));
    action.tracks.push({nodeId,channel,keys,interpolation:"linear"});
  }
  const rig={node,material,mesh};
  const start=samples[0];
  const {k}=b;
  node("platform",null);
  node("pelvis","platform",start.pelvis);
  node("chest","pelvis");
  node("package","platform",start.prop);
  keys("platform","translation",s=>[s.moving,0,0]);
  keys("pelvis","translation",s=>s.pelvis);
  keys("pelvis","rotation",s=>s.hips);
  keys("chest","rotation",s=>s.shoulderLine);
  keys("package","translation",s=>s.prop);
  // The skeleton is solved in isolation so the dense portrait's expression
  // samples keep their exact times and are never resampled into a body bake.
  body.materials.push(...identity.scene.materials.filter(m=>["wool","knit"].includes(m.id)));
  for(const [i,side] of sides.entries()){
    const sign=2*i-1;
    const bone=(id,parent,offset)=>node(side+id,parent,offset);
    bone("Hip","pelvis",[sign*92*k,0,0]);
    bone("Knee",side+"Hip",[0,-b.thigh,0]);
    bone("Ankle",side+"Knee",[0,-b.shin,0]);
    bone("Shoulder","chest",[sign*b.width,b.shoulder,0]);
    bone("Elbow",side+"Shoulder",[0,-b.upper,0]);
    bone("Wrist",side+"Elbow",[0,-b.lower,0]);
    bone("Foot","platform",start.feet[i].position);
    bone("Hand","platform",start.wrist[i]);
    keys(side+"Foot","translation",s=>s.feet[i].position);
    keys(side+"Foot","rotation",s=>s.feet[i].turn);
    keys(side+"Hand","translation",s=>s.wrist[i]);
    if(!i)keys(side+"Hand","rotation",s=>s.balance);
    chains.push({root:side+"Hip",middle:side+"Knee",tip:side+"Ankle",target:side+"Foot",
      pole:[sign*.18,.6,1.4],bend:[.03,2.45]},
      {root:side+"Shoulder",middle:side+"Elbow",tip:side+"Wrist",target:side+"Hand",
        pole:[sign*.67,.43,-.47],bend:[.03,2.61]});
    deform.push(sleeve(rig,b,side,false,c.drape,c.tailoring,c.load,c.naturalPose),sleeve(rig,b,side,true,c.drape,c.tailoring,c.load,c.naturalPose));
  }
  wardrobe(rig,b,identity.controls,c.gripStyle);
  stage(rig,b,start);
  const fingers=[];
  // A shoe rolls around the ball rather than hinging the whole foot from
  // the ankle. Blend the toe crease over the visible sole, welt and upper.
  for(const [i,side] of sides.entries()) for(const region of ["Boot","Sole","Welt"]){
    const mesh=body.meshes.find(m=>m.id===side+region);
    const sample={meshId:mesh.id,timesMs:[],positions:[]};
    for (const [j,s] of samples.entries()){
      if(j && j!==ticks.length-1 && s.feet[i].planted &&
         samples[j-1].feet[i].planted && samples[j+1].feet[i].planted)continue;
      const positions=mesh.positions.slice();
      for(let p=0;p<positions.length;p+=3){
        const z=positions[p+2]-.083*k, y=positions[p+1]+.053*k;
        const a=2*Math.asin(s.feet[i].toe[0])*smooth(z/(.031*k));
        positions[p+1]=y*Math.cos(a)-z*Math.sin(a)-.053*k;
        positions[p+2]=z*Math.cos(a)+y*Math.sin(a)+.083*k;
      }
      sample.timesMs.push(ticks[j]);sample.positions.push(positions);
    }
    fingers.push(sample);
  }
  const loadedGrip=c.load>0&&c.gripStyle==="wrapped";
  if(loadedGrip){
    material("nail",identity.controls.skin.map((v,i)=>v*.76+[.20,.15,.12][i]),.32);
    const rest=body.meshes.find(m=>m.id==="eastPalm").positions;
    const keys=[0,.23,.25,.75,.77,1];
    fingers.push({meshId:"eastPalm",timesMs:keys.map(t=>t*c.durationMs),
      positions:keys.map(t=>palmSample(rest,k,loadAt(c,t).pressure))});
  }
  for(let j=0;j<5;j++){
    const shape=(g,p)=>digit(k,j,g,c.gripStyle,p,c.naturalPose);
    const open=shape(0), closed=shape(1);
    for(const part of loadedGrip?["shaft","pad","nail"]:["shaft","pad"]){
      const id=part+j;
      const m=mesh(id,"eastHand",part==="nail"?"nail":"hand",open[part]);
      fingers.push({meshId:id,timesMs:[],positions:[]});
      const track=fingers.at(-1);
      const knots=c.gripStyle==="wrapped"?[0,.16,...Array.from({length:9},(_,i)=>.167+.007*i),
        .23,.77,...Array.from({length:9},(_,i)=>.777+.007*i),.84,1]:
        [0,.16,.18,.205,.23,.77,.79,.82,.84,1];
      if(loadedGrip)knots.splice(knots.indexOf(.77),0,.25,.75);
      for(const u of knots){
        const {grip}=sampleAction(c,b,u);
        const pressure=loadAt(c,u).pressure;
        const p=grip===0?m.positions:grip===1&&!pressure?closed[part].xyz:shape(grip,pressure)[part].xyz;
        track.positions.push(p);track.timesMs.push(u*c.durationMs);
      }
    }
  }
  const plan={base:"intent",chains};
  const bare=compileRig(body,plan);
  const constraints=ticks.map(t=>bare.sample(t).contacts);
  const errors=constraints.flatMap((row,i)=>row.filter(hit=>hit.limited).map(hit=>({...hit,at:ticks[i]})));
  if(errors.length)throw Error("Unreachable target "+JSON.stringify(errors[0]));
  for(const [i,item] of deform.entries()){
    item.shapes[0].weight=constraints.map((hits,j)=>({
      timeMs:ticks[j],value:Math.min(1,hits[i].bend/1.8)
    }));
    if(item.shapes[1])item.shapes[1].weight=times.map((u,j)=>({
      timeMs:ticks[j],value:loadAt(c,u).tension
    }));
  }
  const spec={...plan,deform};
  const baked=compileRig(body,spec).bake("carry",ticks);
  const clip=baked.scene.clips.pop();
  for(const sample of clip.meshSamples)
    sample.positions=sample.positions.map(row=>row.map(x=>Math.round(x*1e7)/1e7));
  clip.meshSamples.push(...fingers);
  return {body,clip,spec,losses:baked.losses,ticks,constraints};
}

// Tilt the head with its original neck pivot. Preserve each authored eye
// track, blink and eyelid motion. Rotate their common parent only, using
// the prop direction in the twisting chest's local frame. Clamp neck travel.
function attend(clip,c,b) {
  const get=id=>clip.tracks.find(t=>t.nodeId===id&&t.channel==="rotation").keys;
  const left=get("leftEye"),right=get("rightEye"),head=get("head");
  const sample=(keys,time)=>{
    const i=keys.findIndex(k=>k.timeMs>=time);
    if(i<=0)return new Quaternion().fromArray(keys[i<0?keys.length-1:0].value);
    const a=keys[i-1],z=keys[i];
    return new Quaternion().fromArray(a.value).slerp(new Quaternion().fromArray(z.value),
      (time-a.timeMs)/(z.timeMs-a.timeMs));
  };
  const ticks=[...new Set([...times.map(u=>u*c.durationMs),...head.map(k=>k.timeMs)])].sort((a,b)=>a-b);
  const keys=ticks.map(timeMs=>{
    const u=timeMs/c.durationMs, s=sampleAction(c,b,u);
    const chest=new Quaternion().fromArray(s.hips).multiply(new Quaternion().fromArray(s.shoulderLine));
    const prop=new Vector3(...s.prop).sub(new Vector3(...s.pelvis)).applyQuaternion(chest.invert());
    const target=prop.sub(new Vector3(0,b.eyes,0)).normalize();
    const old=sample(head,timeMs);
    const eyes=sample(left,timeMs).slerp(sample(right,timeMs),.5);
    const ray=new Vector3(0,0,1).applyQuaternion(eyes).applyQuaternion(old);
    const turn=new Quaternion().setFromUnitVectors(ray,target);
    const delta=new Quaternion().rotateTowards(turn,.48);
    const focus=.48+.52*smooth(u/.15)-.37*smooth((u-.82)/.18);
    return {timeMs,value:old.premultiply(new Quaternion().slerp(delta,c.naturalPose*focus)).toArray()};
  });
  head.splice(0,head.length,...keys);
}

/** Procedural master in metric units. Rebuild to retarget, preserve all source controls. */
export function buildPerformance(options={}){
  const c=validate(options), b=anthropometry(c);
  // Saved v1 performances may omit face controls entirely. Persist their original
  // head geometry unless the author explicitly supplies a newer face version.
  const person=buildCharacter({version:1,gaze:{point:[205,-280,900]},glance:{point:[170,-336,940]},
    ...c.face,variant:c.variant,detail:c.detail,pauseMs:c.durationMs-2000});
  fitKnit(person.scene,b,person.controls,c.drape,c.naturalPose);
  if(c.respiration)applyRespiration(person.scene,b,c.respiration);
  const {body,clip,spec,losses,ticks,constraints}=skeleton(c,b,person);
  const {world,scene}=person;
  const facial=scene.clips[0];
  if(c.naturalPose)attend(facial,c,b);
  const node={id:"neckBase",parentId:"chest",transform:transform([0,b.eyes,0],b.k)};
  scene.nodes.find(n=>n.id==="bust").parentId=node.id;
  scene.nodes.push(node,...body.nodes);
  scene.materials.push(...body.materials.filter(m=>!["wool","knit"].includes(m.id)));
  scene.meshes.push(...body.meshes);
  clip.tracks.push(...facial.tracks);
  clip.meshSamples.push(...facial.meshSamples);
  scene.clips=[clip];
  world.fabric.push("trouser");
  const seed=person.controls.seed>>>0;
  world.relief.trouser={scale:.00011,cycles:107,seed};
  world.pigment.trouser={strength:.08,cycles:117,seed};
  world.relief.hand={scale:.000032,cycles:58,seed};
  validateScene(scene);
  return {scene,world,controls:{...c,face:person.controls},spec,losses,ticks,constraints};
}

export function retargetPerformance(controls,edits){
  const face={...controls.face,...edits.face};
  if(edits.variant && edits.variant!==controls.variant)return buildPerformance({...controls,...edits,face:edits.face??{}});
  return buildPerformance({...controls,...edits,face});
}

export {measurePerformance,compareLoad} from "./measure.mjs";
