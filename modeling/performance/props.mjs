import {Surface,tau,gauss,contour} from "../character/surface.mjs";
import {sides} from "./motion.mjs";
const {cos,sin,PI}=Math;

function cylinder(m,k,bottom,top,radius,sides=48){
  const i=m.xyz.length/3;
  m.patch(sides,1,(u,v)=>[k*radius*sin(u*tau),k*(bottom+v*(top-bottom)),k*radius*cos(u*tau)],{wrap:true});
  for(let j=0;j<2;j++){
    const offset=i+j*sides;
    const center=m.vertex([0,k*(j?top:bottom),0],[.5,.5]);
    for(let t=0;t<sides;t++){
      const a=offset+t,b=offset+(t+1)%sides;
      m.tri.push(center,...(j?[a,b]:[b,a]));
    }
  }
}

export function stage(rig,b,frame){
  const {material,mesh,node}=rig,{k}=b;
  material("lacquer",[.134,.018,.017],.28,.2);
  material("plinth",[.072,.067,.081],.57);
  material("marble",[.211,.179,.158],.45);
  material("stage",[.055,.051,.05],.64);
  const floor=new Surface();
  cylinder(floor,k,-92,0,1950,96);
  mesh("deck","platform","stage",floor);
  for(const [i,side] of sides.entries()){
    const top=frame.support[i];
    node(side+"Station","platform",top);
    const crown=new Surface(),column=new Surface(),trace=new Surface();
    cylinder(crown,k,-25,0,106);
    cylinder(column,k,-top[1]/k,-25,59);
    cylinder(column,k,-top[1]/k,30-top[1]/k,101);
    for(const y of [-36,-195,48-top[1]/k])cylinder(trace,k,y,y+4,61);
    cylinder(trace,k,-26,-23,106.5);
    mesh(side+"Crown",side+"Station","marble",crown);
    mesh(side+"Column",side+"Station","plinth",column);
    mesh(side+"Inlay",side+"Station","buckle",trace);
  }
  const vase=new Surface(),rim=new Surface(),finial=new Surface();
  cylinder(vase,k,-68,68,32,64);
  for(const y of [-64,-57,52,59])cylinder(rim,k,y,y+2,32.5,64);
  cylinder(rim,k,67,72,34,64);
  cylinder(rim,k,72,81,9);
  finial.oval([0,84*k,0],[14*k,11*k,14*k],20,12);
  mesh("vessel","package","lacquer",vase);
  mesh("bands","package","buckle",rim);
  mesh("finial","package","lacquer",finial);
}

// Parametrize the reach side in vessel coordinates. Pads are separate
// meshes so the contact witness uses the actual visible grip surface.
export function digit(k,finger,grip,style="straight",pressure=0,naturalPose=0){
  if(style==="wrapped")return articulated(k,finger,grip,pressure,naturalPose);
  const shaft=new Surface(),pad=new Surface();
  const thumb=finger===4;
  const y=thumb?12:27-finger*17;
  const start=thumb?-1.22:-.54;
  const end=thumb?-PI*.5:PI*.5-(1-grip)*1.26;
  function center(t){
    const a=start+(end-start)*t;
    const r=40+(thumb?20*(1-t):.7*sin(t*2*PI)**2)+(1-grip)*(thumb?5*t:15*t);
    return [k*(r*cos(a)-42),k*(y+7+2*sin(t*PI)),k*(r*sin(a)+88)];
  }
  shaft.sweep(center,t=>k*(7.65-.48*sin(3*PI*t)**2),18,8);
  pad.oval(center(1),[8*k,7.85*k,8*k],16,8);
  return {shaft,pad};
}

// Finger paths in the package's polar coordinates. The occupied vessel
// has 64 sides. At grip, each distal pad lands on a different generator.
// The flattened pad face is tangent there and the shaft remains outside.
function articulated(k,j,grip,pressure,naturalPose){
  const shaft=new Surface(),pad=new Surface(),thumb=j===4;
  const start=thumb?-1.03:[-.44,-.42,-.46,-.49][j];
  const end=tau*[18,21,19,15,-22][j]/64+(1-grip)*(thumb?.92:-1.26);
  const y0=[26,7,-11,-28,22][j],y1=[30,10,-9,-24,16][j];
  const r=[7.61,7.98,7.47,6.76,9.04][j];
  const reach=t=>start+(end-start)*t;
  const height=t=>y0+(y1-y0)*t+sin(PI*t)*[4.2,2.6,-.83,-3.1,6][j]+
    sin(t*2*PI)*1.2+(1-grip)*t*[9,2,-4,-12,6][j]+
    naturalPose*(t*[5.5,1.8,-1.3,-5,2][j]+sin(t*PI)*[-2,-1.4,-3.1,-5.2,3][j]);
  const local=(a,rad,h,along=0)=>[k*(rad*cos(a)+along*sin(a)-42),k*(h+7),
    k*(rad*sin(a)-along*cos(a)+88)];
  const open=(1-grip)*(thumb?22:20);
  const path=t=>{
    const radius=contour([[0,thumb?71:45],[.24,thumb?59:43.6],
      [.46,thumb?49:42.35],[.7,thumb?44.2:41.1],[1,32+r+.8]],t)[0];
    return local(reach(t),radius+open*t,height(t));
  };
  shaft.sweep(t=>path(t*.976),t=>k*r*(1.085-.217*t+.13*gauss((t-.39)/.066)+
    .091*gauss((t-.72)/.052)-.051*gauss((t-.61)/.041)),22,12);
  const compression=.83*grip+pressure*(thumb?1.58:1.18);
  pad.patch(20,10,(u,v)=>{
    const latitude=(v-.5)*PI,along=(r+1.16+.63*pressure)*cos(latitude)*sin(tau*u);
    const radial=32+open+r-compression+Math.max(-r+compression,r*cos(latitude)*cos(tau*u));
    return local(end,radial,height(1),along).map((value,i)=>
      i===1?value+k*(r+compression*.41)*sin(latitude):value);
  },{poles:true,wrap:true});
  // Nail beds ride the distal phalanx, opposite the vessel-facing contact.
  const nail=new Surface();
  nail.patch(12,7,(u,v)=>{
    const across=(2*u-1)*.61,along=(2*v-1)*.68*Math.sqrt(1-across**2);
    const radial=32+open+r-compression+r*Math.sqrt(1-along**2-across**2)+.37;
    return local(end,radial,height(1)+across*(r+compression*.41),
      along*(r+1.16+.63*pressure));
  },{flip:true});
  return {shaft,pad,nail};
}

// Press the thenar pad into the near side and displace soft tissue along y.
// Keep the surface outside the package, including its raised circumferential bands.
export function palmSample(rest,k,pressure){
  const row=rest.slice();
  for(let i=0;i<row.length;i+=3){
    const x=row[i]*1000/k+42,y=row[i+1]*1000/k-7,z=row[i+2]*1000/k-88;
    const r=Math.hypot(x,z),p=pressure*gauss((r-39)/10)*gauss((y-6)/27)*gauss((z+17)/21);
    const s=Math.max(32.2,r-9*p)/r;
    row[i]=(x*s-42)*.001*k;
    row[i+1]+=.0025*p*Math.tanh(y/12)*k;
    row[i+2]=(z*s+88)*.001*k;
  }
  return row;
}
