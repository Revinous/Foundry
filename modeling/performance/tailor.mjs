import {Surface,tau,contour,smooth,gauss} from "../character/surface.mjs";
import {sides} from "./motion.mjs";
import {BufferGeometry,Float32BufferAttribute} from "three";

const {sin,cos,PI}=Math;
function sew(surface,profile,k,wrinkle=0,n=30,m=28){
  profile=profile.map(([y,x,z,d=0])=>[y,x,z,d]);
  const bottom=profile[0][0], length=profile.at(-1)[0]-bottom;
  surface.patch(n,m,(u,v)=>{
    const y=bottom+length*v;
    const [x,z,d=0]=contour(profile,y);
    const a=tau*u;
    const fold=wrinkle*(.9*cos(a*12+v*2)+1.6*sin(7*a-2*v)+
      gauss((v-.5)/.139)*5.4*sin(66*v+3*cos(a))+
      gauss((v-.112)/.113)*4.5*sin(88*v+4*sin(a))+
      gauss((v-.862)/.131)*3.2*cos(54*v-2*sin(a)));
    return [k*(x+fold)*sin(a),k*y,k*(d+(z+fold)*cos(a))];
  },{wrap:true});
}

// Keep the knitted collar, rolled edge, darts and brooch from the portrait.
// Turn the lower rows of its cropped shoulder panel into one uninterrupted,
// softly draped garment. Apply the same cutting pattern at each breath key.
export function fitKnit(scene,b,c,drape=0,naturalPose=0){
  const hem=b.eyes/b.k-20;
  const narrow=c.variant==="amber", broad=c.neckRadius-40;
  const old=[[127,51+broad,52],[136,64+broad,61],[148,94,71],[168,139,85],
    [190,185+broad,95],[221,209+2*broad,105],[281,214+2*broad,114]];
  const outline=[[155,112,76,-9],[177,148,85,-8],
    [211,narrow?161:184,94,-5],[255,narrow?149:179,102,-1],
    [310,narrow?153:176,narrow?118:107,narrow?8:-4],
    [376,narrow?145:164,103,-3],[440,narrow?130:158,90,-6],
    [hem-92,narrow?121:148,85,-8],[hem-46,narrow?133:153,95,-7],
    [hem,narrow?161:165,104,-7]];
  function extend(p){
    const result=p.slice();
    for(let i=0;i<p.length;i+=3){
      const y=-p[i+1]*1000;
      if(y<=155)continue;
      const weight=smooth((y-155)/36);
      const v=(y-155)/126;
      // Preserve the shoulder slope, then widen the spacing toward the hem.
      const depth=y+(hem-281)*v*v;
      const [x0,z0]=contour(old,y), [x,z,mid]=contour(outline,depth);
      const sx=p[i]*1000/x0,cz=(p[i+2]*1000+10)/z0;
      const a=Math.atan2(sx,cz);
      const wrinkle=naturalPose*(5.2*gauss((depth-246)/67)*cos(depth*.063+sin(a)*6.1)+
        6.7*gauss((depth-503)/85)*cos(depth*.072+sin(a-.52)*4.82))+drape*(gauss((depth-268)/83)*4.4*sin(depth*.077+4.65*cos(a+.62))+
        gauss((depth-hem+69)/65)*6.4*sin(depth*.11+6.7*sin(a-.49)))+
        gauss((depth-hem+103)/73)*5.6*sin(56*v+4.4*cos(a+.73))+
        1.55*sin(14*a+6*v)+1.22*cos(19*a-3.7*v);
      const fullness=narrow?gauss((depth-313)/52)*gauss((Math.abs(sx)-.44)/.3)*9:0;
      const blend=(from,to)=>from+weight*(to-from);
      result[i]=blend(p[i],sx*(x+wrinkle+naturalPose*9*gauss((depth-209)/41))/1000);
      result[i+1]=-depth/1000;
      result[i+2]=blend(p[i+2],(mid+cz*(z+wrinkle+fullness))/1000);
    }
    return result;
  }
  for(const m of scene.meshes){
    if(!["wool","welt","brass"].includes(m.id))continue;
    m.positions=extend(m.positions);
    const geometry=new BufferGeometry();
    geometry.setIndex(m.indices);
    geometry.setAttribute("position",new Float32BufferAttribute(m.positions,3));
    geometry.computeVertexNormals();
    m.normals=Array.from(geometry.getAttribute("normal").array);
    geometry.dispose();
    const cache=scene.clips[0].meshSamples.find(s=>s.meshId===m.id);
    if(cache)cache.positions=cache.positions.map(extend);
  }
}

