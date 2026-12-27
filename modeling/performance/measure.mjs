import {compileSampler,inspectClearance} from "../../dist/index.js";
import {anthropometry,sides,sampleAction,times,supportCycle} from "./motion.mjs";
import {Matrix4,Vector3} from "three";

// Isolate load from staging. Compare actual baked positions in a common
// contact phase, including intermediate samples. Local pad pressure and
// fabric response are differences of shape, not changes of joint origins.
export function compareLoad(unloaded,loaded){
  const {load:empty,...a}=unloaded.controls,{load,...b}=loaded.controls;
  if(empty!==0||!(load>0)||a.gripStyle!=="wrapped"||JSON.stringify(a)!==JSON.stringify(b))
    throw Error("Require matched unloaded and loaded wrapped-grip controls");
  const evaluators=[unloaded,loaded].map(take=>{
    const clip=take.scene.clips.find(c=>c.id==="carry");
    if(clip?.durationMs!==a.durationMs)throw Error("Changed action duration");
    return compileSampler(take.scene,"carry");
  });
  const events=supportCycle.map(([name,t])=>({name,timeMs:t*a.durationMs}));
  const mm={pelvis:0,shoulder:0,pad:0,thumb:0,palm:0,sleeve:0,leg:0,propDrift:0,footDrift:0,release:0};
  const keyframes=sampleTimes(loaded,2);
  for(const u of keyframes){
    const [old,next]=evaluators.map(sample=>sample(u*a.durationMs));
    const offset=id=>{
      const [x,y]=[old,next].map(p=>p.nodes.find(n=>n.id===id).worldMatrix.slice(12,15));
      return 1000*length(relative(x,y));
    };
    const deformation=id=>{
      const [x,y]=[old,next].map((p,i)=>p.meshSamples.find(m=>m.meshId===id)?.positions??
        [unloaded,loaded][i].scene.meshes.find(m=>m.id===id).positions);
      if(x.length!==y.length)throw Error("Different mesh topology");
      let max=0;
      for(let j=0;j<x.length;j++)max=Math.max(max,Math.abs(x[j]-y[j])*1000);
      return max;
    };
    mm.propDrift=Math.max(mm.propDrift,offset("package"));
    mm.footDrift=Math.max(mm.footDrift,offset("eastFoot"),offset("westFoot"));
    if(u<.23||u>.77){
      mm.release=Math.max(mm.release,deformation("pad4"),deformation("eastPalm"));
      continue;
    }
    mm.pelvis=Math.max(mm.pelvis,offset("pelvis"));
    mm.shoulder=Math.max(mm.shoulder,offset("eastShoulder"));
    for(const [k,id] of [["pad","pad0"],["thumb","pad4"],["palm","eastPalm"],
      ["sleeve","eastSleeve"],["leg","westLeg"]])mm[k]=Math.max(mm[k],deformation(id));
  }
  // Detect a frozen channel above the 0.0001 mm bake rounding floor.
  // Magnitude does not establish whether a viewer perceives effort.
  const missing=Object.keys(mm).filter(k=>!Number.isFinite(mm[k])||
    (["propDrift","footDrift","release"].includes(k)?mm[k]>.001:mm[k]<=.001));
  return {events,samples:keyframes.length,mm,missing,kinematic:true};
}

const length=a=>Math.hypot(...a);
const relative=(a,b)=>a.map((x,i)=>x-b[i]);

