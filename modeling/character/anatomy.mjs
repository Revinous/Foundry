import {profileDisplacement,fitDepth} from "./measurements.mjs";
import {sculptLips} from "./lips.mjs";
import {contour, smooth, gauss as g, tau, mix,clip} from "./surface.mjs";
import {facialUV} from "./paint.mjs";
const {sin,cos,abs,sqrt,PI}=Math;

// Milestones in mm. The inner canthi, mouth opening and jaw deform from
// these same rest coordinates for both identities.
export function anatomy(c){
  const {jawWidth:j,browDepth:b,eyeOffset:e,age,noseWidth:n,chin}=c;
  const rings=[
    [-105,0,48,48],[-102,14,34,64+chin],[-97,24,19,70+chin],
    [-87,j*.71,-11,73+chin],[-76,j*.87,-29,73+chin/2],
    [-62,j,-47,76],[-43,58+j*.045,-68,76.8],
    [-22,68,-85,79.5],[-9,69,-92,79],[8,68,-98,80],
    [21,68,-102,82],[42,70,-101,82],[69,67,-90,73],
    [89,56,-73,55],[102,41,-58,40],[111,23,-40,20],[115,0,-11,-11]
  ];
  if(c.facialPlanes){
    // Shape the entire mandibular silhouette rather than rounding the render.
    // Keep the vertex rows continuous through the chin and angle of the jaw.
    for(const row of rings){
      const y=row[0];
      row[1]+=c.facialPlanes*(3.4*g((y+76)/14)+2.2*g((y+53)/17)-1.55*g((y+18)/16));
    }
    rings[0][1]=0;
    rings.at(-1)[1]=0;
  }
  if(c.softTissue){
    // A continuous profile from temple to mandibular angle. Preserve the
    // polar rows, identity parameters and scale. Shape before tessellation.
    for(const row of rings.slice(1,-1)){
      const y=row[0],mass=c.softTissue;
      row[1]+=mass*(3.1*g((y+68)/17)+1.34*g((y+89)/9)-1.22*g((y+15)/16));

    }
  }
  const nose=[
    [-51,0],[-44,1.5],[-41,5.3],[-37.5,11.9],[-33,20.2],[-29,19],
    [-21,13],[-10,9.6],[1,5.25],[16,1.5],[30,0]
  ];
  const cheek=(x,y)=>g((abs(x)-38)/24)*g((y+24)/19);
  function relief(x,y){
    const a=abs(x);
    const q=(xx,yy,w,h)=>g((a-xx)/w)*g((y-yy)/h);
    const tip=contour(nose,y)[0]*g(x/(n*(7.1+2.5*g((y+29)/13))));
    const ridge=3*q(0,-13,15.5,23);
    const wing=8.23*q(11*n,-35,6.3*n,6.3)+3.78*q(0,-41,3,5);
    // The philtral columns spread toward the bow and fade into the lip cushion.
    const medial=mix(1.68*q(3.6,-49,2.1,5),
      .62*q(3.7-.14*(y+49),-49,2.9,6.4),(c.facialPlanes||0)*smooth((-33-y)/7));
    const nasolabial=(1+age*.55)*q(18*n-.43*(y+42),-45,2.5,13);
    const eye=5.9*q(e,1,17.3,10.5)+3.41*q(e-16,-1,5,7);
    // The lateral orbit curves forward from the temple, supporting the outer
    // canthus. A purely elliptical skull exposes the side of the eyeball.
    const canthus=10.2*q(e+15,1,12.8,24);
    const arch=b*q(e,13,21,9);
    const cupid=5.9*q(0,-57,22.8,11)+medial-1.8*q(22,-56,4.5,5);
    const topography=2.84*q(0,-86,19,11)-1.74*q(0,-73,19,6)
      -1.47*q(51,-52,13,19)+4.7*cheek(x,y)+1.6*q(48,-9,14,11)
      -1.4*q(53,11,9,19)+.72*q(24,-11,13,4)-.4*age*q(29,-9,13,1.6);
    const uneven=.67*g((x-31)/15)*g((y+9)/21)-.48*g((x+31)/19)*g((y-16)/9);
    const bridge=2.46*q(6*n,-31,7.5,6)-1.78*q(7.7*n,-38.2,3.6,1.7)
      -1.14*q(16*n,-36,2.9,4.7)+1.11*q(0,-37,4.4,4.1)-1.46*q(0,-32,5.5,4.2);
    const softness=1.16*q(42,-51,14,18)+.92*q(30,-67,18,12)
      -.74*q(0,-61,19,6)-.37*q(20,-58,6,3)+.43*q(38,-14,18,5);
    let surface=tip+ridge+wing+cupid+topography+arch-eye+canthus-nasolabial+uneven+c.facialDetail*(bridge+softness);
    if(c.facialPlanes){
      // Reduce the front-facing shelf from the nasal bridge into the infraorbital
      // plane. Fade before the eye aperture. The rim and lips use this same field.
      const malar=-3.4*q(13,-17,13,13)-2.4*q(35,-22,17,11)
        +1.15*q(46,-20,8,9)-1.3*q(29,-11+.23*(a-22),12,3.8);
      const side=Math.sign(x);
      const ala=7.9*n+side*.29;
      const alarFold=-1.25*q(16*n,-36,2.7,5)+1.2*q(12*n,-36,4.8,3.6)
        -2.55*q(ala,-39.2+.14*(a-ala),3.55,1.63)+.96*q(0,-40,2.4,4);
      const bridgePlane=-2.57*q(0,-5,10.5,18)-1.83*q(7*n,-28,5,8)
        +.84*q(0,-30,5.5,3.6)-.53*q(0,-32,2.3,3.1);
      // A continuous lower-face mass, with a fold under the lower lip,
      // counteracts the receding jaw on the oblique view.
      const support=2.28*q(0,-53,22,11)+2.1*q(21,-56,16,12)
        -1.21*q(23+.22*side,-60,4,4)+3.35*q(10,-68,26,9)
        -1.6*q(0,-74,14,3.4)+3.45*q(3,-84,22,10)+2.08*q(32,-66,13,15)
        +.52*g((x+26)/9)*g((y+43)/12);
      const orbitalMask=1-smooth((a-12)/6)*smooth((51-a)/9)*smooth((y+16)/10);
      // A recessed vestibule beneath a low alar arch. Depth and surrounding
      // soft tissue share a skewed local axis so the two sides are not stamps.
      const run=(a-ala)/(4.05*n),rise=(y+39.1-.38*side-.7*run+.48*run*run)/2.05;
      const vestibule=-2.3*g(run)*g(rise)+1.66*g((Math.hypot(run,rise)-1.27)/.59)*g((rise-.4)/1.5);
      const pillars=.14*q(4.1,-48,2,6)-.19*q(0,-50,3.2,5)+
        .6*q(11.8,-40,4.4,5)-.91*q(16.7,-47+.49*(a-16),3.2,8)-
        .88*q(19,-58,3.8,5.1)+.8*q(16,-63,10,3.1);
      surface+=c.facialPlanes*(.74*malar+alarFold+.8*bridgePlane+.76*support+vestibule+pillars)*orbitalMask*
        (1-q(0,-33,3.5,2.8))*smooth((y+104)/10);
    }
    if(c.softTissue){
      // Transition from the nasal root into the lower lid. Broad fields
      // avoid inscribing the orbit or nasolabial crease as a sharp groove.
      const midface=-2.37*q(14,-13,17,17)-1.72*q(34,-21,21,11)
        -1.61*q(44,-6,15,21)-1.94*q(2,1,10,17)
        +1.55*q(e+3,-13,16,7)+.78*q(e-4,-8,12,5);
      const chinPad=2.66*q(3,-71,23,9)+1.97*q(7,-89,17,9)
        +2.22*q(30,-64,17,16)-1.06*q(1,-78,20,7);
      const muzzle=2.16*q(2,-50,18,10)+1.44*q(14,-45,10,6)
        +1.11*q(19,-54,9,10)-.63*q(4,-49,3,5)+.24*q(0,-50,2,4)
        -1.67*q(8*n,-31,5.9,6)+1.24*q(13*n,-39,4.6,3.2);
      surface+=c.softTissue*(midface+chinPad+muzzle)*
        (1-q(0,-33,4,3))*smooth((y+104)/9);
    }
    if(c.nasalForm){
      // Work in millimetres, relative to each wing. Round the angular
      // bridge profile and hollow each tilted naris inside its own rim.
      const side=Math.sign(x), wingX=a/n, line=-38.9+.28*side+.24*(wingX-8);
      const bore=g((wingX-8.25)/4.24)*g((y-line)/1.68);
      const sill=g((wingX-8.1)/5.06)*g((y-line+1.92)/1.65);
      const ala=q(12.8*n,-34.2+.23*side,5.1*n,4.9);
      const dome=q(3*n,-32,6.42*n,5.4);
      const root=q(0,-17,10*n,18), column=q(.5,-40.7,2.85,4.1);
      const blend=q(0,-32,17*n,10);
      const rounded=19.3*g(x/(10.1*n))*g((y+31)/12.2)+6.6*root;
      surface+=c.nasalForm*smooth((y+55)/6)*(1-q(0,-33,5.6,4.6))*(.56*blend*(rounded-tip)+
        1.16*ala+.92*dome+1.49*column-2.84*bore+1.1*sill-
        .96*q(17*n,-35.9,2.3,5.3)-.67*q(0,-47,3.1,4.6)+.61*q(4,-48,2.4,4.9));
    }
    if(!c.portraitAnatomy)return surface;
    // Support the lids *outside* the aperture. The voluminous upper cheek
    // slopes into a shallow tear trough rather than a circular socket.
    const orbit=3.2*q(e+1.8,-8,13,4.9)+2.9*q(e,8.4,13.5,5.2)+
      1.18*q(e+13,-4,8,8)-.72*q(e-7,-11+.37*(a-e),7,1.9)+
      1.37*q(e-10,13,15,8);
    // Separate the nose's alar rim, columella and tip without scaling the
    // head or moving the tip landmark. Offset each opening independently.
    const nostril=7.65*n+.24*Math.sign(x);
    const alar=2.14*q(12*n,-34,4.6,4.25)-3.27*q(nostril,-39+.17*(a-nostril),3.7*n,1.88)
      +1.78*q(0,-40.1,2.84,4.5)-1.92*q(16*n,-37,1.96,5.3)
      +1.58*q(5*n,-32,5.1,4.2)-1.6*q(0,-44,6.44,2.33);
    const cushion=1.73*q(13,-53,9,6)+1.58*q(0,-65,16,6)
      -.91*q(0,-70,14,3.3)+1.76*q(29,-46,15,16)-.62*q(25,-57,3.4,5.6);
    const retainTip=1-q(0,-33,2.81,2.45);
    // Avoid stacking several independent narrow depressions at the ala.
    // Blend the sill and lateral cartilage onto one continuous dome.
    const sculpt=surface+c.portraitAnatomy*(orbit+alar+cushion)*retainTip*smooth((y+85)/12);
    if(!c.production)return sculpt;
    const w=c.production.alarSoftness;
    const shell=topography+ridge+cupid+uneven+arch-eye+canthus+tip+
      9.3*q(10.7*n,-34,7.3*n,7.6)+4.1*q(0,-40,3.4,5.3)-
      4.2*q(nostril,-38.3+.28*(a-nostril),3.9*n,2.45)-
      1.35*q(16.8*n,-35,2.8,6.2)-.5*nasolabial;
    return mix(sculpt,shell,w*q(10*n,-36,12.5,9));
  }
  // Smooth the alar dome using the same physical field at both mesh
  // densities. Keep the nasal landmark by restoring only the low-frequency
  // loss at the apex. Do not smooth the nostril sill or the wing crease.
  function domeDelta(x,y,value){
    return (relief(x-2.65,y)+relief(x+2.65,y)+relief(x,y+2.25)+relief(x,y-2.25))/4-value;
  }
  const apex=c.nasalForm?domeDelta(0,-33,relief(0,-33)):0;
  function depth([w,back,front],x,y,f){
    const support=c.softTissue?c.softTissue*(6.65*g((y+83)/21)+2.04*g((y+57)/14))*smooth((-33-y)/16)*smooth((y+105)/8):0;
    const base=mix(back,front+support,(1+f)/2);
    if(f<=0||!w)return base;
    let value=relief(x,y);
    if(c.nasalForm&&abs(x)<19&&y>-39&&y<-12){
      const weight=smooth((19-abs(x))/12)*smooth((y+39)/4.6)*smooth((-12-y)/11);
      value+=c.nasalForm*weight*(domeDelta(x,y,value)-apex*g(x/9)*g((y+33)/6));
    }
    if(rootCorrection&&y>-33&&y<17){
      const t=(y-5)/(y<5?38:12);
      value+=rootCorrection*(1-t*t)**2*g(x/8.8);
    }
    if(registered)value+=registered(x,y);
    return base+f*6*(x/w)**2+smooth(f*3)*value;
  }
  function profile(a,y){
    const r=contour(rings,y),x=r[0]*sin(a);
    return [x,y,depth(r,x,y,cos(a))];
  }
  function z(x,y){
    const r=contour(rings,y);
    return depth(r,x,y,sqrt(Math.max(0,1-(x/r[0])**2)));
  }
  let rootCorrection=0,registered=null;
  rootCorrection=profileDisplacement(c,y=>z(0,y));
  registered=fitDepth(c,z);
  const center=s=>[s*e,s*.24,63.25];
  const marks={
    leftGlobe:center(-1),rightGlobe:center(1),nasalTip:[0,-33,z(0,-33)],
    jawPivot:[0,-30,4],chin:[0,-87,z(0,-87)],neckPivot:[0,-66,0],
    rightEar:[70,-8,0],leftEar:[-70,-8,0]
  };
  return {profile,z,center,marks,cheek};
}

