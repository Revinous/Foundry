import {tau, clip, mix, sequence, smooth} from "./surface.mjs";
const {cos,sin,PI,abs}=Math;

// Guide parameters are independent of tessellation and seed order. Retain
// every other guide as density is reduced. Roots stay on the same scalp.
export function guide(model,c,a,t,outward=0){
  const curly=c.groom==="crop";
  const amount=c.fiberResponse??0;
  let hairline=-16+58*cos(a)+10*cos(2*a)-2.75*cos(5*a)+3.3*sin(3*a+.8)+1.24*sin(a*22)
    +.73*cos(43*a-.6)+.52*sin(67*a+.35)
    + 10*Math.exp(-(((abs(a)-.81)/.27)**2))+(curly?7:0)
    +c.looseHair*(2.63*sin(8*a-.4)+1.32*cos(19*a)+.82*sin(61*a));
  let theta=a+(curly?.097:.37)*sin(t*PI)+.029*sin(2*a+6*t);
  if(amount){
    const phase=(c.seed%379)*.017;
    // A shallow, asymmetric hairline with local recessions at the temples.
    // Relax the dense cap near the roots so the finer fibers read first.
    const recess=(center,width)=>Math.exp(-(((a-center)/width)**2));
    const arc=-10+58*cos(a)+10*cos(2*a)+1.6*sin(3*a+phase)-2.3*cos(5*a)
      +8*recess(-.85,.23)+6.5*recess(.79,.21)+ (curly?7:0)
      -3.9*recess(.12,.14)+2.3*recess(-.37,.17)
      +1.8*sin(9*a+.68*cos(6*a+phase))+.87*sin(19*a+phase)+.64*cos(23*a+sin(a*4));
    hairline=mix(hairline,arc,amount);
    const part=a+.32;
    const separate=(curly?.04:.113)*Math.tanh(part*11)*Math.exp(-part*part/.42);
    theta+=amount*sin(PI*t)*(separate+.039*sin(3*a+phase+2*t)
      +.017*cos(7*a-3*t)+.01*sin(11*a+phase+5*t));
  }
  if(c.lockVariation){
    // Separate broad masses with a side part and uneven root tension.
    // Vary the direction along each guide, keeping a continuous crown.
    const v=c.lockVariation,phase=.013*(c.seed%271);
    hairline+=v*(2.6*sin(4*a+phase)+1.65*cos(12*a-phase)+1.07*sin(27*a+phase));
    theta+=v*sin(PI*t)*(.066*sin(5*a-3*t+phase)+.034*cos(9*a+4*t)
      +.035*Math.tanh(11*(a+.34+.13*t)));
  }
  if(c.follicleFit){
    // Leave a transition band at the temples instead of ending the opaque
    // mass at the same latitude as all of the short growing strands.
    const phase=c.seed%53;
    const recession=2.9+1.1*sin(7*a+phase)+.73*cos(27*a+phase)+.48*sin(61*a+phase);
    hairline+=c.follicleFit*recession*smooth((cos(a)+.17)/.86);
    theta+=c.follicleFit*sin(PI*t)*(.042*cos(3*a+phase+4*t)+.016*sin(19*a+phase+3*t));
  }
  const y=mix(hairline,115,sin(PI*t/2));
  const [x,,z]=model.profile(theta,y);
  const growth=smooth(t*5.4),w=cos(t*PI/2);
  const part=2.35*Math.exp(-((a+.32)**2)/.004);
  const curl=curly?sin(a*25+cos(t*17))*2.83+1.68*sin(a*51+t*22):0;
  let tuft=growth*((curly?9:11)+curl+c.looseHair*w*(1.61*sin(17*a+7*t)+.9*cos(36*a-8*t))+
      (.74*sin(a*11)+.57*sin(a*31)+.49*sin(a*52)-part)*w)-.41+outward;
  if(amount){
    const mass=(curly?8.1:9.4)+w*(1.25*sin(3*a+3*t)+.78*cos(7*a-4*t)+.47*sin(13*a+1.5*t));
    const split=4.7*Math.exp(-((a+.32)**2)/.006)*w;
    const lift=smooth(t*4.45)*(mass-split+curl*.69)-.53+outward;
    tuft=mix(tuft,lift,amount);
  }
  if(c.lockVariation){
    // Unequal bundles split and cross as tension rises toward the crown.
    // The same low-frequency field steers both the scalp and its guides.
    const bias=c.follicleFit||0;
    const phase=.019*(c.seed%347);
    const angle=a+bias*(.11*sin(3*a+phase+2*t)+.07*cos(7*a-2*t+phase));
    const periodic=2.5*sin(6*a-4*t)+1.9*cos(12*a+5*t)+1.1*sin(19*a-8*t+sin(4*a));
    const irregular=2.17*cos(4*angle-2*t+phase)+1.19*sin(9*angle+5*t)+
      .63*cos(17*angle+7*t+phase)+.42*sin(27*a-3*t);
    const lift=mix(periodic,irregular,.86*bias);
    // Limit inward displacement by the unperturbed loft, preserving
    // clearance even where the part crosses a trough. The fiber offset
    // is independent, so fine ends can still tuck into the lock.
    const loft=tuft-outward;
    const delta=smooth(t*6)*w*lift;
    const minimum=-.46+smooth(t*13)*(1.31+1.85*smooth(t*5));
    tuft+=c.lockVariation*(Math.max(minimum,loft+delta)-loft);
  }
  return [x+tuft*sin(theta)*w-2*t*t,y+t*tuft,z+tuft*cos(theta)*w-3*t*t];
}

