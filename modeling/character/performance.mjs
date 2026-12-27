import {Euler,Quaternion,Vector3} from "three";
import {Surface,clip,gauss as g,mix,smooth} from "./surface.mjs";
import {strandSolver} from "./dynamics.mjs";
import {bendLocks} from "./wind.mjs";
import {eyelids,sideName} from "./eyes.mjs";

const rotation=(yaw,pitch,tilt)=>new Quaternion().setFromEuler(new Euler(pitch,yaw,tilt,"YXZ"));
export const metres=p=>p.map(x=>x*.001);
export function transform(pivot=[0,0,0]){
  return {translation:[0,0,0],scale:[1,1,1],pivot:metres(pivot),rotation:[0,0,0,1]};
}
const track=(nodeId,channel,keys)=>({
  nodeId,channel,interpolation:"linear",keys:keys.map(([timeMs,value])=>({timeMs,value}))
});

function interp(list,time){
  for(let i=1;i<list.length;i++){
    const [t,x]=list[i],[s,y]=list[i-1];
    if(time<=t)return mix(y,x,clip((time-s)/(t-s)));
  }
  return list.at(-1)[1];
}

// Resolve a finite target in each rotating eye's parent coordinates. Infinity
// is expressed by a direction, avoiding convergence from a fake near point.
export function fixation(target,center,neckPivot,head,breath){
  const pivot=new Vector3(...neckPivot);
  const ray=new Vector3(...(target.point??target.direction));
  if(target.point)ray.sub(new Vector3(...breath)).sub(pivot);
  ray.applyQuaternion(head.clone().invert());
  if(target.point)ray.add(pivot).sub(new Vector3(...center));
  if(ray.z<=0 || Math.hypot(ray.x,ray.y)>ray.z*.65) throw Error("Gaze target exceeds comfortable angular range");
  return new Quaternion().setFromUnitVectors(new Vector3(0,0,1),ray.normalize());
}

function sampleMesh(mesh,fn){
  const result=[];
  for(let i=0;i<mesh.positions.length;i+=3){
    const x=mesh.positions[i]*1000,y=mesh.positions[i+1]*1000,z=mesh.positions[i+2]*1000;
    result.push(...fn(x,y,z,i/3).map(v=>Math.round(v*1e4)*1e-7));
  }
  return result;
}

// One smile, slight jaw release and brow response. Apply the same displacement
// field at each lip boundary and on the underlying cheek surface.
function expression(c,model,id,weight,x,y,z){
  const side=x<0?-1:1;
  const corner=g((Math.abs(x)-c.mouthWidth*.47)/11)*g((y+58)/13);
  const cheek=model.cheek(x,y);
  const brow=g((Math.abs(x)-c.eyeOffset)/22)*g((y-16)/9);
  const effort=weight*smooth((z-20)/28);
  const jaw=id==="lip"?0:id==="blush"?1:id==="seal"?.46:smooth((-54-y)/12);
  const lip=c.version===2&&["lip","blush","seal","innerLip"].includes(id);
  const taper=lip?Math.max(0,1-(2*x/c.mouthWidth)**2):1;
  const release=c.jawOpen*effort*jaw*taper;
  const engaged=c.expression*effort;
  const rise=c.smile*effort*(1+side*.08)+engaged*(1.31+side*.62);
  // Smile compresses the cheek below the orbit, with an oblique fold
  // from the alar wing toward each mouth corner. Retain the neutral skull.
  const fold=g((Math.abs(x)-17*c.noseWidth+.6*(y+40))/2.92)*g((y+47)/13);
  const malar=g((Math.abs(x)-34)/21)*g((y+19)/12);
  const dimple=g((Math.abs(x)-c.mouthWidth*.56)/4)*g((y+55)/6);
  return [x+side*rise*(corner*.52+cheek*.14),
    y+rise*(corner+.38*cheek)+effort*c.browLift*(1-side*.22)*brow-release+
      engaged*(1.84*cheek-.81*side*brow),
    z+.99*effort*cheek-.12*release-.3*effort*corner+
      engaged*(1.75*malar-.76*fold-.99*dimple-.76*corner)];
}

