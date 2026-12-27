import {chambers,anterior} from "./scan-cornea.mjs";
import {globes, radius} from "./eyes.mjs";
import {irisAtlas,scleraAtlas} from "./paint.mjs";
import {Surface,sequence,smooth,mix} from "./surface.mjs";
import {transform} from "./performance.mjs";

const range=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
const sides=["left","right"];

// Registered neutral pose, in local millimetres. A positive z faces the camera.
// Aperture is defined independently of iris centre so asymmetric gaze is possible.
function edge(e,x){
  const t=(x-e.innerX)/(e.outerX-e.innerX);
  const mid=mix(e.innerY,e.outerY,t),w=Math.sin(Math.PI*Math.max(0,Math.min(1,t)));
  return [mid-e.lower*w**.8,mid+e.upper*w**.73];
}

function fit(head,e,refract) {
  const [cx,cy,front]=e.apex;
  const P=head.positions;
  const edits=[];
  let count=0,central=0;
  for(let i=0;i<P.length;i+=3){
    const x=P[i]*1000,y=P[i+1]*1000,z=P[i+2]*1000;
    const d=Math.hypot(x-cx,y-cy);
    if(d>=radius||Math.abs(z-front)>12)continue;
    const [bottom,top]=edge(e,x),gap=Math.min(top-y,y-bottom,
      x-Math.min(e.innerX,e.outerX),Math.max(e.innerX,e.outerX)-x);
    const plane=front-radius+Math.sqrt(radius**2-d*d);
    if(gap>0)count++;
    if(d<3&&Math.abs(z-front)<4)central++;
    // Seat the existing skin behind the recessed iris and pupil. Retain
    // the original closed volume and scan UVs across each canthus.
    const seat=plane-4.35;
    const rim=Math.max(plane+.54+1.34*smooth(1-d/8),refract&&d<6.44?front+anterior(d)+.32:-Infinity);
    const next=mix(Math.max(z,rim),seat,smooth((gap+1.12)/1.95));
    if(Math.abs(z-next)>.00001)edits.push([i+2,next/1000]);
  }
  if(count<12||central<3)throw Error("Insufficient registered orbital surface");
  return edits;
}

export function reconstructEyes(head,eyes,{pupil=2.32,iris=[.255,.16,.092],white=.34,seed=14,lashes=1,refract=false}={}){
  if(typeof refract!=="boolean"||!range(pupil,1.25,4)||!Array.isArray(iris)||iris.length!==3||!iris.every(x=>range(x,0,1))||
    !range(white,.12,.72)||!Number.isSafeInteger(seed)||!range(lashes,0,2)||
    !Array.isArray(eyes)||eyes.length!==2)throw Error("Invalid eye controls");
  const edits=eyes.map((e,j)=>{
    const s=j?1:-1;
    if(!Array.isArray(e.apex)||e.apex.length!==3||!e.apex.every(Number.isFinite)||
       !range(s*(e.outerX-e.innerX),17,29)||!range(s*(e.outerX-e.apex[0]),7,14.4)||
       !range(s*(e.apex[0]-e.innerX),7,15)||![e.innerY,e.outerY].every(y=>range(y-e.apex[1],-6,5))||
       !range(e.upper,1,9)||!range(e.lower,1,8))throw Error("Invalid canthus registration");
    const [low,high]=edge(e,e.apex[0]);
    if(low>=e.apex[1]||high<=e.apex[1])throw Error("Iris centre outside opening");
    return fit(head,e,refract);
  });
  if(eyes[1].apex[0]-eyes[0].apex[0]<2*radius)throw Error("Overlapping orbits");
  const positions=head.positions.slice();
  for(const list of edits)for(const [i,z] of list)positions[i]=z;
  const surfaces={},part=id=>surfaces[id]=new Surface();
  globes(part,{refract,pupil,eyeResponse:1,eyeClarity:.84,ocularDetail:1,orbitalSkin:"continuous"},
    {center:s=>eyes[s===-1?0:1].apex.map((v,i)=>i===2?v-radius:v)});
  const meshes=[],nodes=[],materials=[],thinOptics=[],innerOptics=[];
  const append=(id,material)=>{
    meshes.push(surfaces[id].mesh(id));
    nodes.push({id,parentId:null,meshId:id,materialId:id,transform:transform()});
    materials.push({id,metallic:0,...material});
  };
  for(const [i,name] of sides.entries()){
    append(name+"White",{baseColor:[white,white*.9,white*.83],baseColorPng:scleraAtlas(seed+i,1),roughness:.29});
    append(name+"Iris",{baseColor:iris,baseColorPng:irisAtlas(seed+i,.85,1,1),roughness:.63});
    append(name+"Pupil",{baseColor:[.003,.002,.002],roughness:.84});
    if(refract)chambers(part,name,eyes[i].apex);
    append(name+"Cornea",{baseColor:[1,1,1],transmission:1,roughness:.033});
    if(refract)append(name+"Aqueous",{baseColor:[1,1,1],transmission:1,roughness:.01});
    thinOptics.push(name+"Cornea");
    innerOptics.push(name+"Iris",name+"Pupil");
    if(lashes){
      const e=eyes[i],rnd=sequence(seed+i+71),fringe=part(name+"Lashes");
      for(let k=0;k<65;k++){
        const t=.1+.85*(k+rnd())/65,x=mix(e.innerX,e.outerX,t),y=edge(e,x)[1];
        const d=Math.hypot(x-e.apex[0],y-e.apex[1]);
        const z=e.apex[2]-radius+Math.sqrt(Math.max(0,radius**2-d*d));
        const len=(2.2+2.4*rnd())*lashes,lean=(i?1:-1)*(.08+.5*t+.35*(rnd()-.5));
        fringe.sweep(a=>[x+lean*len*a,y+.34+len*(.55*a*a-.45*a),z+.42+len*(a-.17*a*a)],a=>.038-.024*a,4,4);
      }
      append(name+"Lashes",{baseColor:[.049,.034,.021],roughness:.53});
    }
  }
  return {head:{...head,positions},meshes,nodes,materials,world:refract?{cornea:thinOptics,aqueous:sides.map(s=>s+"Aqueous"),innerOptics}:{thinOptics,innerOptics},edits:edits.map(a=>a.length)};
}