export function wardrobe(rig,b,controls,style="straight"){
  const {k}=b,{mesh,material}=rig;
  material("trouser",[.041,.056,.071],.83);
  material("piping",[.065,.075,.08],.62);
  material("oxblood",[.088,.023,.014],.36);
  material("heel",[.012,.011,.009],.66);
  material("buckle",[.73,.382,.107],.28,.93);
  material("hand",controls.skin.map(x=>x*.93),.52);
  const waist=new Surface(),brass=new Surface(),belt=new Surface();
  sew(waist,[[-79,96,76,-9],[-61,149,97,-9],[-24,166,107,-11],
    [13,161,107,-8],[64,133,88,-8]],k,.95,54,22);
  sew(belt,[[-3,166,113,-6],[2,168,115,-6],[33,159,111,-6],[38,156,109,-6]],k,0,70,10);
  for(const y of [1,34])brass.sweep(t=>[k*(t-.5)*49,k*y,k*(110-2*t*t)],1.9*k);
  for(const sign of [-1,1])brass.sweep(t=>[sign*k*24,k*(1+33*t),108*k],1.9*k);
  mesh("pelvisShell","pelvis","trouser",waist);
  mesh("belt","pelvis","oxblood",belt);
  mesh("clasp","pelvis","buckle",brass);

  for(const side of sides) {
    const shoe=new Surface(),sole=new Surface(),trim=new Surface(),laces=new Surface();
    sew(sole,[[-73,48,119,47],[-68,51,123,47],[-54,51,121,47],[-52,48,119,47]],k,0,40,6);
    // Flat actually supported underside, welded heel and toe samples.
    const center=sole.vertex([0,-73*k,47*k],[.5,.5]);
    for(let i=0;i<40;i++)sole.tri.push(center,(i+1)%40,i);
    sew(shoe,[[-56,50,120,46],[-43,51,118,46],[-29,48,108,38],
      [-9,45,78,12],[14,42,57,-5],[56,43,51,-6],[85,42,49,-4]],k,0,44,24);
    for(const y of [0,1,2,3])for(const s of [-1,1]){
      laces.sweep(t=>[(t-.5)*45*k,k*(-19+9*y+s*5*(t-.5)),k*(89-y*13-9*s*(t-.5))],1.5*k,7);
    }
    trim.sweep(t=>[k*51*sin(t*tau),-54*k,k*(47+123*cos(t*tau))],2*k,44);
    mesh(side+"Sole",side+"Foot","heel",sole);
    mesh(side+"Boot",side+"Foot","oxblood",shoe);
    mesh(side+"Laces",side+"Foot","heel",laces);
    mesh(side+"Welt",side+"Foot","piping",trim);
    const sign=side==="east"?1:-1;
    const glove=new Surface();
    if(style==="wrapped"){
      if(sign<0)relaxedHand(glove,k);
      else graspingHand(glove,k);
    }else if(sign<0){
      glove.oval([0,-29*k,0],[21*k,48*k,37*k],20,16);
      for(let f=0;f<4;f++){
        const z=(f-1.5)*17;
        const length=[55,67,78,71][f],curl=[32,29,25,17][f];
        glove.sweep(t=>[k*curl*t*t,-k*(55+t*length),z*k],t=>k*(9-3*t),12,9);
        glove.oval([curl*k,-k*(55+length),z*k],[6*k,7*k,6*k]);
      }
      glove.sweep(t=>[k*17*t,-k*(22+55*t),k*(29+17*sin(t*2))],t=>k*(14-6*t),12,9);
    } else {
      glove.oval([0,0,15*k],[21*k,31*k,37*k]);
      glove.oval([k*14,k*6,k*48],[18*k,40*k,34*k],28,16);
    }
    mesh(side+"Palm",side+"Hand","hand",glove);
    // Each cuff moves with its forearm, near the wrist.
    const seam=new Surface(), band=new Surface();
    const at=-b.lower/k*.91;
    if(style==="wrapped"){
      // Turn the cuff inward until it meets the wrist. The forearm-side
      // connection shares the elbow transform all the way to the target.
      sew(band,[[at-27,17,18],[at-26,29,30],[at-22,34,36],
        [at-15,39,39],[at+25,42,43],[at+32,41,42]],k,.29,32,13);
      const wrist=new Surface();
      const end=-b.lower/k;
      sew(wrist,[[end-16,19,19],[end,24,24],[end+17,25,26],[end+58,28,30]],k,.11,22,8);
      mesh(side+"WristSkin",side+"Elbow","hand",wrist);
    }else sew(band,[[at-18,34,36],[at-15,39,39],[at+25,42,43],[at+32,41,42]],k,0,28,8);
    seam.sweep(t=>[k*39*sin(t*tau),k*(at-11),k*39*cos(t*tau)],1.25*k,32);
    mesh(side+"Cuff",side+"Elbow","knit",band);
    mesh(side+"CuffTrim",side+"Elbow","buckle",seam);
  }
}

