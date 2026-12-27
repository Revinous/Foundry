// Motion is authored in millimetres. The exported skeleton, skin and film use metres.
import {Euler,Quaternion} from "three";
import {smooth} from "../character/surface.mjs";

export const sides=["west","east"];
export const metres=p=>p.map(v=>v/1000);
export const rotation=(x,y=0,z=0)=>new Quaternion().setFromEuler(new Euler(x,y,z,"YXZ")).toArray();
export const step=(u,a,b)=>smooth((u-a)/(b-a));
// Kinematic staging. The support initially carries the load. Pressure rises
// before detachment and fades only after the prop contacts its destination.
export const supportCycle=[
  ["approach",0],["touch",.16],["opposition",.23],["leave",.25],["raised",.39],
  ["cross",.49],["lower",.63],["land",.75],["relax",.77],["release",.84],["rest",1]
];
export function loadAt(c,u){
  const hold=step(u,.23,.25)-step(u,.75,.77);
  const effort=step(u,.21,.33)-step(u,.68,.81);
  const preload=step(u,.16,.25)-step(u,.25,.36);
  const settle=step(u,.63,.75)-step(u,.75,.84);
  const amount=c.load??0;
  return {pressure:amount*hold,effort:amount*effort,crouch:amount*(preload+settle),
    tension:amount*(step(u,.23,.37)-step(u,.71,.84))};
}
export const times=[...new Set([0,.16,.23,.25,.29,.32,.39,.49,.51,.53,.63,.67,.75,.77,.84,.86,1,
  ...Array.from({length:81},(_,i)=>i/80)])].sort((a,b)=>a-b);

export function anthropometry(c){
  const k=c.height/1.72;
  const thigh=438*k*c.legRatio,shin=433*k*c.legRatio,ankle=73*k;
  const hip=thigh+shin+ankle-29*k;
  const eyes=c.height*1000-116*k-hip;
  const shoulder=eyes-221*k, width=(c.variant==="cedar"?179:158)*k;
  const upper=311*k*c.armRatio,lower=265*k*c.armRatio;
  const gripY=hip+shoulder-357*k;
  return {k,hip,eyes,shoulder,width,upper,lower,thigh,shin,ankle,gripY};
}

export function sampleAction(c,b,u) {
  const {k,hip,gripY}=b;
  const reach=step(u,.015,.16)-step(u,.86,.99);
  const grip=step(u,.16,.23)-step(u,.77,.84);
  const lift=step(u,.25,.39)-step(u,.63,.75);
  const travel=step(u,.32,.67);
  const moving=c.platform*1000*Math.sin(Math.PI*2*u);
  const stride=c.step*1000;
  const person=(step(u,.31,.53)*.69+step(u,.53,.67)*.31-.5)*stride;
  const bob=Math.sin(Math.PI*2*step(u,.29,.67));
  const lean=step(u,.02,.205)-step(u,.25,.4)+step(u,.61,.735)-step(u,.82,.975);
  // Weight crosses the two planted soles between the swings. Keep the
  // package trajectory and the planted contacts independent of the trunk.
  const transfer=(c.weightShift??0)*(Math.sin(Math.PI*step(u,.242,.48))-
    Math.sin(Math.PI*step(u,.485,.705)));
  const {effort,crouch}=loadAt(c,u);
  const natural=c.naturalPose??0;
  const braced=natural*(.34*lean+.25*lift+.5*effort);
  const settle=natural*(step(u,.19,.33)-step(u,.65,.78));
  // Prepared knee flexion precedes the stride. Lean into the supporting
  // leg before crossing to the receiving foot. Leave wrist targets exact.
  const balance=natural*(Math.sin(Math.PI*step(u,.23,.5))-Math.sin(Math.PI*step(u,.5,.735)));
  const shift=person-24*k*bob-39*k*transfer-14*k*effort-k*(29*balance+13*settle);
  const right=step(u,.29,.49), left=step(u,.51,.67);
  const feet=[left,right].map((fraction,i)=>{
    const sign=i*2-1;
    const swing=Math.sin(Math.PI*fraction);
    const toe=Math.sin(2*Math.PI*fraction);
    return {position:[(fraction-.5)*stride+sign*k*102,
       b.ankle+k*67*swing,-sign*13*k+k*38*swing],
      turn:rotation(toe*.17,.085*sign,-.037*swing*sign),
      toe:rotation(-.24*Math.max(0,toe)), planted:!fraction || fraction===1};
  });
  // A shared contact curve drives the lifted object and the actor's wrist.
  const prop=[(travel-.5)*stride+b.width-13*k,
    gripY+lift*k*c.lift*1000+travel*c.rise*1000,
    (383+37*lift)*k];
  const shoulderLine=rotation(.011+.13*lean+.038*lift+.055*crouch-.048*effort+.185*braced,
    .056*bob-.04*reach+.063*transfer-.086*effort-.117*braced,
    -.045*bob-.101*transfer+.068*effort-.167*braced-.057*balance);
  const guard=step(u,.07,.46)-step(u,.67,.97);
  const follow=step(u,.16,.49)-step(u,.73,1);
  return {
    grip,prop,feet,moving,shoulderLine,
    pelvis:[shift,hip-k*(12*bob*bob+23*lean+12*transfer**2+29*crouch+18*effort+38*braced+15*balance**2),
      -19*k*lean+9*k*transfer-12*k*crouch-25*k*braced],
    hips:rotation(.038*transfer,-.08*bob-.057*transfer,.035*bob+.077*transfer+.065*settle),
    balance:c.gripStyle==="wrapped"?rotation(-.28-.42*follow+.31*natural*follow,.12+.39*guard,.083+.41*follow-.29*natural*follow):
      rotation(-.33-.73*follow,.21+.25*guard,.13+.79*follow),
    wrist:[
      [shift+(-239+79*guard-17*bob-39*effort-natural*(106*guard+9*effort))*k,(hip+b.shoulder)+(-513*c.armRatio+167*guard+58*effort-natural*(114*guard+71*effort))*k,
        (119+122*guard-23*bob+24*lean+47*effort-79*natural*guard-(c.gripStyle==="wrapped"?47*guard:0))*k],
      [prop[0]+(42+57*(1-reach))*k,prop[1]-(7+18*(1-reach))*k,prop[2]-(88+181*(1-reach))*k]
    ],
    support:[-.5,.5].map((offset,i)=>[offset*stride+b.width-13*k,
      gripY-68*k+i*c.rise*1000,383*k])
  };
}
