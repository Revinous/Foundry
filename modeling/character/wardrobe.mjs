import {BufferGeometry,Float32BufferAttribute} from "three";
import {sequence,smooth,gauss} from "./surface.mjs";

const layers=new Set(["wool","welt","knit","brass","nap"]);
const {hypot,atan2,sin,cos,max,min}=Math;

// In the character's rest frame the collar is centred 9mm behind the
// head origin. Bound the real neck through sampled motion about that same
// axis. This includes its asymmetric cords and the wider lower attachment.
function envelope(neck,samples){
  // Piecewise envelope of the actual triangles. A convex radial norm
  // reaches its maximum on a vertex. Pad slices by 2mm for interpolation.
  const bins=new Float64Array(121);
  for(const p of [neck.positions,...samples]){
    if(p.length!==neck.positions.length||!p.every(Number.isFinite))throw Error("Invalid neck");
    for(let i=0;i<neck.indices.length;i+=3){
      let low=Infinity,high=-Infinity,r=0;
      for(let k=0;k<3;k++){
        const index=3*neck.indices[i+k],y=p[index+1]*1000+200;
        low=min(low,y);high=max(high,y);
        r=max(r,hypot(p[index],p[index+2]+.009));
      }
      for(let k=max(0,Math.floor(low)-2);k<=min(120,Math.ceil(high)+2);k++)
        bins[k]=max(bins[k],r);
    }
  }
  if(!(bins[80]>0))throw Error("Missing collar envelope");
  // Limit slope at changes in ring density, only ever increasing clearance.
  for(let i=1;i<bins.length;i++)bins[i]=max(bins[i],bins[i-1]-.00036);
  for(let i=bins.length-2;i>=0;i--)bins[i]=max(bins[i],bins[i+1]-.00036);
  return y=>{
    const pos=max(0,min(119.999,y+200)),i=Math.floor(pos);
    return bins[i]+(bins[i+1]-bins[i])*(pos-i);
  };
}

function normals(positions,indices){
  const geo=new BufferGeometry();
  geo.setAttribute("position",new Float32BufferAttribute(positions,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const n=Array.from(geo.attributes.normal.array);
  geo.dispose();
  return n;
}

// One smooth displacement in garment space. Blended shifts affect the
// backing, seam, fibres and optional pin together. Anchor the lowest hem.
// Evaluate in mm and return metres, preserving the original mesh topology.
function tailor(p,phase,envelope){
  const out=Array(p.length);
  for(let i=0;i<p.length;i+=3){
    const x=p[i]*1000,y=p[i+1]*1000,z=p[i+2]*1000+9;
    const angle=atan2(x,z),r=hypot(x,z);
    const hem=smooth((y+281)/45);
    const collar=smooth((y+166)/43);
    const tension=y+165+15*sin(angle+.4)+8*cos(3*angle-phase);
    const gather=gauss(tension/8)-.61*gauss((tension-11)/7);
    const twist=angle*6+phase+.040*y+1.1*sin(3*angle-.02*y);
    const ripple=sin(14*angle-.056*y+.7*cos(twist));
    const lift=hem*((1-collar)*(2.7*gather+1.5*sin(twist))+
      collar*(1.07*cos(twist)+.8*sin(.23*y+3*angle))+.46*ripple);
    const roll=hem*collar*(2.6*cos(3*angle+phase)+1.7*sin(5*angle+.4)-1.7*cos(angle));
    // A shared angular field changes spacing without changing rib order.
    const a=angle+hem*(.018*sin(twist)+.008*ripple+.0038*cos(21*angle+.08*y+phase));
    const height=y+roll+hem*(1-collar)*(1.5*sin(twist)+.37*ripple);
    const bound=envelope(height)*1000+1.5;
    const gap=r+lift-bound;
    const radius=bound+.5*(gap+hypot(gap,3));
    out[i]=sin(a)*radius*.001;
    out[i+1]=height*.001;
    out[i+2]=(cos(a)*radius-9)*.001;
  }
  return out;
}

// Run once while building a fresh portrait. Do not bake folds repeatedly
// when playing a take. Existing motion is retained as a delta from rest.
export function dressPortrait(character){
  const {scene,controls}=character;
  const neck=scene.meshes.find(m=>m.id==="neck");
  const cloth=scene.meshes.filter(m=>layers.has(m.id));
  if(!neck||!cloth.some(m=>m.id==="wool")||!Number.isSafeInteger(controls.seed))
    throw Error("Missing garment or neck");
  const tracks=scene.clips.flatMap(c=>c.meshSamples??[]);
  const poses=id=>tracks.filter(t=>t.meshId===id).flatMap(t=>t.positions);
  const radius=envelope(neck,poses("neck"));
  const phase=sequence(controls.seed^0xa71d)()*Math.PI*2;
  let clearance=Infinity,frames=0;
  const pending=cloth.map(mesh=>{
    const rest=mesh.positions;
    if(!rest.every(Number.isFinite)||rest.length%3)throw Error("Invalid garment");
    const positions=tailor(rest,phase,radius);

    function inspect(p){
      for(let i=0;i<p.length;i+=3)clearance=min(clearance,hypot(p[i],p[i+2]+.009)-radius(1000*p[i+1]));
      return p;
    }
    inspect(positions);
    const motion=tracks.filter(t=>t.meshId===mesh.id).map(track=>[track,track.positions.map(p=>{
      if(p.length!==rest.length||!p.every(Number.isFinite))throw Error("Invalid cloth pose");
      ++frames;
      return inspect(p.map((v,i)=>positions[i]+(v-rest[i])));
    })]);
    return {mesh,positions,motion,normal:normals(positions,mesh.indices)};
  });
  if(!(clearance>0))throw Error("Insufficient garment clearance");
  for(const {mesh,positions,motion,normal} of pending){
    mesh.positions=positions;mesh.normals=normal;
    for(const [track,values] of motion)track.positions=values;
  }
  return {neckEnvelopeMm:radius(-120)*1000,minimumVertexClearanceMm:clearance*1000,
    surfaces:pending.map(row=>row.mesh.id),sampledLayers:frames};
}