// Rest meshes are local to the limb root. The bind palette blends adjacent
// shafts over a band around each joint, keeping silhouette folds continuous.
export function sleeve(rig,b,side,isArm,drape=0,tailoring=0,load=0,naturalPose=0){
  const k=b.k;
  const upper=(isArm?b.upper:b.thigh)/k;
  const full=upper+(isArm?b.lower:b.shin)/k;
  const base=side+(isArm?"Shoulder":"Hip"),joint=side+(isArm?"Elbow":"Knee");
  const nodeId=side+(isArm?"Sleeve":"Leg");
  const arch=isArm ?
    [[-full+9,30,32],[-full+24,36,37],[-full+74,42,44],[-upper-60,52,57],
      [-upper,44,48],[-upper+36,47,50],[-131,54,55],[-57,58,60],
      [-8,56,60],[22,42,45],[40,14,18],[43,3,5]] :
    [[-full+9,58,64],[-full+34,62,66],[-full+128,59,67],
      [-upper-116,64,74,-9],[-upper,59,68],[-upper+73,65,79],
      [-167,77,90],[-67,81,96,-4],[-12,77,88,-6],[42,64,73,-7]];
  const surface=new Surface();
  sew(surface,arch,k,(isArm?.93:1.37)*(1-.83*tailoring),drape?26:22,drape?58:44);
  const fabric=rig.mesh(nodeId,base,isArm?"wool":"trouser",surface);
  const weights=[],delta=[],strain=[];
  for(let i=0;i<fabric.positions.length;i+=3){
    const [x,y,z]=fabric.positions.slice(i,i+3);
    const axis=y*1000/k+upper;
    const w=smooth(.5-axis/144);
    const row=[];
    // Pull the cap medially into the sweater, easing the outer seam down
    // the deltoid. Anchor its top rows to the yoke during shoulder rotation.
    const yoke=naturalPose*smooth((axis-upper+(isArm?110:92))/(isArm?145:123));
    const spread=isArm?43:0;
    if(yoke>0){
      fabric.positions[i]-=(side==="east"?1:-1)*yoke*yoke*k*spread/1000;
      row.push({bone:isArm?"chest":"pelvis",weight:.94*yoke});
    }
    if(w!==1)row.push({bone:base,weight:1-w-.94*yoke});
    if(w!==0)row.push({bone:joint,weight:w});
    weights.push(row);
    const a=Math.atan2(x,z),sign=side==="east"?1:-1;
    const seam=gauss((axis-upper+82)/77)*sin(axis*.09+4*sin(a+.61*sign));
    const tension=gauss((axis+39)/98)*sin(axis*.102+3.7*cos(a+sign*.78));
    const crease=gauss(axis/68)*(.11+.045*cos(axis*.14))+
      drape*(.153*tension+.138*seam+.053*sin(8*a+.024*axis));
    // Concentrate compression on the inside of a flexed joint. The outer
    // surface is under tension, and should not have matching accordion rings.
    const inside=Math.max(0,(isArm?1:-1)*cos(a));
    const bias=axis+sign*16*sin(a)+6*cos(3*a);
    const tuck=gauss((bias+27)/11)-.62*gauss((bias+10)/9)+.55*gauss((bias-9)/15);
    const local=.056*gauss(axis/82)+drape*(.091*tuck*inside+.028*seam+.017*sin(5*a+axis*.009));
    const fall=axis-upper;
    // Local diagonal pull lines at the armhole and groin. Their phase
    // varies around the limb so they do not become horizontal rings.
    const pullLine=gauss((fall+92)/68)*sin(.114*fall+sign*4.2*sin(a+.4));
    const cuff=gauss((fall+full-86)/72)*sin(.091*fall+4*cos(a-.8*sign));
    const biasFold=naturalPose*(.096*pullLine+.081*cuff+inside*.147*tuck);
    const bend=crease*(1-tailoring)+local*tailoring+biasFold;
    delta.push(x*bend,0,z*bend);
    if(load){
      // Directional folds on upper arm / hip, smaller diagonal creases at
      // the inside of the joint. Strain trails the initial squeeze.
      const shoulder=gauss((axis-upper+64)/64);
      const pull=shoulder*(.036+.069*sin(axis*.121+sign*3*cos(a)));
      const pinch=inside*gauss((axis-9)/55)*.078*cos(bias*.188-1.2);
      const radial=(pull+pinch)*(isArm&&sign===-1?.37:1);
      strain.push(x*radial,.003*k*shoulder*sign,z*radial);
    }
  }
  const shapes=[{id:"compression",delta,weight:0}];
  if(load)shapes.push({id:"tension",delta:strain,weight:0});
  return {nodeId,weights,shapes};
}