export function cranium(part,c,model){
  const {profile,z,center}=model;
  const extra=c.facialPlanes?(c.detail==="portrait"?48:16):0;
  part("face").patch(168+Math.round(c.facialDetail*48)+extra,129+Math.round(c.facialDetail*40)+extra,(u,v)=>{
    const a=tau*u-(.504+.123*c.facialDetail)*sin(tau*u);
    return profile(a,mix(-105,115,v));
  },{wrap:true,poles:true,uv:facialUV});
  for(const s of [-1,1]){
    const auricle=part("dermis"), recess=part("ear");
    const h=c.age*1.35;
    auricle.oval([s*69,-9,0],[10.6,28+h,10.3],28,18,-s*.16);
    recess.oval([s*72,-7,8.4],[6,17+h,3.36],22,13,-s*.17);
    auricle.sweep(t=>{
      const a=t*5.5-2.1;
      return [s*(70+8*cos(a)+3*sin(a)),-9+(22+h)*sin(a),7.6];
    },t=>2.18-.52*t,34,9);
    auricle.sweep(t=>[s*(71.4+2.1*sin(5*t)),-23+25*t,11.1],1.25,19,6);
    auricle.sweep(t=>[s*(70.1+5.2*t),-2+8*t,11],t=>1.18-.83*t,11,6);
    auricle.oval([s*67.7,-11,10],[3.7,5.2,3]);
    recess.oval([s*70.4,-10.8,10.6],[2.78,5.6,1.9]);
    part("crease").sweep(t=>{
      if(c.nasalForm){
        const x=s*(4.3+7.75*t)*c.noseWidth, run=2*t-1;
        const old=mix(-39.7+2.3*sin(PI*t)-t*.36,-39.25+1.34*t+.39*sin(PI*t)+s*.13,c.portraitAnatomy);
        const line=mix(old,-39.1+.38*s+.7*run-.48*run*run,c.facialPlanes||0);
        const y=mix(line,-38.9+.28*s+.24*(Math.abs(x)/c.noseWidth-8),c.nasalForm);
        const arch=(c.production?.alarSoftness??0)*(.78*sin(PI*t)-.14);
          return [x,y+arch,z(x,y+arch)+mix(.12-1.35*(c.facialPlanes||0),-.08,c.nasalForm)];
      }
      const x=s*(4.3+7.75*t)*c.noseWidth,y=mix(-39.7+2.3*sin(PI*t)-t*.36,
        -39.25+1.34*t+.39*sin(PI*t)+s*.13,c.portraitAnatomy);
      if(c.facialPlanes){
        const depth=c.facialPlanes,run=2*t-1;
        const line=mix(y,-39.1+.38*s+.7*run-.48*run*run,depth);
        return [x,line,z(x,line)+.12-1.35*depth];
      }
      return [x,y,z(x,y)+.12];
    },t=>(.1+(.92+.38*c.portraitAnatomy)*sin(PI*t))*(1-.65*(c.facialPlanes||0))*(1+.29*(c.nasalForm||0))*(1+.75*(c.production?.alarSoftness??0)),19,7);
    if(c.jewelry){
      const gold=part("gold");
      gold.oval([s*69,-31,9],[2.24,2.24,2.24]);
      gold.sweep(t=>[s*69+5.7*sin(t*tau),-40+10*cos(t*tau),8-s*7*sin(t*tau)],.78,36,6);
      gold.sweep(t=>[s*69,-49-6*t,8],.5,4,6);
      part("jade").oval([s*69,-56.8,8],[3.4,5.7,3.4]);
    }
  }
  // Neck remains below the mandibular angle. Deform the exposed section
  // at the jaw joint, keeping the sweater contact ring at rest.
  part("neck").patch(62,18,(u,v)=>{
    const a=u*tau;
    const w=c.neckRadius+4*g(v/.3)-4*sin(PI*v)+3*g((v-.76)/.24)+
      c.portraitAnatomy*(4.25+1.91*cos(2*a))*g((v-.58)/.25);
    const cord=1.75*g((abs(sin(a))-.45-.25*v)/.17)*sin(PI*v);
    return [(w+cord)*sin(a),-175+137*v,-11+8*v+(w+3+cord)*cos(a)];
  },{wrap:true});
}

