import { gauss as g, mix, smooth, clip, tau, sequence } from "./surface.mjs";
const {sin,cos,PI,sqrt}=Math;
export const radius=14.45, irisRadius=6.03, halfOpening=12.92;
const sphereZ=(x,y)=>sqrt(Math.max(0,radius**2-x*x-y*y));
export const sideName=s=>s===-1?"left":"right";

// All three optical surfaces share the same local origin. Aiming moves them
// together via an eye joint and never bakes a highlight into the albedo.
export function globes(part,c,model){
  const response=c.eyeResponse??0;
  for(const sign of [-1,1]){
    const [cx,cy,cz]=model.center(sign);
    const name=sideName(sign);
    const white=part(name+"White");
    white.patch(c.refract?192:88,c.refract?96:48,(u,v)=>{
      const a=u*tau,latitude=(v-.5)*PI;
      const x=cos(latitude)*sin(a)*radius,y=sin(latitude)*radius;
      const zz=cos(latitude)*cos(a)*radius;
      if(c.refract&&zz>0){
        const bed=3.06*(1-smooth((Math.hypot(x,y)-4.91)/1.02));
        return [cx+x,cy+y,cz+zz-bed];
      }
      const cavity=zz>0 ? 2.6*(1-smooth((Math.hypot(x,y)-5.9)/.62)) : 0;
      // Recess the transition behind the iris. With a latitude grid a
      // sub-millimetre step here can cross the iris on an oblique gaze.
      const cone=zz>0 ? 3.03*(1-smooth((Math.hypot(x,y)-6.17)/.75)) : 0;
      // Spread the return from the recessed iris bed over the limbus
      // instead of a near-vertical ledge at the edge of the cornea.
      const detail=(c.ocularDetail||0)*response;
      const returnDepth=zz>0?2.75*(1-smooth((Math.hypot(x,y)-5.39)/2.19)):0;
      return [cx+x,cy+y,cz+zz-mix(mix(cavity,cone,response),returnDepth,detail)];
    },{wrap:true,poles:true,uv:([x,y])=>[.5+(x-cx)/(2*radius),.5-(y-cy)/(2*radius)]});
    // A thin closed refractive cap above the recessed iris.
    if(!c.refract)part(name+"Cornea").patch(56,30,(u,v)=>{
      const a=u*tau, q=(v-.5)*PI;
      const r=6.38*cos(q);
      // Increase anterior curvature without changing radius or apex. The
      // matching iris recession below retains the inner clearance at the rim.
      // Steepen only the central anterior surface. The posterior remains
      // smooth and clear of the iris. Retain both rim and apex positions.
      const shell=c.orbitalSkin==="continuous";
      const detail=(c.ocularDetail||0)*response;
      const curvature=mix(mix(.033+.019*c.eyeClarity,shell?.047:.052,response),.043,detail);
      const front=response*(shell?.012:.019)*r*r*(1-(r/6.38)**2)*Math.max(0,sin(q))
        +detail*.014*r*r*(1-(r/6.38)**2)**2;
      return [cx+r*sin(a),cy+r*cos(a),cz+radius+.064-r*r*curvature+.491*sin(q)-front];
    },{wrap:true,poles:true,flip:true});
    for(const [label,outer,offset] of [["Iris",irisRadius,0],["Pupil",c.pupil,.055]]){
      part(name+label).patch(53,12,(u,v)=>{
        const x=outer*.9999*(2*u-1);
        const y=(2*v-1)*sqrt(outer*outer-x*x);
        if(c.refract){
          // Compensate the physical disk radius for entrance pupil
          // magnification. Material coordinates remain in disk space.
          return [cx+x*.892,cy+y*.892,cz+radius-2.34+offset+.07*g((Math.hypot(x,y)-4)/.78)];
        }
        const shape=radius-1.52+.004*(x*x+y*y)-c.eyeClarity*(.54+.012*(x*x+y*y));
        const r=Math.hypot(x,y);
        // A shallow iris collarette and depressed pupil well. Apply the
        // same profile to both layers to keep the pupil ahead of the iris.
        const bed=radius-2.16-.008*r*r+.076*g((r-4.1)/.68)-.10*g(r/2.8)
          +(c.orbitalSkin==="continuous"?.4*g(r/4.8):0);
        return [cx+x,cy+y,cz+mix(shape,bed,response)+offset-
          response*(c.ocularDetail||0)*(.27*g(r/3.2)-.11*g((r-4.36)/.67))];
      },{uv:([x,y])=>{
        const d=2*irisRadius*(c.refract?.892:1);
        return [.5+(x-cx)/d,.5-(y-cy)/d];
      }});
    }
  }
}