// Actual contact witnesses in the vessel's own frame. This catches a
// reversed pad and a hand sliding around the wall even at zero radial gap.
export function gripWitness(mesh,points,world,vessel){
  const matrix=new Matrix4().fromArray(vessel).invert().multiply(new Matrix4().fromArray(world));
  const p=new Vector3(),v=[];
  let best=Infinity,center;
  for(let i=0;i<points.length;i+=3){
    const q=new Vector3().fromArray(points,i).applyMatrix4(matrix);
    v.push(q);
    const distance=Math.hypot(q.x,q.z);
    if(distance<best){best=distance;center=q;}
  }
  const normal=new Vector3();
  for(let i=0;i<mesh.indices.length;i+=3){
    const a=v[mesh.indices[i]],b=v[mesh.indices[i+1]],c=v[mesh.indices[i+2]];
    if(a!==center&&b!==center&&c!==center)continue;
    normal.add(p.subVectors(b,a).cross(c.clone().sub(a)));
  }
  const axis=new Vector3(center.x,0,center.z).normalize();
  // Compression adds equally distant vertices along the cylinder. Use
  // their centroid so switching between edges does not fake a sliding pad.
  const near=v.filter(q=>Math.hypot(q.x,q.z)-best<2e-7);
  const centroid=near.reduce((sum,q)=>sum.add(q),new Vector3()).divideScalar(near.length);
  return {contact:centroid.toArray(),axis,inward:-axis.dot(normal.normalize())};
}

// Sample the actual delivery and the boundaries of contact. Subdivide fast
// moves more closely. This gives witnesses, not a continuous collision proof.
function sampleTimes(result,n){
  const {cut,controls:c}=result;
  const b=anthropometry(c);
  const moments=new Set(times);
  if(cut){
    for(const shot of cut.shots){
      if(shot.clip!=="carry")throw Error("Not this performance");
      if(shot.look?.length>1)throw Error("Supply a single shutter for contact review");
      for(let i=0;i<shot.frames;i++){
        const add=f=>moments.add((shot.inMs+(shot.outMs-shot.inMs)*f/shot.frames)/c.durationMs);
        add(i);
        const angle=shot.look?.[0]?.shutter;
        if(angle)for(let j=0;j<n;j++)
          add(Math.max(0,Math.min(shot.frames-1,i+((j+.5)/n-.5)*angle/360)));
      }
    }
  }
  function refine(start,end,depth){
    const a=sampleAction(c,b,start), d=sampleAction(c,b,end);
    const travel=Math.max(...[0,1].flatMap(i=>[
      length(relative(a.wrist[i],d.wrist[i])),
      length(relative(a.feet[i].position,d.feet[i].position)),
      Math.abs(a.grip-d.grip)*73
    ]));
    if(travel<=10 || depth===0)return;
    const middle=(start+end)/2;
    moments.add(middle);
    refine(start,middle,depth-1);refine(middle,end,depth-1);
  }
  for(let i=1;i<times.length;i++)refine(times[i-1],times[i],4);
  return [...moments].sort((a,b)=>a-b);
}

