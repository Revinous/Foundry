// Workshop mechanical movement. Author in millimetres, publish in metres.
import {BoxGeometry, CylinderGeometry, ExtrudeGeometry, Shape, TorusGeometry} from "three";
import {createProduction} from "../../dist/index.js";

const tau=2*Math.PI;
const turn=a=>[0,0,Math.sin(a/2),Math.cos(a/2)];
const disc=(r,h)=>new CylinderGeometry(r,r,h,96).rotateX(Math.PI/2);
function plate(points,h){
  const shape=new Shape();
  points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));
  shape.closePath();
  return new ExtrudeGeometry(shape,{depth:h,bevelEnabled:false}).translate(0,0,-h/2);
}

// One pitch module for both wheels. Recess tooth tips and leave backlash
// between the tapered flanks. This is a visual gear train, not a CAD cutter.
function wheel(teeth,r){
  const points=[];
  for(let i=0;i<teeth;i++){
    for(const [fraction,depth] of [[-.32,-.52],[-.14,.41],[.14,.41],[.32,-.52]]){
      const a=(i+fraction)*tau/teeth;
      points.push([(r+depth)*Math.cos(a),(r+depth)*Math.sin(a)]);
    }
  }
  return plate(points,.48);
}

export async function timepiece({dial="midnight",finish="gold",diameterMM=52,elapsed=36632,
  speed=1,polish=.75,oblique=8,...controls}={}){
  const tracks=[],meshes=[],nodes=[],materials=[];
  const scene={version:1,units:"m",up:"Y",nodes,materials,meshes,
    clips:[{id:"movement",durationMs:4000,loop:false,tracks}]};
  const mm=diameterMM/52000;
  function metal(id,baseColor,metallic,roughness){
    materials.push({id,baseColor,metallic,roughness});
  }
  metal("bezel",finish==="steel"?[.72,.77,.81]:[.97,.61,.2],.96,.42-.28*polish);
  metal("brass",[.78,.39,.09],.93,controls.gearRoughness??.28);
  metal("enamel",dial==="ivory"?[.86,.78,.63]:[.012,.037,.072],.08,controls.dialRoughness??.31);
  metal("blued",[.015,.038,.06],.63,.29);
  metal("index",dial==="ivory"?[.013,.023,.044]:[.95,.83,.46],.32,.24);
  metal("ruby",[.73,.02,.018],.35,.18);
  function add(id,geometry,materialId,x,y,z,angle=0,parentId=null){
    const {position,normal}=geometry.attributes;
    meshes.push({id,positions:Array.from(position.array,v=>v*mm),normals:Array.from(normal.array),
      indices:geometry.index?Array.from(geometry.index.array):Array.from({length:position.count},(_,i)=>i)});
    nodes.push({id,parentId,materialId,meshId:id,transform:{translation:[x*mm,y*mm,z*mm],
      rotation:turn(angle),scale:[1,1,1],pivot:[0,0,0]}});
  }
  function spin(id,period,phase=0){
    const keys=Array.from({length:17},(_,i)=>({timeMs:i*250,
      value:turn(phase-tau*(elapsed+i*.25*speed)/period)}));
    nodes.find(n=>n.id===id).transform.rotation=keys[0].value;
    tracks.push({nodeId:id,channel:"rotation",interpolation:"linear",keys});
  }
  add("case",disc(26,5),"bezel",0,0,-2.5);
  add("face",disc(24.7,.48),"enamel",0,0,.24);
  add("moulding",new TorusGeometry(25.1,.82,12,144),"bezel",0,0,.18);
  add("chapter",new TorusGeometry(19.8,.12,8,120),"bezel",0,0,.51);
  for(let i=0;i<60;i++){
    const major=i%5===0,a=i*tau/60,r=major?21.8:22.85;
    add("mark-"+i,new BoxGeometry(major?(i===0?1.65:.95):.21,major?3:1,.25),
      "index",-Math.sin(a)*r,Math.cos(a)*r,.605,a);
  }
  add("well",disc(9.9,.12),"blued",6,0,.54);
  add("surround",new TorusGeometry(9.9,.16,8,96),"bezel",6,0,.61);
  for(const [id,x,n] of [["pinion",0,12],["driven",9,24]]){
    const r=n*.25;
    add(id,wheel(n,r),"brass",x,0,1);
    spin(id,n===12?60:-120,n===12?0:Math.PI/n);
    add(id+"-inset",disc(r-.8,.1),"blued",0,0,.29,0,id);
    for(let j=0;j<6;j++){
      const a=j*tau/6;
      add(id+"-spoke-"+j,new BoxGeometry(r-.65,.36,.14),"bezel",
        .5*(r-.65)*Math.cos(a),.5*(r-.65)*Math.sin(a),.41,a,id);
    }
    add(id+"-axle",disc(.8,1.08),"bezel",x,0,1.14);
    add(id+"-jewel",disc(.43,.15),"ruby",x,0,1.755);
  }
  for(const [id,length,width,z,period] of [["hour",13,1.3,2,43200],["minute",19,.87,2.45,3600],["second",22,.2,2.9,60]]){
    const hand=plate([[-width*.4,-4],[width*.4,-4],[width,length*.72],[0,length],[-width,length*.72]],.23);
    add(id,hand,id==="second"?"ruby":"index",0,0,z);
    spin(id,period);
    if(id!=="second")add(id+"-inlay",new BoxGeometry(width*.56,length*.55,.1),
      "bezel",0,length*.45,.165,0,id);
  }
  add("boss",disc(1.45,1.5),"bezel",0,0,2.51);
  add("bearing",disc(.84,.21),"ruby",0,0,3.365);
  const studio=await createProduction(scene),cut=studio.start("movement",24);
  cut.shots[0].keys=[{frame:0,yaw:oblique,pitch:6,distance:3.95,aim:[0,0,0],lens:55,ease:"hold"}];
  cut.shots[0].look=[{frame:0,keyYaw:-35,keyPitch:24}];
  const world={};
  for(const key of ["exposureEV","warmth","tint","contrast","saturation","rolloff","black","vignette"])
    if(Object.hasOwn(controls,key))(world.grade??={})[key]=controls[key];
  return {scene,cut,world};
}