export function eyelids(part,c,model,closed=0,lookY=0,smile=0,horizontal=null){
  const response=c.eyeResponse??0;
  for(const s of [-1,1]){
    const [cx,cy,cz]=model.center(s);
    const gaze=typeof lookY==="function"?lookY(s):lookY;
    const anatomy=c.portraitAnatomy;
    // Follow the horizontal excursion of the cornea in local millimetres.
    // u runs nasal to temporal on *both* sides. Keep the canthi and
    // blink seal independent of the eye rotation.
    const offset=horizontal?s*horizontal(s)*radius/(2*halfOpening):0;
    // Keep the lid above the globe even at the canthi, where the orbital skin
    // can sit behind the eye. Include room for the rotating corneal cap.
    const outside=(x,y,z,d)=>[x,y,Math.max(z,
      cz+sqrt(Math.max(0,(radius+d)**2-(x-cx)**2-(y-cy)**2)))];
    const lift=(u,upper)=>{
      const arc=sin(PI*u)**(.87-.17*anatomy);
      const edge=cy+c.cant*(u-.5);
      const effort=c.expression*smile;
      const open=upper ? (4.96+.89*cos(PI*u))*c.aperture+1.76*gaze-
        effort*(.54+.21*s+.51*u)
        :-3.28*c.aperture+.85*gaze+.62*smile+effort*(.46+.97*u+.15*s);
      const relaxed=upper?.28*s-.39-.39*cos(PI*u*2)+.32*sin(2*PI*u):
        .34+.21*s+.27*sin(2*PI*u)+.22*smile;
      // The expressive rim meets its mate at full closure. Retain the
      // historical overlap only for playback of legacy neutral portraits.
      const canthus=anatomy*(upper?.34+.53*cos(PI*u):-.44+.39*cos(PI*u));
      // The upper margin crests just nasal to the iris centre. The
      // lower one reaches its trough farther out, rising at the duct.
      // Cover the poles of the iris at rest. Keep both canthi fixed.
      const margin=upper?-.59+.49*cos(u*PI)-.18*g((u-.82)/.16)+.08*s:
        .24+.58*cos(u*PI)+.14*g((u-.16)/.12);
      const start=open+c.eyeClarity*relaxed+canthus+response*margin;
      if(c.orbitalSkin==="continuous"){
        // Close tangentially at both corners. Retain a fine wet contact line
        // rather than collapsing two indexed rows of scattering skin.
        const seal=-1.76*arc**2.4+(upper?.045:-.045);
        // During a downward glance the trailing upper edge can dip
        // below the outer canthus. Keep a positive cushion at the ends.
        const guard=.58*(1-smooth(arc/.52));
        const relaxed=start+(c.ocularDetail||0)*response*(upper?
          .57+.26*cos(PI*u)-.19*g((u-.84)/.15):-.19+.28*cos(PI*u)-.29*g((u-.69)/.18));
        const detail=c.lidContour||0;
        // A nasal peak on the upper lid and a shallow temporal trough on
        // the lower. Both edges converge on the same blink seal.
        const follow=g((u-.5-offset)/.32)-g((u-.5)/.32);
        // Ease the nasal shoulder of the arch. A rotating cornea should
        // clear the lower rim even as it approaches the inner canthus.
        // Cancel the excess cant accumulated by the layered rim profiles.
        const lowerSweep=g((u-.39)/.32);
        const marginHeight=relaxed+detail*(upper?
          -1.34+.72*follow-.21*s-.87*cos(PI*u)+.52*g((u-.61)/.27):
          -.28-.72*follow-1.23*lowerSweep+.59*g((u-.74)/.21)-.20*s);
        // The wider reconstructed fissure also stretches the lid over
        // the lateral cornea. Keep a relaxed cover above the pupil.
        const cover=(c.referenceFit||0)*(upper?
          -.83*g((u-.53-offset*.65)/.38)+.24*cos(u*PI):
          .38*g((u-.59)/.32)-.26*cos(PI*u));
        // Preserve the canthi and the shared seal. Move the relaxed tarsal
        // margins along the globe, including the wet edge and lash roots.
        const drape=(c.production?.lidCover??0)*g((u-.49)/.38);
        const rest=upper?Math.max(guard,marginHeight+cover-1.22*drape):Math.min(-guard,marginHeight+cover+.56*drape);
        return edge+arc*mix(rest,seal,closed);
      }
      const seal=-1.76+(c.expression||anatomy?0:(upper?-.08:.08)*(1-response));
      return edge+arc*mix(start,seal,closed);
    };
    function shape(u,upper,v){
      const sign=upper?1:-1, arc=sin(PI*u);
      const x=cx+s*(2*u-1)*(c.fittedRim===undefined?halfOpening+v*4.9-.52*anatomy:c.fittedRim+v*4.9);
      const y=lift(u,upper)+sign*v*(1.8+(upper?9.5+7.5*closed:8)*arc**.58);
      const depth=model.z(x,y);
      const globe=cz+sphereZ(x-cx,y-cy);
      const wet=globe+.98+.14*clip(arc*5)+.18*sin(v*PI);
      const crease=upper?(.63+.27*c.eyeClarity)*g((v-.48-.09*c.eyeClarity*(u-.5))/.121)*(1-closed):
        .14*g((v-.67)/.16);
      const drape=mix(wet,depth-.18,smooth((v-.18+.06*anatomy)/(.82-.17*anatomy)));
      const soft=c.expression*(upper?.64*g((v-.31)/.15)-.21*g((v-.66)/.13):
        .61*g((v-.43)/.25)+smile*.63*g((v-.56)/.18));
      const fold=anatomy*(upper?.45*g((v-.25)/.12)-.28*g((v-.53)/.068)*(1-closed):
        .36*g((v-.34)/.19)-.26*g((v-.53-.15*(u-.5))/.11));
      // Preserve a fleshy rim as the crease folds under the upper
      // drape. Fade it before the outer boundary and on full closure.
      const pad=upper?(.51*g((v-.18)/.14)-.37*g((v-.42+.08*u)/.086)+
        .54*g((v-.6)/.19))*(1-closed):.27*g((v-.17)/.14)-.22*g((v-.49)/.15);
      const contact=1-response*closed*(1-smooth(v/.22));
      const surface=Math.max(globe+.88,drape+(soft+fold-crease+response*pad)*arc*contact);
      const legacy=mix(depth-.09,surface,clip(arc*6)*(1-smooth((v-.78)/.22)));
      if(!response)return outside(x,y,legacy,.86);
      // Instead of cutting the projected lid through the cheek at a steep
      // angle, relax the return tangent over a small strip of orbital skin.
      const clearance=surface-depth;
      const feather=mix(upper?1.24:1.73,1.49,closed);
      const h=clip(.5+.5*clearance/feather);
      const rounded=clearance>=feather?clearance:feather*h*h;
      const roll=contact*arc*(upper?.36*g((v-.092)/.091):
        .19*g((v-.08)/.11)+.14*g((v-.33)/.18));
      const foldback=smooth((v-.34)/.53);
      const merged=depth-.13+(rounded+.1+roll)*(1-foldback)*smooth(arc*5);
      const detail=(c.lidContour||0)*arc*(1-smooth(v/.25));
      const edge=mix(legacy,merged,response);
      const fit=cz+sqrt(Math.max(0,(radius+1.02)**2-(x-cx)**2-(y-cy)**2));
      return outside(x,y,mix(edge,fit,.7*detail),.86);
    }
    for(const upper of [true,false]){
      part(upper?"lid":"lower").patch(44,17,(u,v)=>{
        const t=upper?v:1-v,r=s===1?u:1-u;
        if(c.orbitalSkin!=="continuous")return shape(r,upper,t);
        // The named tissue chart now follows the narrow moist margin.
        // Its first edge is also the facial skin's innermost loop.
        const [x,y,z]=shape(r,upper,0);
        const taper=1-(c.lidContour||0)*(.79-.39*sin(PI*r)+.06*cos(PI*3*r));
        return [x,y+(upper?1:-1)*.31*t*taper,z-.32*t+.12*sin(PI*t)];
      });
      part("waterline").patch(44,3,(u,v)=>{
        const [x,y,z]=shape(s===1?u:1-u,upper,0);
        const t=upper?1-v:v;
        const taper=1-(c.lidContour||0)*(.82-.27*sin(PI*u)+.067*cos(PI*3*u));
        const width=c.orbitalSkin==="continuous"?(upper?-.26:.21+.076*sin(PI*u)):
          upper?-.27:.27+response*.12*sin(PI*u);
        const wetWidth=width*(1-.18*response*cos(PI*u))*(1+(c.ocularDetail||0)*response*
          (upper?.19:.36+.18*sin(PI*u)));
        return outside(x,y+t*wetWidth*taper*(c.expression||anatomy?1-closed:1-response*closed),
          z-t*.52+.095*response*sin(PI*t),mix(.91,.86,response));
      });
    }
    part("tear").sweep(t=>{
      const p=shape(.025+t*.94,false,.012);
      const wet=(c.ocularDetail||0)*response*sin(PI*t);
      return [p[0],p[1]+.18*wet*(1-closed)*(1-.51*(c.lidContour||0)),p[2]+.078*wet];
    },t=>
      mix(.066+.092*sin(PI*t)+c.eyeClarity*(.031+.047*g((t-.16)/.13)),
        .034+(c.orbitalSkin==="continuous"?.119:.072)*sin(PI*t)*(1-(c.lidContour||0)*(.54+.23*cos(PI*3*t)))+.064*g((t-.15)/.21)+
        (c.ocularDetail||0)*(.038+.061*g((t-.18)/.23))*sin(PI*t),response),34,5);
    const [ix,iy,iz]=shape(.04,false,0);
    const duct=part("corner");
    if(!response)duct.oval([ix,iy+.35,iz],[1.84,1.12,.77],13,7);
    else{
      // Follow the tangent at the inner canthus. An axis-aligned oval
      // penetrates the rotating sclera at its temporal end.
      const angle=Math.atan2(ix-cx,iz-cz);
      duct.patch(13,7,(u,v)=>{
        const b=PI*(v-.5),a=u*tau;
        const dx=1.42*cos(b)*sin(a),dz=.28*cos(b)*cos(a);
        const x=ix+dx*cos(angle)+dz*sin(angle);
        const y=iy+.35-response*.18+.73*sin(b);
        const z=iz+dz*cos(angle)-dx*sin(angle);
        return outside(x,y,z,.76);
      },{wrap:true,poles:true});
    }
    const line=u=>{
      const [x,y,z]=shape(u,true,.025);
      return [x,y,z+.18];
    };
    part("lash").sweep(line,u=>mix(.052+(.45-.18*anatomy)*sin(PI*u)**.6,
      .029+(.107+.028*sin(29*u+s)+.108*(c.ocularDetail||0))*sin(PI*u)**.74,response),36,6);
    const random=sequence(c.seed+s+12);
    const lashes=response?78:46;
    for(let i=0;i<lashes;i++){
      const jitter=response*.004*sin(i*12.23+s);
      const u=.095+(response?.85*i/(lashes-1):i*.0187)+jitter,[x,y,z]=line(u);
      const mature=(c.follicleFit||0);
      const bundle=sin(23*u+1.36*sin(15*u+s));
      const length=(2.7+1.5*random()+response*2.4)*sin(PI*u)**.46*(1+response*(.1*u+.18*sin(i*.69)))*
        (1+mature*(.15*bundle-.16+.11*cos(91*u)));
      const theta=.48+random()*.34+response*(.27*u+.21*sin(i*3.6))
        +(c.ocularDetail||0)*response*(.17+.17*cos(35*u+s));
      part("lash").sweep(t=>[x+s*t*(3.3*u-.7+mature*(.9*bundle-.21*cos(72*u))),y+(theta*t*t*(1-closed)-(.13+.31*response)*t-.67*closed*t)*length,z+t*length*.83],
        t=>.013+(.1-.025*response+.038*response*(c.ocularDetail||0))*(1-t),4,4);
    }
    for(let j=0;j<24;j++){
      const u=.13+j*.034,[x,y,z]=shape(u,false,.044);
      part("lashesLower").sweep(t=>[x+s*t*u,y-(.44*t+.75*t*t),z+1.48*t],t=>.011+.065*(1-t),3,3);
    }
  }
}