function distinct(rows){
  const latest=new Map(rows.map(r=>[r[0],r]));
  return [...latest.values()].sort((a,b)=>a[0]-b[0]);
}

export function animate(scene,c,model,orbit){
  const start=c.blinkMs, pause=c.pauseMs, durationMs=2000+pause;
  const result={id:"glance",durationMs,loop:false,tracks:[],meshSamples:[]};
  const roll=c.variant==="amber"?-.041:.021;
  const hold=Math.max(1050,start+120), settle=Math.min(1940,hold+350);
  const expressionKeys=distinct([[0,.48*c.expression],[start*.62,.04+.23*c.expression],[hold,.63],
    [settle,1],[settle+pause,1],[Math.min(durationMs,Math.max(settle+pause+45,durationMs-111)),.24*c.expression],[durationMs,.48*c.expression]]);
  const breathKeys=[[0,0],[540,.4],[1100,1],[1280+pause,.97],[durationMs,0]];
  const lookKeys=distinct([[0,0],[start*.42,0],[start*.42+100,1],
    [Math.max(start*.42+115,start-98),1],[start+53,0],[durationMs,0]]);
  const moveKeys=[[0,0],[start*.37,.02],[start,.68],[hold,1],[hold+pause,1],[durationMs,0]];
  const headKeys=distinct([...moveKeys,...lookKeys,...breathKeys,[durationMs-80,0]].map(([t])=>{
    const m=interp(moveKeys,t);
    return [t,rotation(c.yaw-.056+.099*m,-.022+.096*m,roll*(1-.64*m))];
  }));
  const breathing=t=>{
    const b=interp(breathKeys,t);
    return [0,b*2.8,b*.47];
  };
  result.tracks.push(track("head","rotation",headKeys.map(([t,q])=>[t,q.toArray()])),
    track("bust","translation",breathKeys.map(([t])=>[t,metres(breathing(t))])));
  for(const s of [-1,1]){
    const keys=headKeys.map(([t,q])=>{
      const weight=interp(lookKeys,t);
      const field=c.gaze.point?"point":"direction";
      const target={[field]:c.gaze[field].map((x,i)=>mix(x,c.glance[field][i],weight))};
      return [t,fixation(target,model.center(s),model.marks.neckPivot,q,breathing(t)).toArray()];
    });
    result.tracks.push(track(sideName(s)+"Eye","rotation",keys));
  }
  const samples=(mesh,keys,bake)=>{
    const row={meshId:mesh.id,timesMs:[],positions:[]};
    for(const [t,w] of keys){
      row.timesMs.push(t);
      row.positions.push(bake(w,t));
    }
    result.meshSamples.push(row);
  };
  const closure=distinct([[0,0],[start-105,0],[start-12,1],[start+10,1],[start+145,0],[durationMs,0]]);
  const eyeRows=distinct([...closure,...lookKeys,[settle,0],[settle+pause,0],[durationMs-100,0],
    ...(c.expression||orbit?[...moveKeys,...expressionKeys,[start-63,0],[start+75,0]]:[])]);
  const lids=eyeRows.map(([t])=>{
    const map=new Map();
    const eyeAxis=s=>{
      const keys=result.tracks.find(r=>r.nodeId===sideName(s)+"Eye").keys;
      const j=Math.max(1,keys.findIndex(k=>k.timeMs>=t)), a=keys[j-1],b=keys[j];
      const orientation=new Quaternion().fromArray(a.value)
        .slerp(new Quaternion().fromArray(b.value),(t-a.timeMs)/(b.timeMs-a.timeMs));
      return new Vector3(0,0,1).applyQuaternion(orientation);
    };
    const elevation=s=>{
      const dy=eyeAxis(s).y;
      return mix(-interp(lookKeys,t),Math.max(-1.2,Math.min(1,dy*6)),c.expression);
    };
    eyelids(id=>{
      if(!map.has(id))map.set(id,new Surface());
      return map.get(id);
    },c,model,interp(closure,t),c.expression?elevation:-interp(lookKeys,t),interp(expressionKeys,t),s=>eyeAxis(s).x);
    return map;
  });
  const poses=new Set(["face","lip","blush","seal","innerLip","brow","browFine","beard","silverBeard"]);
  const loose=scene.meshes.filter(m=>m.id==="tendril"||m.id==="tendrilLight");
  if(c.hairDynamics&&loose.length){
    const groups={};
    for(const {id,positions:p} of loose){
      if(p.length%288)throw Error("Expected a 24-ring loose hair sweep");
      groups[id]=Array.from({length:p.length/288},(_,k)=>Array.from({length:24},(_,i)=>{
        const base=k*288+i*12;
        return [0,1,2].map(d=>(p[base+d]+p[base+3+d]+p[base+6+d]+p[base+9+d])/4).concat(.000075);
      }));
    }
    const simulate=strandSolver(groups,{wind:c.hairWind,strength:c.hairDynamics,knot:c.groom==="knot"},
      result.tracks.find(t=>t.nodeId==="head").keys);
    const timesMs=Array.from({length:Math.ceil(durationMs/50)+1},(_,i)=>Math.min(durationMs,i*50));
    const frames=timesMs.map(simulate);
    for(const mesh of loose){
      const rest=groups[mesh.id];
      const positions=frames.map(frame=>mesh.positions.map((v,i)=>{
        const k=Math.floor(i/288),ring=Math.floor(i/12)%24,d=i%3;
        return v+(frame[mesh.id][k][ring][d]-rest[k][ring][d]);
      }));
      result.meshSamples.push({meshId:mesh.id,timesMs,positions});
    }
  }
  for(const mesh of scene.meshes){
    if(lids[0].has(mesh.id)){
      result.meshSamples.push({meshId:mesh.id,timesMs:eyeRows.map(r=>r[0]),
        positions:lids.map(map=>map.get(mesh.id).xyz)});
    }else if(orbit&&mesh.id==="face"){
      // Sample skin, opening and waterline on one clock. Linear playback
      // then preserves rim contact between all keys as well.
      let index=0;
      samples(mesh,eyeRows,(_,t)=>{
        const w=interp(expressionKeys,t);
        const deform=(x,y,z)=>expression(c,model,"face",w,x,y,z);
        return orbit(sampleMesh(mesh,deform),lids[index++],deform);
      });
    }else if(poses.has(mesh.id)){
      samples(mesh,expressionKeys,(w)=>w===0?mesh.positions:sampleMesh(mesh,(x,y,z)=>expression(c,model,mesh.id,w,x,y,z)));
    }else if(mesh.id==="tendril"||mesh.id==="tendrilLight"){
      if(c.hairDynamics)continue;
      const settleKeys=distinct([[0,0],[start,-1.7],[hold+.1,.84],[hold+pause+28,-.41],[durationMs,0]]);
      const sway=w=>sampleMesh(mesh,(x,y,z,i)=>{
        // Attached root at guide ring 0, maximum response at the tip.
        const bend=(((i>>2)%24)/23)**2;
        return [x+w*bend,y,z-w*.34*bend];
      });
      if(c.hairWind){
        const bend=bendLocks(mesh,c.hairWind);
        const extra=Array.from({length:41},(_,i)=>[i*50,0]);
        const keys=distinct([...extra,...settleKeys]);
        samples(mesh,keys,(_,t)=>bend(sway(interp(settleKeys,t)),t));
      }else samples(mesh,settleKeys,sway);
    }else if(["knit","welt","nap","wool","brass"].includes(mesh.id)){
      samples(mesh,[[0,0],[1100,1],[durationMs,0]],w=>w===0?mesh.positions:sampleMesh(mesh,(x,y,z)=>{
        const stretch=w*smooth((-y-111)/70);
        return [x*(1+.0021*stretch),y-.72*stretch,z+.7*stretch];
      }));
    }else if(mesh.id==="neck"){
      samples(mesh,headKeys,q=>sampleMesh(mesh,(x,y,z)=>{
        const p=new Vector3(x,y,z), pivot=new Vector3(...model.marks.neckPivot);
        const moved=p.clone().sub(pivot).applyQuaternion(q).add(pivot);
        return p.lerp(moved,smooth((y+118)/62)).toArray();
      }));
    }
  }
  scene.clips.push(result);
}