export function groom(part,c,model){
  const random=sequence(c.seed+871), short=c.groom==="crop";
  const full=c.detail==="portrait";
  const hair=part("locks");
  const strength=c.fiberResponse??0;
  const path=(a,t,extra)=>guide(model,c,a,t,extra);
  // Interrupt the ruler-straight UV grain along the scalp. The same
  // longitudinal field also shifts clusters of longer fibers below.
  const sweep=(a,t)=>.037*sin(5*a+4*t)+.012*cos(13*a-7*t)+.01*sin(17*a+3*t);
  const uv=(_,u,t)=>[u+strength*(sweep(tau*(u-.5),t)-.039*sin(3*t))/tau,t];
  hair.patch(224,38,(u,t)=>path(tau*(u-.5),t*.999,0),{wrap:true,uv});
  // Irregular bundles. Fine flyaways taper out before reaching the knot.
  for(let index=0;index<420;index++){
    const root=(index+random())/420*tau-PI;
    const a=root+strength*sweep(root,0);
    const lift=.27+random()**3*1.45;
    const phase=random()*tau,f=(.12+random()*.16)*(1-strength*.43);
    const stray=index%16===0;
    const length=(short?.42:.79)+random()*.16;
    const target=random()>.49?"hairFine":"hairDark";
    if(!full&&index%3)continue;
    part(target).sweep(t=>{
      const b=t*length, arch=sin(PI*t);
      const r=lift+(stray?3.81:.39)*arch+.34*sin(t*8+phase);
      const curl=(short?.027*sin(b*33+phase):.011*sin(4*b+phase))+strength*.03*sin(5*b+phase);
      return path(a+arch*(curl+strength*sweep(root,b)),b,mix(-.26,r,smooth(t*16)));
    },t=>.013+f*(1-t**3),full?19:13,4);
  }
  if(c.lockVariation){
    // Layer independent locks over the cap. Each group fans from a
    // narrow root, crosses adjacent groups and frays at the free ends.
    const v=c.lockVariation;
    for(let group=0;group<83;group++){
      const rand=sequence(c.seed+group*1777+3471);
      const root=(group+rand())/83*tau-PI;
      const phase=tau*rand(),family=rand(),start=rand()**2*.31;
      const length=Math.min(.96-start,(short?.15:.37)+.36*rand());
      const dir=(rand()-.5)*.68-.17*Math.cos(4*root);
      const rise=2.4+6.6*rand(),count=4+Math.floor(8*family);
      for(let i=0;i<count;i++){
        const o=(rand()-.5)*.046,loose=rand()**3,wave=rand()*tau;
        const segment=length*(1-.3*rand());
        if(!full&&i%3)continue;
        part((i%4===0)!==(family<.45)?"hairFine":"hairDark").sweep(t=>{
          const mass=sin(PI*t);
          const angle=root+o+v*(dir*t+.066*mass*sin(phase+t*5)+
            loose*t*(.066*cos(t*7+wave)+.069*sin(wave)));
          const lift=-.55+v*(rise*mass+.95*t+loose*(3.7*t+1.2*mass*sin(wave+7*t)));
          return path(angle,start+segment*t,lift);
        },t=>.012+(.044+.049*family)*(1-t**2),full?16:11,4);
      }
    }
  }
  // Independently rooted hairs traverse adjacent locks. Preserve the
  // parent stream when the render density changes and keep tips tapered.
  if(c.strandSpread){
    for(let k=0;k<417;k++){
      if(!full&&k%3)continue;
      const rng=sequence(c.seed+Math.imul(k+13,14699));
      const root=k%3===0?tau*rng()-PI:3.3*(rng()-.5);
      const start=.36*rng()**2;
      const length=Math.min(.98-start,(short?.11:.23)+rng()*(short?.24:.56));
      const phase=tau*rng(), lift=(1.7+9*rng()**2)*c.strandSpread;
      const turn=(rng()-.5)*.57,frizz=(.008+.041*rng())*c.strandSpread;
      const size=(.032+.044*rng())*c.strandSpread;
      part(rng()<.55?"hairDark":"hairFine").sweep(t=>{
        const arc=sin(PI*t);
        return path(root+arc*(t*turn+frizz*sin(9*t+phase)),start+length*t,
          -.76+lift*arc*(.82+.17*sin(t*7+phase))+.78*sin(t*4.4+phase)*t);
      },t=>.013+size*(1-t*t),full?15:10,4);
    }
  }
  // Feather the transition from bare skin to the dense scalp. Roots begin
  // under the actual forehead profile, with a separate deterministic stream
  // so the length of the fringe never changes the coils or beard placement.
  const fringe=sequence(c.seed+2791);
  for(let k=0;k<285;k++){
    const a=(k+fringe())/285*3.08-1.54;
    const height=path(a,0,0)[1];
    const depth=.35+5.1*fringe()**2+1.45*(1+cos(33*a))+(c.follicleFit||0)*(3.8+2.7*sin(a*9+c.seed)+1.22*cos(k*8.3));
    const bend=(fringe()-.46)*(.14+.18*(c.follicleFit||0));
    const length=.053+.103*fringe();
    const thick=.031+.077*fringe();
    if(!full&&k%3)continue;
    part(k%5?"hairFine":"hairDark").sweep(t=>{
      const f=smooth(t),q=a+.029*sin(2*a)+bend*sin(t*PI);
      const y=height-depth*(1-t)*(1-strength*(.46+.31*cos(a*7+.37))*(1-.6*(c.follicleFit||0)));
      const [x,,z]=model.profile(q,y);
      const lift=-.22+.77*smooth(t*(7-3*strength));
      const root=[x+lift*sin(q),y,z+lift*cos(q)];
      const target=path(a+bend*sin(t*PI),t*length,.54);
      return root.map((v,i)=>mix(v,target[i],f));
    },t=>.009+thick*(1-t*t),9,4);
  }
  // A second sparse layer leaves the silhouette. Follow the parent guide
  // at each root, then separate the ends with a wider, irregular arc.
  const wisp=sequence(c.seed+5021);
  for(let i=0;i<68;i++){
    const a=tau*wisp()-PI, start=.018+.59*wisp(), drift=.34*(wisp()-.5);
    const span=Math.min(.97-start,(short?.11:.26)*(.45+wisp()));
    const lift=2.1+8*wisp()**2, wave=wisp()*tau;
    if(!full&&i%3)continue;
    part(i%3?"hairFine":"hairDark").sweep(t=>{
      const deviation=t*(drift+.047*sin(wave+6*t));
      const height=-.42+lift*sin(2.4*t)+t*.94*cos(wave+10*t);
      return path(a+deviation,start+t*span,height);
    },t=>.012+.064*(1-t*t),12,4);
  }
  // Hairline, temple and crown flyaways use separate guides, independent
  // of the beard stream. Each starts embedded and tapers into free air.
  const loose=sequence(c.seed+1603);
  // Sparse wisps scattered on scalp *below* the main hairline, returning
  // into existing guide clumps. Do not change the existing guide sequence.
  const wisps=sequence(c.seed+6357);
  for(let i=0;i<Math.round(c.portraitAnatomy*(full?580:157));i++){
    const a=(wisps()-.5)*3.1,rot=wisps()-.5;
    const start=(-.008-.035*wisps()**1.9)*(1-strength*(.28+.24*sin(a*8+.44)));
    const length=.064+.079*wisps(),lift=.46+2.7*wisps(),angle=wisps()*tau;
    part(i%3?"hairFine":"hairDark").sweep(t=>
      path(a+t*(.18*rot+.028*cos(angle+t*5)),start+t*length,
        -.26+lift*sin(PI*t)+.42*sin(t*13+angle)*t),
      t=>.016+.067*(1-t*t),7,3);
  }
  // Draw the complete stream in the new preview as well. Knot wisps follow
  // this stream and must not be reseeded by a change of curve density.
  for(let i=0;i<Math.floor(c.looseHair*(full||strength?244:83));i++){
    const a=(loose()-.5)*(i%3?3.35:tau);
    const root=i%3?.016:.04+loose()*.66,phase=tau*loose();
    const drift=(loose()-.5)*.38, span=(.09+.17*loose())*(short?.65:1);
    const lift=1.4+10*loose()**2;
    if(!full&&i>=Math.floor(c.looseHair*83))continue;
    part(i%4?"hairFine":"hairDark").sweep(t=>{
      const bend=drift*t+.036*t*sin(t*9+phase);
      return path(a+bend,root+t*span,-.64+lift*sin(t*2.1)+1.3*t*sin(t*13+phase));
    },t=>.017+.096*(1-t*t),10,4);
  }
  if(short){
    // Short coils follow the tangent plane of each individual guide.
    for(let i=0;i<270;i++){
      const a=random()*tau-PI, offset=random()*.82+.09, k=random()*tau;
      if(!full&&i%3)continue;
      part(i%7?"hairFine":"silver").sweep(t=>{
        const p=k+t*8.1;
        return path(a+.048*sin(p),offset+t*.054,.21+1.2*cos(p)+2.6*sin(t*PI)-strength*(1.83+.41*cos(k))*(1-smooth(t*4)));
      },t=>.045+.36*(1-t**3),12,4);
    }
  } else {
    const bun=(a,b,r)=>{
      const breakUp=(c.lockVariation||0)*cos(b);
      const angle=a+(c.follicleFit||0)*(.17*sin(3*a+2*b)+.06*cos(6*a-3*b));
      const roll=breakUp*(3.8*cos(4*angle+3*b)+1.74*sin(7*angle-6*b)+.9*cos(11*angle+2*b));
      const q=a+.7*cos(2*b)+strength*.105*cos(3*a+b);
      const fold=mix(1.91*sin(10*a)+.53*cos(31*a),1.7*cos(3*a+b)+1.21*sin(5*a-2*b)+.7*cos(8*a+sin(b*5)),strength)+r;
      return [-19+(51+fold)*cos(b)*sin(q),109+37*sin(b)+roll,-59+(48+fold)*cos(b)*cos(q)];
    };
    hair.patch(108,24,(u,v)=>bun(tau*u,PI*(v-.5),0),{wrap:true,poles:true});
    for(let i=0;i<Math.floor(c.looseHair*70);i++){
      const a=tau*loose(),b=loose()*.71,phase=tau*loose(),lift=3+loose()*11;
      part(i%4?"hairFine":"hairDark").sweep(t=>
        bun(a+t*.53+.084*t*sin(phase+9*t),b+t*.79,-.87+lift*sin(PI*t)),
        t=>.017+.084*(1-t*t),11,4);
    }
    if(c.lockVariation){
      // Overlap the underlying spiral with nonuniform, tucked-back loops.
      const twists=sequence(c.seed+27491);
      for(let k=0;k<36;k++){
        const start=tau*twists(), lat=.78*(twists()-.5), turn=.56+twists();
        const loft=2.1+4.7*twists(), arc=.53+twists()*.62;
        for(let i=0;i<7;i++){
          const shift=.08*(twists()-.5),lift=twists()*1.6;
          if(!full&&i%3)continue;
          part(i%3?"hairDark":"hairFine").sweep(t=>
            bun(start+shift+turn*t,lat+arc*t+.13*sin(t*PI+shift),
                -1+c.lockVariation*(loft+lift)*sin(t*PI)),
            t=>.015+.067*(1-t*t),13,4);
        }
      }
    }
    for(let i=0;i<114;i++){
      const a=(i+random())*tau/114, lift=.55+2*random()**3;
      if(!full&&i%2)continue;
      part(i%3?"hairDark":"hairFine").sweep(t=>bun(a,PI*(t-.5)*.98,lift*sin(t*PI)),
        t=>.044+.21*sin(t*PI),19,4);
    }
    // Sideburn wisps emerge near the hairline. Separate seeds preserve the
    // neighboring lock when the density or shape of another one changes.
    for(const sign of [-1,1]){
      for(let j=0;j<24;++j){
        const a=sign*(1.06+j*.008);
        const [x,y,z]=path(a,.18,-1.42);
        const w=random(),h=73+22*w;
        const rand=sequence((c.seed+sign*197)^Math.imul(j+1,2654435761));
        const group=Math.floor(j/6), cluster=sequence((c.seed+sign*741)^Math.imul(group+1,7919));
        const angle=sign*(1.035+.062*group+.033*rand()-(c.lockVariation||0)*(.19+.067*sin(group*3)));
        const origin=path(angle,.035+.044*rand(),-1.1);
        const drape=cluster(),drift=.041+.108*cluster(),wave=.24+.47*cluster();
        const length=12+10*rand()+drape**2*19+(j%8===0?8:0)+(c.lockVariation||0)*(4+16*drape);
        const radius=.037+.048*rand(), phase=rand()*tau;
        part(j%3?"tendril":"tendrilLight").sweep(t=>{
          const legacy=[x+sign*(7*sin(7*t+w*.49)+w*2+3*t+3*sin(t*PI)),
            y-h*t,z+5*cos(9*t+j*.04)+9*t];
          if(!strength)return legacy;
          const bend=drift*sin(t*PI*(1+wave))+.029*t*sin(phase+t*5)
            +(c.lockVariation||0)*(.068*sin(t*5+phase*.19)+.036*t*sin(phase));
          const q=angle-sign*bend;
          const yy=origin[1]-length*t;
          const [xx,,zz]=model.profile(q,yy);
          const lift=.6+sin(t*2.2)*(2.1+drape*3.4)+.32*t*sin(t*7+phase);
          const fall=[xx+sin(q)*lift,yy,zz+cos(q)*lift];
          const shape=fall.map((v,i)=>mix(origin[i],v,smooth(t*5)));
          return legacy.map((v,i)=>mix(v,shape[i],strength));
        },t=>mix(.048+(1-t)**.73*(.38+w*.41),.009+radius*(1-t*t),strength),23,4);
      }
    }
  }
  if(c.beard){
    // Short beard following the cheek, upper lip and chin growth field.
    for(let j=0;j<980;j++){
      const side=j%2?1:-1, moustache=j%4<2;
      const x=side*(moustache?random()*23:3+random()*49);
      const y=moustache?-47-5*random()-abs(x)*.087:
        -92+random()*18+Math.max(0,(abs(x)-22)*1.2);
      if(!moustache&&abs(x)<24&&y>-71) continue;
      const scatter=sequence(c.seed+8119+j);
      const fromX=x+c.looseHair*(scatter()-.5)*3.1;
      const fromY=y+c.looseHair*(scatter()-.5)*4.9;
      const root=model.z(fromX,fromY);
      const length=1.4+random()**2*7.9;
      const drift=random()-.4;
      const target=j%9?"beard":"silverBeard";
      if(!full&&j%2) continue;
      part(target).sweep(t=>[
        fromX+side*t*(drift+(moustache?3.86:1.25)),
        fromY-length*t*(moustache?.52:1),root-.33+sin(2.15*t)*(1.52+drift)
      ],t=>.015+.186*(1-t*t),4,3);
    }
  }
}