// The thenar eminence joins a tapered wrist to a broad band of knuckles.
// Separate finger starts overlap the distal palm inside the skin envelope.
function graspingHand(hand,k){
  const rows=[[-19,2,3,0,0],[-7,18,24,0,0],[7,23,29,0,1],
    [33,21,37,2,4],[51,19,40,6,6],[67,15,39,10,7],
    [78,13,37,11,7],[85,7,30,10,6],[87,2,13,9,7]];
  hand.patch(32,37,(u,t)=>{
    const z=-19+106*t,a=u*tau;
    const [width,height,x,y]=contour(rows,z);
    const prominence=gauss((z-68)/12)*1.8*cos(12.5*cos(a));
    return [k*(x+sin(a)*(width+prominence)),k*(y+height*cos(a)),k*z];
  },{wrap:true,flip:true});
  hand.oval([-5*k,14*k,28*k],[16*k,21*k,24*k],20,12);
}

function relaxedHand(hand,k){
  hand.oval([0,-24*k,0],[21*k,47*k,36*k],24,16);
  for(let j=0;j<4;j++){
    const length=[53,66,73,67][j],curl=[.73,.61,.52,.31][j];
    const r=[6.8,7.3,7.9,7.5][j],span=(j-1.5)*16.7;
    const path=t=>{
      const bend=contour([[0,0],[.37,.047],[.68,.32],[1,.84]],t)[0];
      return [k*(length*curl*bend-1.8),-k*(42+length*(t-.26*curl*t*t*t)),
        k*(span*(.85+.45*t)+sin(PI*t)*2.3)];
    };
    hand.sweep(path,t=>k*r*(1.1-.28*t+.093*gauss((t-.43)/.065)),16,10);
    hand.oval(path(1),[.82*k*r,.88*k*r,.85*k*r]);
  }
  const thumb=t=>[k*(2+29*t),-k*(18+49*t),k*(21+25*sin(1.87*t))];
  hand.sweep(thumb,t=>k*(14.5-6*t),14,10);
  hand.oval(thumb(1),[8.4*k,9.1*k,8.7*k]);
}