export function brows(part,c,model){
  if(c.eyeResponse)return featherBrows(part,c,model);
  const random=sequence(c.seed+9);
  for(const s of [-1,1]){
    for(let i=0;i<173;i++){
      const u=random(), arch=sin(PI*u);
      const a=(random()+random()-1)*c.browDepth*.54*(.25+arch**.42);
      const h=random()*1.6;
      const path=t=>{
        const q=u+t*(.045+.086*u);
        const x=s*(11.35+c.eyeOffset-31+36*q);
        const y=12.8+4.93*sin(PI*q*.89)-3.44*q*q+a+(.28+h)*(1-u)*sin(1.84*t)+.57*s;
        return [x,y,model.z(x,y)+.24+.68*sin(PI*t)];
      };
      part(i%7?"brow":"browFine").sweep(path,t=>.016+(1-t*t)*(.102+.063*arch),4,4);
    }
  }
}

// The nasal roots grow mostly upwards. The mid-brow fans out, then the
// outer third drops and thins. Root density, direction and fibre thickness
// differ per side but remain deterministic across every expression sample.
function featherBrows(part,c,model){
  const response=c.eyeResponse;
  const random=sequence(c.seed+9);
  for(const s of [-1,1]){
    const center=u=>12.65+4.95*sin(PI*u*.91)-3.3*u*u+.47*s+
      response*(.39*sin(7.8*u+s)+.21*sin(12*u+1.2*s));
    const half=u=>c.browDepth*(.28+.36*sin(PI*u)**.64+.24*(1-u))*(1-.39*u);
    for(let i=0;i<360;i++){
      const u=random()**1.13, arch=sin(PI*u);
      const along=random(), cross=random(), loft=random();
      const sparse=i%7===0;
      const offset=(cross*2-1)*(sparse?1.19:1)*half(u);
      const rise=(1-u)**2*(1.22+1.16*loft)+(.22+along)*sin(3.7*u);
      const travel=.016+.069*u+.044*along;
      const curl=(loft-.5)*.67;
      const radius=(sparse?.024:.047)*(.62+.72*random())*(.76+.24*arch);
      const path=t=>{
        const q=u+t*travel;
        const x=s*(11.35+c.eyeOffset-31+36*q);
        const y=center(q)+offset*(1-.27*t)+t*rise+curl*sin(PI*t);
        const z=model.z(x,y)-.052+(.19+.47*loft)*sin(t*2.68);
        return [x,y,z];
      };
      part(sparse?"browFine":"brow").sweep(path,t=>.006+(1-t*t)*radius,4,4);
    }
  }
}