export function measurePerformance(result,{steps=2}={}){
  if(!Number.isInteger(steps)||steps<1)throw Error("Invalid shutter steps");
  const {scene,controls:c}=result,b=anthropometry(c);
  const at=compileSampler(scene,"carry");
  const u=sampleTimes(result,steps);
  const probe=i=>at(u[i]*c.durationMs);
  const meshes=new Map(scene.meshes.map(m=>[m.id,m]));
  const references=new Map();
  const mm={soleGap:0,slide:0,penetration:0,gripGap:0,gripDrift:0,placement:0,rigResidual:0};
  const worst={};
  function track(metric,distance,u){
    if(!Number.isFinite(distance)) throw Error("Invalid witness");
    if(distance*1000>mm[metric]){
      mm[metric]=distance*1000;
      worst[metric]=u*c.durationMs;
    }
  }
  function anchor(id,p,time,metric){
    if(!references.has(id))references.set(id,p);
    track(metric,length(relative(p,references.get(id))),time);
  }
  const pads=Array.from({length:5},(_,i)=>"pad"+i);
  const opposition={samples:0,minInward:1,minOpposition:1};
  if(c.gripStyle==="wrapped")mm.padSlide=0;
  for(let i=0;i<u.length;i++){
    const t=u[i],pose=probe(i),nodes=new Map(pose.nodes.map(n=>[n.id,n]));
    const action=sampleAction(c,b,t);
    const coord=id=>nodes.get(id).worldMatrix.slice(12,15);
    const verts=new Map(pose.meshSamples.map(m=>[m.meshId,m.positions]));
    function range(id,dist){
      const m=nodes.get(id).worldMatrix, p=verts.get(id)??meshes.get(id).positions;
      let min=Infinity,max=-Infinity;
      for(let j=0;j<p.length;j+=3){
        const x=p[j],y=p[j+1],z=p[j+2];
        const d=dist(...[0,1,2].map(axis=>x*m[axis]+y*m[axis+4]+z*m[axis+8]+m[axis+12]));
        min=Math.min(d,min);max=Math.max(d,max);
      }
      return {min,max};
    }
    const deck=coord("deck");
    for(const [j,side] of sides.entries()){
      const gap=range(side+"Sole",(_x,y)=>y-deck[1]).min;
      track("penetration",-gap,t);
      if(action.feet[j].planted){
        track("soleGap",Math.abs(gap),t);
        anchor(side+(action.feet[j].position[0]>(j?102:-102)*b.k?"out":"in"),
          relative(coord(side+"Foot"),deck),t,"slide");
      }
      for(const [actual,target] of [["Ankle","Foot"],["Wrist","Hand"]])
        track("rigResidual",length(relative(coord(side+actual),coord(side+target))),t);
    }
    const [x,y,z]=coord("vessel");
    if(t<=.25 || t>=.75){
      const station=coord(t<=.25?"westCrown":"eastCrown");
      const bottom=range("vessel",(_x,y)=>y).min;
      track("placement",length(relative([x,bottom,z],station)),t);
    }
    if(t>=.23 && t<=.77){
      anchor("grip",relative(coord("eastHand"),[x,y,z]),t,"gripDrift");
      if(c.gripStyle==="wrapped"){
        const hits=pads.map(id=>gripWitness(meshes.get(id),verts.get(id),
          nodes.get(id).worldMatrix,nodes.get("vessel").worldMatrix));
        opposition.samples++;
        for(const [i,hit] of hits.entries()){
          opposition.minInward=Math.min(opposition.minInward,hit.inward);
          if(i!==4)opposition.minOpposition=Math.min(opposition.minOpposition,-hit.axis.dot(hits[4].axis));
          anchor(pads[i],hit.contact,t,"padSlide");
        }
      }
      for(const pad of pads){
        const gap=range(pad,(a,h,d)=>Math.max(Math.hypot(a-x,d-z)-.032*b.k,
          Math.abs(h-y)-.068*b.k)).min;
        track("gripGap",Math.abs(gap),t);
      }
    }
  }
  const fingers=pads.map((_,i)=>"shaft"+i);
  const obstacles=sides.flatMap(s=>["Crown","Inlay","Column"].map(id=>s+id));
  const wrapped=c.gripStyle==="wrapped";
  const hand=["eastPalm","eastSleeve","eastCuff",...fingers,...(wrapped?["eastWristSkin"]:[])];
  const {contacts}=inspectClearance(scene,{frames:u.length,sample:i=>({pose:probe(i)})},[
    {a:hand,b:["vessel","bands","finial"]},
    {a:[...hand,...pads,...sides.flatMap(s=>["Leg","Sole","Boot"].map(p=>s+p))],b:obstacles},
    {a:["westLeg","westBoot"],b:["eastLeg","eastBoot"]},
    {a:["westPalm",...(wrapped?["westWristSkin"]:[])],b:["wool","pelvisShell","belt","westLeg","vessel","eastPalm","eastSleeve",...obstacles]},
    {a:["westSleeve"],b:["westLeg",...obstacles]},
    {a:["eastPalm"],b:["wool","eastLeg"]},
    {a:["wool"],b:["vessel",...obstacles]},
  ]);
  const violations=contacts.map(({first,last,...witness})=>({...witness,
    firstMs:u[first]*c.durationMs,lastMs:u[last]*c.durationMs}));
  return {samples:u.length,mm,worstMs:worst,violations,...(wrapped?{opposition}:{}),
    continuous:false,coverage:["feet to deck","five pads to vessel","grip and support drift",
      "leg to leg","limbs to plinths","shaft, palm, cuff and sleeve to vessel",
      "counterbalance hand to garment and prop","hands to wool and legs"]};
}