export function mouth(part,c,{z}){
  const half=c.mouthWidth/2;
  const anatomy=c.portraitAnatomy;
  const seam=x=>-59.7+(2.94-2.24*anatomy)*(x/half)**2+.68*g(x/3.9)-.46*g((abs(x)-9)/6)-x*.017+
    anatomy*(.28*sin(.39*x)-.43*g((x+12)/7));
  if(c.version===2)return sculptLips(part,c,z,seam);
  for(const up of [-1,1]){
    part(up>0?"lip":"blush").patch(68,15,(u,v)=>{
      const x=(u-.5)*2*half,a=abs(x),h=sin(PI*u)**.67;
      const w=c.fullness*(up>0?4.7+2.4*g((a-6)/4.6):7.3)*(1+.19*c.facialDetail);
      const t=up>0?v:1-v;
      const y=seam(x)+up*t*(h*w*(1+anatomy*(up>0?.075:-.13))+.14);
      const ridges=.077*sin(x*4.8+sin(x*.5)+t*.7)+.052*sin(x*7);
      const volume=2.63*sin(PI*t)+2.37*(1-t)+ridges;
      const feather=c.facialDetail*(.45*sin(PI*t)+1.71*t**3);
      const tissue=(1-smooth((t-.19)/.87))*(1.91+1.23*sin(PI*t)+ridges)*
        (.84+.19*(up>0?g(x/6):g((a-7)/6)));
      const base=mix(volume-feather,tissue,anatomy);
      if(!c.vermilion)return [x,y,z(x,y)+h*base-.14];
      // Keep both margins on the same contact line, preserving the oral opening.
      // Roll the exposed tissue back into the face with paired upper peaks and
      // a broad, slightly asymmetric lower cushion.
      const arch=up>0?1.03*g((a-5.9)/3.3)-.58*g(x/3):1.62*g((x+.6)/12);
      const level=y+up*c.vermilion*h*t*arch;
      const lobe=up>0?.83*g(x/4.5)+.44*g((a-9)/5):1.06*g((a-5)/8);
      const curve=(1-smooth((t-.48)/.52))*(1.53+(.93+lobe)*sin(PI*t)+.42*lobe+.35*ridges);
      return [x,level,z(x,level)+h*mix(base,curve,c.vermilion)-.14];
    });
  }
  part("seal").sweep(t=>{
    const x=(2*t-1)*half;
    return [x,seam(x),z(x,seam(x))+(2.35-.54*anatomy)*sin(PI*t)**.67+.02];
  },t=>(.22+.29*sin(PI*t))*(1-.43*c.facialDetail)*(1-.21*anatomy),57,6);
  // Visible inner lip when the jaw relaxes. No speech or teeth are implied.
  part("innerLip").patch(58,6,(u,v)=>{
    const x=(2*u-1)*half,y=seam(x)+(v-.5)*(.15+3.8*sin(PI*u));
    return [x,y,z(x,y)+sin(PI*u)**.74*.94];
  });
}
