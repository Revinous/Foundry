import {tau, contour,gauss as g,mix,sequence} from "./surface.mjs";
const {cos,sin,PI,abs}=Math;
export function garment(part,c){
  const random=sequence(c.seed-67), broad=c.neckRadius-40;
  const shoulder=[[-281,214+2*broad,114],[-221,209+2*broad,105],[-190,185+broad,95],
    [-168,139,85],[-148,94,71],[-136,64+broad,61],[-127,51+broad,52]];
  const drape=c.knitResponse||0;
  const panel=(a,v,out=0)=>{
    const y=mix(-281,-127,v),[x,z]=contour(shoulder,y);
    const dart=1.14*cos(16*a+v*5+1.4*sin(6*a))+.84*sin(25*a+v*3);
    const seam=1.4*g((abs(sin(a))-.78-.08*v)/.023);
    const tension=2.25*sin(7.3*a-v*7)*g((v-.64)/.26);
    const draw=3.5*sin(19*a+9*v+1.6*cos(a*7))*g((v-.61)/.31)
      +2.2*cos(39*a+12*v+sin(8*a))*g((v-.69)/.29);
    const slack=v-.57+.26*sin(a)-.089*sin(5*a+.62);
    const bias=c.portraitAnatomy*(5.2*g(slack/.079)-2.9*g((slack+.087)/.06)+
      3.48*cos(7*a-13*v)*g((v-.31)/.29));
    // Two oblique compressions from the collar to the armhole, gathered
    // on opposite sides at different heights. All trim rides this shell.
    const axis=v-.64+.23*sin(a+.3)+.076*sin(4*a-2*v);
    const lift=4.7*g(axis/.06)-2.44*g((axis-.086)/.044)
      +3.86*g((axis-.22+.14*sin(a*2))/.059);
    const loosen=c.clothEase||0, chest=v-.71+.28*sin(a-.13)+.052*sin(3*a);
    const wrinkles=loosen*(6*g(chest/.054)-4.74*g((chest+.067)/.052)+
      4.2*g((chest-.164+.084*cos(5*a))/.059)-2.7*g((v-.89+.14*cos(a*3))/.04));
    const fold=wrinkles+dart+seam+tension+out+c.knitDepth*draw*(1-.67*drape)+bias+drape*lift;
    const shrug=c.portraitAnatomy*g((v-.57)/.31)*(5.7*sin(a)+8.8*abs(sin(a)));
    const ease=drape*g((v-.61)/.28);
    return [(x+fold-15*ease-18*loosen*g((v-.52)/.36))*sin(a),y+v*3*sin(3*a+1)+shrug+loosen*(-16*sin(a)**2+5*sin(a*2)*v)-
      ease*(12*sin(a)**2-5*sin(a)),-10+(z+fold)*cos(a)];
  };
  part("wool").patch(176,32,(u,v)=>panel(tau*(u-.5),v),{wrap:true});
  for(const s of [-1,1]){
    for(const offset of [-.014,.014]){
      part("welt").sweep(t=>panel(s*(Math.asin(.78+.08*t)+offset),t,.21),.63,28,5);
    }
  }
  if(c.knitDepth){
    // Raised ribs below the collar cross the shoulder tension folds. They
    // share the same deformation track as the original collar stitches.
    for(let i=-26;i<=26;i++){
      const a=i*.038;
      part("knit").sweep(t=>{
        const v=.08+.87*t;
        return panel(a+.012*sin(5*v+6*a)+.004*sin(131*t)*(1-drape)+drape*.018*sin(8*t+4*a),v,.26*c.knitDepth*(1-.48*drape));
      },t=>.04+.72*c.knitDepth*sin(t*PI)**.49*(1-drape*(.48+.18*sin(i*2.2+6*t))),43,4);
    }
  }
  // Double-backed folded collar with a rolled edge. Ribs follow the same
  // shoulder deformation as the knit shell.
  const knuckle=[[0,64,-156],[.16,69,-144],[.5,62,-136],[.74,56,-119],
      [.84,54,-109],[.9,51,-108],[1,43,-119]];
  const collar=(a,v)=>{
    const [w,h]=contour(knuckle,v);
    const roll=3.4*cos(v*8+.76*sin(3*a+v))+1.72*sin(a*6+3*v);
    const loosen=c.clothEase||0;
    const ridge=v-.54+.11*sin(2*a+.4)-.12*sin(3*a+v);
    const r=w+broad+roll+loosen*(4.75*g(ridge/.14)-3*g((ridge-.19)/.095)+3.2*cos(a*3+v)) +drape*(2.6*cos(a*5-2*v)+1.84*sin(4*a+8*v));
    return [r*sin(a),h+loosen*(5.2*sin(3*a-v)+3*cos(a*5-v)-4.7*cos(a)*v)+drape*(3.6*sin(2*a+v)+1.86*cos(4*a-1.3*v))+4*sin(a+.3)+1.33*cos(a*3)-4*cos(a),-9+(r+4)*cos(a)];
  };
  part("wool").patch(132,25,(u,v)=>collar(tau*(u-.5),v),{wrap:true});
  for(let i=0;i<81;++i){
    const a=i*tau/81;
    part("knit").sweep(t=>collar(a+.108*t,t),.93-drape*(.26+.12*sin(12*a)),20,5);
    if(c.detail==="portrait")for(let j=0;j<4;j++){
      const v=.083+.83*random();
      part("nap").sweep(t=>collar(a+.108*v+.02*t,v+.06*t),t=>.014+.083*sin(t*PI),4,3);
    }
  }
  if(c.jewelry){
    const pin=t=>panel(-.58+.121*t,.61+.162*t,1.42);
    part("brass").sweep(pin,.78,16,6);
    for(let i=0;i<5;i++){
      const [x,y,z]=pin(i/5);
      part("brass").oval([x+1,y+6,z],[2,6,1.34],10,6,-.08);
      part("brass").oval([x+7,y-2,z+2.1],[2,6,1.34],10,6,-1.3);
    }
  }
}
