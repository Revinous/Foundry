import {stream} from "./stand.mjs";
import {atlas} from "./surfaces.mjs";
import {animate,normals} from "./motion.mjs";

const {PI,sin,cos,abs,max,min,hypot,floor}=Math;
const tau=PI*2, clamp=t=>max(0,min(t,1)), mix=(a,b,t)=>a+(b-a)*t;
const randomize=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const metric=v=>Math.round(v*1e6)/1e6;
const add=([x,y,z],[a,b,c],s=1)=>[x+a*s,y+b*s,z+c*s];
const sub=(a,b)=>add(a,b,-1);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const unit=p=>{const l=hypot(...p);return p.map(x=>x/l)};
const up=[0,1,0];
function basis(direction){
  const v=unit(direction);
  const u=unit(cross(v,abs(v[1])>.99?[1,0,0]:up));
  return [u,cross(v,u),v];
}

// The same smooth spatial field moves leaves, stems, seed heads and petals.
// Weight is zero at and below the soil. No plant slides across the field.
export function breeze(x,z,t){
  const phase=t*tau*.5-.73*x-.35*z;
  return .39+.39*sin(phase)+.17*sin(phase*2+.63*x)+.14*sin(phase+z*.79);
}

export function meadowGround(x,z,seed=371){
  const d=max(0,-z),k=seed*.008;
  return .024*sin(x*3.7+z*2)+.025*cos(z*2.1-x)+.027*sin(.87*x+z+.8)
    +clamp((d-2)/22)*(.6*sin(x*.31+z*.12+k)+.4*cos(z*.47+x*.11)+1)
    +clamp((d-18)/54)*(3.5+2.4*sin(.08*x+.06*z+k)+.9*cos(.148*z+.06*x));
}

function textures(seed,detail){
  const random=randomize(seed);
  const timber=atlas(224,512,(u,v)=>{
    const knot=hypot((u-.63)*.74,(v-.48)*3.3);
    const warp=.011*sin(6*v+2*u)+.007*cos(15*v+5*u)+.026*sin(17*u+8*v);
    const q=u+warp+.19*Math.exp(-12*knot);
    const grain=sin(86*q+4.1*sin(q*14))+.42*sin(462*q)+.26*sin(697*q+sin(v*19));
    const fleck=random()-.5;
    const value=.61+.114*grain+.31*fleck+.06*cos(9*v+6*u);
    const lichen=clamp((sin(17*q)+cos(11*v+sin(11*q))+.72*fleck-1.39)*2.5);
    const scar=knot<.127?.54+.15*sin(157*knot):1;
    return [value*scar-.11*lichen,(value*.972+.13*lichen)*scar,value*.93*scar];
  });
  const earth=atlas(384,384,(u,v)=>{
    const g=.37+.18*sin(13*u+9*v)+.065*sin(35*u+19*v)+.12*cos(61*u+sin(47*v))+.31*random();
    return [g,g*.92+.046,g*.8];
  });
  const petal=atlas(128,128,(u,v)=>{
    const edge=.67+v*.35+.04*cos(u*57+v*9)+.07*random();
    const heart=.088+.9*clamp((v-.17+.035*sin(12*u))/.12);
    if(!detail)return [edge*heart,edge*(.45+.55*v),edge*heart];
    // The same UV follows each fold through the breeze. Taper the dark
    // throat into a lighter, streaked rim without punching holes in it.
    const veins=.5+.5*cos(73*u+1.8*sin(14*u+v*4)+v*4);
    const pigment=(.77+.17*v+.06*random())*(1-.19*veins**7*(1-.55*v));
    return [mix(edge*heart,pigment*heart,detail),
      edge*mix(.45+.55*v,.08+.84*v*v,detail),edge*heart];
  });
  return {timber,earth,petal};
}

class Batch {
  constructor(id){
    this.id=id;
    this.positions=[];this.indices=[];this.uv=[];
  }
  vertex(p,u=0,v=0){
    this.positions.push(...p.map(metric));this.uv.push(metric(u),metric(v));
    return this.positions.length/3-1;
  }
  sheet(n,m,point,wrap=false,flip=false){
    let prev;
    for(let row=0;row<=m;row++){
      const now=[];
      for(let col=0;col<=n;col++){
        if(wrap&&col===n)now.push(now[0]);
        else now.push(this.vertex(point(col/n,row/m),col/n,row/m));
      }
      if(prev)for(let i=0;i<n;i++){
        const a=prev[i],b=prev[i+1],c=now[i],d=now[i+1];
        this.indices.push(...(flip?[a,c,b,c,d,b]:[a,b,c,c,b,d]));
      }
      prev=now;
    }
  }
  spindle(bottom,top,width,n=5,tip=.74){
    const D=sub(top,bottom),[U,V]=basis(D);
    this.sheet(n,1,(u,t)=>{
      const r=width*mix(1,tip,t);
      return add(add(add(bottom,D,t),U,r*cos(tau*u)),V,r*sin(tau*u));
    },true);
  }
  fruit(p,w,h,n=7,m=4){
    this.sheet(n,m,(s,t)=>{
      const b=(t-.5)*3.08,r=cos(b)*w;
      return add(p,[sin(tau*s)*r,h*sin(b),cos(tau*s)*r]);
    },true);
  }
}

export function meadowSurvey(index,ground=meadowGround){
  const level=i=>ground(-1.19+i*.36+.073*sin(i*.7),-2.35-i*2.31);
  const y=level(index);
  const mean=(level(index-2)+3*level(index-1)+4*y+3*level(index+1)+level(index+2))/12;
  return max(y-.109,min(y+.106,mean));
}

function wood(batch,ground,rand,count,setback){
  const timber=batch("oak"),split=batch("cracks"),nails=batch("oxide");
  const fitted=setback!==undefined;
  const surveyGround=fitted?(x,z)=>ground(x,z-setback):ground;
  // Bevelled hewn section with a slight twist. Four charts put the grain
  // along the timber. End grain is visible on the chipped top of each post.
  function beam(a,b,w,h,rail){
    const axis=sub(b,a),right=unit(rail?cross(axis,up):cross([.02,0,1],axis));
    const vertical=unit(cross(axis,right)),phase=tau*rand();
    // Hand-split cross section with a partly slanted crown and end checks.
    const corners=[[-.72,-1],[.7,-1],[1,-.74],[1,.74],[.76,1],[-.77,1],[-1,.68],[-1,-.73]];
    const strips=rail?2:5;
    function sample(i,t,q) {
      const [u,v]=corners[i], [x,y]=corners[(i+1)%8];
      const a=mix(u,x,t),b=mix(v,y,t);
      const rough=sin((a+b)*92+q*2+i)*.001;
      return [a*w+rough,b*h+rough,(rail?0:(.014*a-.022*b)+.012*rand())];
    }
    const shape=[];
    for(let i=0;i<8;i++)for(let s=0;s<strips;s++){
      const p=sample(i,s/strips,s/strips);
      if(!rail&&s>0&&rand()<.19)p[2]-=.03;
      shape.push(p);
    }
    const point=(i,t)=>{
      const [x,y,chip]=shape[i%shape.length];
      const scallop=.0025*sin(i*13+t*11+phase)+.001*cos(i*5+t*39);
      const center=add(a,axis,t);
      center[1]+=chip*t**13-(rail?.01:0)*sin(PI*t);
      const worn=1-(rail?.018:.117)*t**13;
      return add(add(center,right,(x+scallop)*worn),vertical,(y+scallop*.73)*worn);
    };
    for(let i=0;i<8;i++){
      const q=rand()*.25;
      timber.sheet(strips,15,(u,v)=>point(i*strips+Math.round(u*strips),v));
      if(i%2===0) for(let k=0;k<3;k++){
        const start=k===0?.69:rand()*.64,len=k===0?.309:.09+.27*rand();
        split.sheet(1,9,(u,t)=>{
          const v=start+t*len;
          const offset=strips*(.073+q+.281*k+.022*sin(t*8+i)+.021*u*(.12+t));
          const index=i*strips+floor(offset);
          const A=point(index,v),B=point(index+1,v);
          const edge=add(A,sub(B,A),offset-floor(offset));
          return add(edge,unit(cross(sub(B,A),axis)),.00136);
        });
      }
    }
    for(const t of [0,1]){
      const center=timber.vertex(add(a,axis,t),.5,.5);
      const ring=shape.map(([x,y],i)=>timber.vertex(point(i,t),x/w*.5+.5,y/h*.5+.5));
      for(let i=0;i<ring.length;i++){
        const j=(i+1)%ring.length;
        timber.indices.push(...(t?[center,ring[i],ring[j]]:[center,ring[j],ring[i]]));
      }
    }
  }
  let last;
  for(let i=0;i<count;i++){
    const z=-2.35-i*2.31-(setback??0),x=-1.19+i*.36+.073*sin(i*.7),y=ground(x,z);
    const post=[[x,y-.12,z],[x+.097*(rand()-.62),y+1.16+rand()*.083,z+.081*(rand()-.5)]];
    beam(...post,.077,.088,false);
    const sockets=[.37,.771].map(t=>{
      // Keep the rail within each post even at a crest. Smooth the grade
      // over adjacent spans rather than fitting a horizontal line in space.
      const survey=meadowSurvey(i,surveyGround);
      const height=survey+.374+(t-.37)*1.32;
      const along=(height-post[0][1])/(post[1][1]-post[0][1]);
      const axis=add(post[0],sub(post[1],post[0]),along);
      return fitted?axis:add(axis,[.105,0,.02]);
    });
    if(last){
      for(const [j,s] of sockets.entries()){
        const run=sub(s,last[j]);
        // Seat both rail ends inside the post, with a small internal gap.
        // The existing surface-mounted rails retain their original overhang.
        if(fitted){
          const inward=unit(run);
          beam(add(last[j],inward,.011),add(s,inward,-.011),.036,.061,true);
        }else beam(add(last[j],run,i===1?-.043:-.002),add(s,run,.002),.039,.068,true);
      }
    }
    for(const s of sockets){
      if(fitted)for(const side of [-1,1]){
        if((side<0&&i===count-1)||(side>0&&!i))continue;
        const pin=add(s,[.079,.003*side,side*.044]);
        nails.spindle(add(pin,[-.14,0,0]),pin,.006,7,1);
        nails.fruit(pin,.01,.009);
      }else nails.fruit(add(s,[.045,0,.012]),.012,.011);
    }
    last=sockets;
  }
}

function terrain(batch,ground,rand,controls){
  const botanical=controls?.petalDetail??0;
  // Nonlinear spacing preserves foreground relief. The far boundary lies
  // behind the low ridge and several hedgerows.
  batch("loam").sheet(106,134,(u,v)=>{
    const z=1-110*v**2.4,x=(u-.5)*(6+2.05*abs(z));
    return [x,ground(x,z)-.009,z];
  });
  const bole=batch("bark");
  const limb=(from,to,w)=>bole.spindle(from,to,w,5,.59);
  function leafyCrown(p,r,cloud,phase,random,strength){
    // Keep the tips joined to the silhouette. Small adjacent clumps overlap
    // the parent envelope, with a sparse skirt of leaves on each margin.
    const lean=.23*sin(phase),aspect=.69+.39*random();
    const reach=(a,b)=>r*(.76+.11*sin(3*a+phase+1.3*b)+.085*cos(5*a-b+phase))*
      (1+botanical*(-.23+.19*sin(a*2+phase+b*3)+.08*cos(a*7+b)));
    function offset(a,b,radius){
      return [radius*(cos(b)*sin(a)+lean*sin(b)),radius*aspect*sin(b),radius*cos(b)*cos(a)];
    }
    cloud.sheet(12-Math.round(3*botanical),7-Math.round(2*botanical),(u,v)=>{
      const a=tau*u,b=3.08*(v-.5);
      return add(p,offset(a,b,reach(a,b)*(.94+.12*random())));
    },true);
    for(let j=0;j<7+floor(strength*4);j++){
      const a=phase+j*2.4+random()*.7,b=-.56+1.91*random();
      const collar=reach(a,b),size=r*(.21+.16*random())*(1-.24*botanical);
      const fork=add(p,offset(a,b,collar-.14*size));
      const fringe=batch(random()<.46?"grove":"shade");
      const rise=size*(.57+.55*random());
      if(botanical){
        // Fan out into irregular sunlit tips. The major fork remains
        // connected while smaller lobes leave gaps between the crowns.
        const tangent=[cos(a),0,-sin(a)];
        const aspect=1+botanical*(.31*sin(a*5+phase)+.16*cos(b*4));
        fringe.sheet(5,3,(u,v)=>{
          const t=3*(v-.5),s=tau*u,rad=size*cos(t)*(1+.21*botanical*cos(3*s+a-t));
          return add(add(fork,[rad*cos(s)*aspect,rise*sin(t),rad*sin(s)/aspect]),tangent,
            botanical*size*.39*sin(t+a));
        },true);
      }else fringe.fruit(fork,size,rise,5,3);
      const leaves=batch("hedgeTips");
      for(let k=0;k<5;k++){
        const yaw=a+2.1*(random()-.5),pitch=random()*1.94-.45;
        const U=[cos(yaw),0,-sin(yaw)];
        const D=[cos(pitch)*sin(yaw),sin(pitch)*rise/size,cos(pitch)*cos(yaw)];
        const start=add(fork,D,.54*size);
        const tip=add(fork,D,(1.12+.43*random())*size);
        const mid=add(add(fork,D,size),up,size*.08);
        const A=leaves.vertex(start),B=leaves.vertex(add(mid,U,.19*size),0,.5);
        const C=leaves.vertex(tip,.5,1),E=leaves.vertex(add(mid,U,-.18*size),1,.5);
        leaves.indices.push(A,B,C,A,C,E);
      }
    }
  }
  function crown(p,r) {
    const cloud=batch(rand()<.51?"grove":"shade");
    const phase=tau*rand();
    const strength=controls?.branching??0;
    const spray=stream(controls?.seed??0,"spray."+p.map(metric).join("."));
    if(controls?.fine){
      // Consume the original 9-by-7 vertices and 23 three-draw tufts so
      // changing the edge detail never moves a tree, trunk or hedge root.
      for(let j=0;j<9*7+23*3;j++)rand();
      return leafyCrown(p,r,cloud,phase,spray,strength);
    }
    // Overlapping lobes follow each branch fork, with irregular tufts at
    // the silhouette. Scales are in metres and independent of the lens.
    cloud.sheet(9,6,(u,v)=>{
      const a=tau*u,b=3.03*(v-.5);
      const f=r*(1+.15*sin(4*a+phase+b*3)+.09*sin(7*a-b+phase)+.16*(rand()-.5));
      if(!strength)return add(p,[f*sin(a)*cos(b),f*.93*sin(b),f*cos(a)*cos(b)]);
      const d=f*(1-strength*(.28+.17*cos(3*a+phase+2*b)));
      return add(p,[d*sin(a)*cos(b)+strength*r*.18*sin(b),d*.83*sin(b),d*cos(a)*cos(b)]);
    },true);
    if(strength){
      // Break the smooth crown into uneven fans carried by radial twigs.
      // Keep the parent random stream unchanged for subsequent trees.
      for(let j=0;j<23;j++){rand();rand();rand();}
      for(let j=0;j<6+floor(5*strength);j++){
        const a=phase+j*2.4+.46*spray(),b=.12+1.29*sin(j*1.77+phase);
        const direction=[sin(a)*cos(b),sin(b),cos(a)*cos(b)];
        const extension=r*(.77+strength*(.41*spray()+.14*sin(a*3+phase)));
        const fork=add(p,direction,extension);
        const side=[cos(a),0,-sin(a)];
        const leaf=batch(spray()<.48?"shade":"grove");
        limb(add(p,direction,r*.37),fork,.034*r);
        for(let k=-2;k<=2;k++){
          const base=add(fork,direction,-r*(.29+.06*spray()));
          const tip=add(add(fork,side,k*r*.12),direction,r*(.04+.24*spray()));
          const mid=add(add(base,sub(tip,base),.55),[0,r*.071,0]);
          const w=r*(.066+.096*spray());
          const A=leaf.vertex(base),B=leaf.vertex(add(mid,side,w));
          const C=leaf.vertex(tip),D=leaf.vertex(add(mid,side,-w));
          leaf.indices.push(A,B,C,A,C,D);
        }
      }
      return;
    }
    for(let j=0;j<23;j++){
      const a=tau*rand(), b=(rand()-.5)*2.87;
      const d=[sin(a)*cos(b),sin(b)*.89,cos(a)*cos(b)];
      const n=[cos(a),.5*sin(a),-sin(a)];
      const q=add(p,d,.74*r);
      const root=cloud.vertex(add(q,n,-.168*r));
      const other=cloud.vertex(add(q,n,.169*r));
      const tip=cloud.vertex(add(p,d,(1.05+rand()*.31)*r));
      cloud.indices.push(root,other,tip);
    }
  }
  function tree(x,z,h){
    const habit=sin(x*6.83+z*2.07);
    const spread=1+botanical*(.27*habit-.13);
    h*=1+botanical*(.19*cos(x*3.18-z*.5)-.08);
    const y=ground(x,z),top=[x+.047*h,y+.72*h,z-.04*h];
    const foot=[x,y-.92,z];
    limb(foot,top,h*.069);
    // Raised roots and an understory visibly join the trunk to the bank,
    // including at distant grazing angles through the depth of field.
    for(let j=0;j<6;j++){
      const angle=tau*j/6;
      const X=x+h*.195*cos(angle), Z=z+h*.12*sin(angle);
      limb([x,y+h*.11,z],[X,ground(X,Z)-.14,Z],.039*h);
    }
    for(let j=0;j<10;j++){
      const u=.38+.048*j, a=2.4*j+rand()*.57;
      const rise=h*(.23+rand()*.117)*(1-.24*botanical*habit),w=h*(.31+rand()*.12)*(1.4-u)*spread;
      const base=add(foot,sub(top,foot),u);
      const elbow=add(base,[cos(a)*w*.62,rise*.36,sin(a)*w*.63]);
      limb(base,elbow,h*.024);
      for(const side of [-1,1]){
        const bud=add(elbow,[cos(a+side*.83)*w*.54,rise*(.66+.22*rand()),sin(a+side*.83)*w*.54]);
        limb(elbow,bud,.014*h);
        crown(bud,h*(.164+rand()*.061)*(1+botanical*(.11*sin(j*2.4+side)-.21)));
      }
    }
    crown(top,.24*h*(1-.27*botanical));
    for(let j=0;j<5;j++){
      const xx=x+(.19*j-.38)*h,zz=z+.061*j*h,r=h*(.17+.036*cos(x+4*j));
      crown([xx,ground(xx,zz)+.23*r,zz],r);
    }
  }
  for(const [x,z,h] of [[-18,-46,4.78],[-21,-48,3.18],[-15,-47,2.26],
      [-38,-67,3.42],[-5,-68,5.35],[-2,-71,3.9],[21,-78,3],[35,-69,3.32],[38,-68,4.72]]){
    tree(x+rand()*1.7,z,h);
  }
  for(let i=0;i<94;i++){
    const z=-44-30*rand(),x=sin(i*.31)*.69*abs(z);
    const size=.42+rand()**2*.85;
    crown([x,ground(x,z)+size*.15,z],size);
  }
  if(controls){
    const random=stream(controls.seed,"hedge");
    const hedgerow=batch("hedgerow");
    for(let j=0;j<Math.floor(controls.hedge*134);j++){
      const x=(random()-.5)*58,z=-29-.29*x+2.5*sin(x*.21)-3*random();
      if(abs(x-5)<2.7||sin(x*.61)*.37+random()<.14)continue;
      const base=[x,ground(x,z)-.28,z],height=.85+random()**2*1.73;
      for(let k=0;k<4;k++){
        const a=k*2.4+random(),r=height*(.23+.24*random());
        const end=add(base,[r*cos(a),height*(.66+.36*random()),r*sin(a)]);
        hedgerow.spindle(base,end,.047,5,.21);
        crown(end,r);
      }
    }
  }
}

function plants(batch,ground,rand,density,flowers,controls){
  const pick=items=>items[floor(items.length*rand())];
  const patches=controls?.patchiness??0;
  const season=controls?.phenology??0;
  const fold=controls?.petalFold??0;
  const fine=controls?.fine;
  const botanical=controls?.petalDetail??0;
  // A short-wavelength tussock field modulates the longer drifts of hay.
  // Changing this field never consumes another plant's random stream.
  function bunch(x,z){
    const phase=sin(4.5*x+2.3*z)+.45*cos(8.2*z-.8*x);
    return [x+.094*patches*sin(x*13+phase),z+.082*patches*cos(11*z-phase),
      1+patches*(.23*phase-.17+.12*sin(11*x-5*z))];
  }
  const near=["blade","hay","grass","straw","olive"];
  const far=["fallow","ochre","moss"];
  function blade(p,w,h,a,b,id,detail){
    if(season&&id!=="leaves"){
      // Lean and height correlate within one tussock. Narrow senescent tips
      // curl across the lighter green cohort without changing the root.
      const old=id==="straw"||id==="hay"||id==="ochre";
      const tilt=.56*sin(p[0]*4+p[2]*9)+.37*sin(p[0]*21-p[2]*7+a);
      w*=1-season*(.42+.2*cos(7*a));
      h*=1+season*(.26*tilt-(old?.19:.08));
      b+=season*h*(.24*tilt+(old?.21:.07));
    }
    const habit=sin(p[0]*13+p[2]*7+a*3);
    const grassy=id!=="leaves";
    if(botanical){
      w*=1-botanical*(grassy?.31+.21*habit:.54);
      h*=1+botanical*(grassy?.18*cos(a*3-p[2]*2)-.08:-.15);
      b*=1-botanical*(grassy?.4+.31*habit:.39);
    }
    const U=[cos(a),0,sin(a)],B=[b*cos(a+1.3),0,b*sin(a+1.3)];
    const C=[rand()*.118+.03,h,0];
    if(botanical)C[0]*=1-botanical*(.65+.51*habit);
    const axis=t=>add(add(p,B,t*t),C,t);
    const mesh=batch(id);
    if(fine&&p[2]>-3.3&&id!=="leaves"){
      // Variation at the tussock scale combines with the individual
      // outward lean and a softer, twisting terminal section.
      const lay=sin(p[0]*3.4-p[2]*5.8)+.37*sin(13*p[0]+6*p[2]);
      const bend=.24*sin(4*a+lay)+.21*lay;
      const drop=.14+.11*cos(a+lay)+season*(.13+.16*sin(7*a+lay));
      const curl=.29*season*cos(3*a+lay);
      const lean=botanical*(.29*habit+.18*sin(p[0]*7+p[2]*4)-.09);
      const droop=botanical*.25*(.5+.5*sin(a*5.13+lay));
      mesh.sheet(1,(detail?4:3)+Math.round(botanical*(detail?3:1)),(u,t)=>{
        const theta=a+t*(1.37*sin(a+lay)+.6)+curl*7*t*t+botanical*habit*t;
        const thickness=w*(2*u-1)*(1-(.951+.04*botanical)*t**(1.7+botanical*(habit-.42)));
        if(botanical)return [
          p[0]+.33*C[0]*t+h*(bend*t*t+.19*cos(a)*t+curl*t*t*t+lean*t*(1-.38*t))+cos(theta)*thickness,
          p[1]+h*t*(1-drop*t*t-droop*t**3),
          p[2]+h*(.42*sin(a)*t*t+.16*lay*t+.41*curl*t*t*t+droop*t*sin(3*t+a))+sin(theta)*thickness];
        return [p[0]+.33*C[0]*t+h*(bend*t*t+.19*cos(a)*t+curl*t*t*t)+cos(theta)*thickness,
          p[1]+h*t*(1-drop*t*t),
          p[2]+h*(.42*sin(a)*t*t+.16*lay*t+.41*curl*t*t*t)+sin(theta)*thickness];
      });
      return;
    }
    if(detail){
      const side=[sin(a),0,-cos(a)];
      mesh.sheet(3,2,(u,v)=>{
        const r=w*(1-.945*v*v);
        return add(add(axis(v),U,r*cos(u*tau)),side,r*.285*sin(u*tau));
      },true);
    }else{
      const left=mesh.vertex(add(p,U,-w)),right=mesh.vertex(add(p,U,w),1,0);
      const top=mesh.vertex(axis(1),.5,1);
      const fold=mesh.vertex(add(p,[w*sin(a)*.61,0,-w*cos(a)*.61]),.5,0);
      mesh.indices.push(left,right,top,right,fold,top,fold,left,top);
    }
  }
  // Different densities by projected size, fixed to the meadow in world
  // space. No cards track the camera and no blades re-seed while moving.
  for(let i=0;i<floor(5900*density);i++){
    const d=.64+27*rand()**2.53;
    const x=(rand()-.5)*(1.72*d+.54),z=-d;
    const [X,Z,growth]=bunch(x,z);
    const y=ground(X,Z);
    const tall=.29+.087*sin(6*x-2.4*z)+.083*sin(3*x+1.3*z)+.104*rand();
    const id=d<3.3?pick(near):pick(far);
    for(let j=0;j<5;j++){
      const width=(.005+rand()*.009)*(1+max(0,d-2)*.23);
      const height=(tall+min(.31,.025*d))*(.68+rand()*.72);
      const base=add([X,y-.036,Z],[(rand()-.5)*.115,0,(rand()-.5)*.093]);
      blade(base,width,height*growth,rand()*tau,.09+rand()*.18,id,i%3===0&&d<3);
    }
  }

  function wheat(x,z,h){
    const p=[x,ground(x,z)-.042,z],D=[.071+rand()*.058,h,.091*rand()];
    if(fine){
      D[0]+=h*(.21*sin(4.3*x-3*z)+.19*cos(16*z+x));
      D[2]+=.26*h*sin(7*x+5*z);
    }
    const awn=1-botanical*(.35+.15*sin(39*x-11*z));
    const q=add(p,D,.76),head=add(p,D,1);
    const wheat=batch(rand()>.45?"ear":"grain");
    if(fine){
      const elbow=add(add(p,D,.37),[-.16*D[0],0,-.22*D[2]]);
      batch("reed").spindle(p,elbow,.0028,4,.78);
      batch("reed").spindle(elbow,q,.00218,4,.63);
    }else batch("reed").spindle(p,q,.0028,4,.49);
    wheat.spindle(q,head,.004*awn,4,.25);
    const a=rand()*tau;
    for(let i=0;i<8;i++){
      const start=add(p,D,.76+i*.028);
      const b=a+i*2.4;
      const point=add(add(start,D,.048),[cos(b)*.016*awn,.008,sin(b)*.016*awn]);
      wheat.spindle(start,point,.0058*awn,3,.11);
    }
  }
  for(let i=0;i<floor(273*density);i++){
    const d=1.1+rand()*5,x=(rand()-.5)*1.64*d;
    const h=.5+rand()*.493;
    if(abs(x)<.32&&d<2.2)continue;
    const [X,Z,growth]=bunch(x,-d);
    wheat(X,Z,h*growth);
  }

  function bloom(x,z,height,type,size){
    const p=[x,ground(x,z)-.016,z];
    const local=stream(controls?.seed??0,"bud."+metric(x)+"."+metric(z));
    const exposure=.54*sin(2.3*x+4.1*z)+.46*cos(x-.7*z);
    const vitality=season*(.27*exposure+.38*(local()-.5));
    height*=1+.49*vitality;
    size*=1+vitality;
    const silk=stream(controls?.seed??0,"detail."+metric(x)+"."+metric(z));
    const large=type==="poppy";
    // Keep a coherent plant scale from root to crown. Do not enlarge
    // individual foreground blossoms to make up for fewer distant blooms.
    size=mix(size,min(size*(large?.63+.16*silk():.68+.22*silk()),large?.046:.026),botanical);
    const stemScale=1+botanical*(-.49+.18*(silk()-.5)+.09*exposure);
    const waveX=botanical*(.039*sin(7*z+4*x)+.027*(silk()-.5));
    const waveZ=botanical*.042*cos(6*z-9*x);
    height*=1+botanical*(.11*(silk()-.5)-.046);
    const lean=(rand()-.35)*.19;
    const shape=stream(controls?.seed??0,"petals."+metric(x)+"."+metric(z));
    const bow=fold*(shape()-.5)*.116, rise=fold*(.044+shape()*.064);
    const arc=t=>add(p,[lean*t+.047*sin(t*PI)+bow*sin(t*PI*1.52)+waveX*sin(PI*t*1.83),
      (height+rise)*t,.034*t*t+bow*sin(tau*t)*.37+waveZ*sin(PI*t)]);
    const stem=batch("stems");
    let top=arc(1);
    const detail=z> -3.4;
    const joints=4+(detail?Math.round(fold*5):0)+Math.round(botanical*(detail?7:1));
    for(let n=0;n<joints;n++)stem.spindle(arc(n/joints),arc((n+1)/joints),
      (large?.0035:.0024)*(1+fold*.33)*stemScale*(1+botanical*.29*(1-n/joints)),4,
      (1+botanical*.29*(1-(n+1)/joints))/(1+botanical*.29*(1-n/joints)));
    for(let j=0;j<4;j++)
      blade(arc(.17+j*.146),.019,.065+rand()*.07,j*2.4,.12,"leaves",true);
    const stage=controls?clamp(controls.bloom+.54*(rand()-.5)+.13*sin(x*5+z*2)+.59*vitality):.5;
    let axis=controls?unit([rand()-.5,.14+.97*rand(),rand()*1.22-.34]):
      unit([rand()-.51,.28+rand()*.75,rand()*.68+.32]);
    if(fold){
      const lightward=[shape()-.46,.38+.42*shape(),.23+.62*shape()];
      axis=unit(axis.map((v,i)=>mix(v,lightward[i],fold*.78)));
    }
    const form=stream(controls?.seed??0,"silk."+metric(x)+"."+metric(z));
    if(fine){
      // Tilt the head around the last stem internode. A minority curl
      // down or away, revealing the sepals and the outside of the cup.
      const facing=form(),turn=tau*form()+season*1.17*exposure,bias=facing<.28?-.62:.36;
      const elevation=stage<.18?-.49:.19+.64*form();
      axis=unit([.69*sin(turn)+lean,elevation,.62*cos(turn)+bias]);
      const length=large?.042:.027;
      const bend=add(top,unit([lean*2+axis[0]*.42,1,axis[2]*.28]),length*.65);
      const tip=add(bend,axis,length*.49);
      const thickness=(large?.0035:.0024)*(1+fold*.33)*stemScale;
      stem.spindle(top,bend,thickness,5,.95);
      stem.spindle(bend,tip,thickness*.95,5,1.33);
      top=tip;
    }
    if(stage<.18||stage>.87){
      const bud=batch(stage<.18?"calyx":"capsule");
      const r=size*(.16+rand()*.083);
      const head=add(top,axis,r*.93);
      bud.fruit(head,r,1.53*r,8,5);
      for(let i=0;i<6;i++){
        const a=tau*i/6;
        const end=add(add(head,axis,r*1.21),[cos(a)*r*.82,0,sin(a)*r*.82]);
        bud.spindle(top,end,r*.24,3,.15);
      }
      return;
    }
    const [U,V]=basis(axis);
    const radial=(a,r,h)=>add(add(add(top,U,r*cos(a)),V,r*sin(a)),axis,h);
    if(controls)size*=(.73+.45*rand())*(.5+.5*clamp((stage-.18)*4));
    if(fine){
      const cup=batch("calyx");
      const joint=add(top,axis,-size*.11);
      cup.spindle(joint,add(top,axis,size*.07),size*.101,7,1.89);
      for(let j=0;j<5;j++){
        const a=tau*j/5+.23*form();
        const reach=size*(.31+.18*form());
        cup.sheet(2,3,(u,v)=>radial(a+(u-.5)*(.2+.92*sin(PI*v)),
          size*.059+reach*v,size*(-.105+.26*v*v)));
      }
    }else if(fold){
      // Cup and sepals bridge each tilted flower to the curved stem.
      const cup=batch("calyx");
      cup.spindle(arc(1-1/joints),add(top,axis,size*.045),size*.054,6,3.3);
      for(let j=0;j<4;j++)cup.spindle(top,radial(j*PI*.5,size*.31,size*.031),size*.054,4,.11);
    }
    const count=controls?(large?4+floor(rand()*3):9+floor(rand()*8)):large?5:detail?13:8;
    const start=rand()*tau;
    const tone=large?(rand()<.32?"vermilion":"poppy"):"daisy";
    const tissue=batch(fine&&large&&form()<.3?"scarlet":tone);
    const opening=fine?clamp(stage*.88+form()*.39-.17):0;
    for(let i=0;i<count;i++){
      const tilt=(large?.18:.096)+rand()*(large?.48:.27)+(controls?(.5-stage)*1.67:0);
      const a=start+i*tau/count+rand()*.16, length=size*(controls?.68+rand()*.44:.83+rand()*.21);
      const twist=fold*(shape()-.5)*.78, wave=tau*shape(), flare=fold*(.1+.2*shape());
      const crease=local()*tau,ruffle=.07+local()*.084;
      // Adjacent petals curl and fray by different amounts as the cup opens.
      // Stable per-flower sampling avoids rerolling another plant at a bud transition.
      const senescence=season*clamp((stage-.44)*2.9);
      const missing=senescence>.45&&local()<senescence*(large?.11:.23);
      const lobe=season*(local()-.5)*.39;
      if(fine){
        // One thin sheet has a shared front and back in the optical
        // backend. Avoid stacking nearly coincident surfaces in backlight.
        const radius=length*(large?1.02+.24*form():.87+.22*form());
        const lift=large?.51*(1-opening)+.34*tilt+(i%2?.04:.22):.46*tilt;
        const gather=large?.63+.29*form():.48;
        const phase=tau*form(),flute=.035+.077*form();
        if(missing)continue;
        const near=detail&&large;
        const radialSteps=(detail?(large?11:4):(large?5:2))+Math.round(botanical*(near?17:detail?2:large?3:0));
        const lengthSteps=(detail?6:3)+Math.round(botanical*(near?7:detail?1:large?2:0));
        const skew=botanical*(silk()-.5)*.16;
        const frill=botanical*(.02+.021*silk());
        tissue.sheet(radialSteps,lengthSteps,(u,v)=>{
          const side=2*u-1,rim=v**3;
          const curl=twist*v*v*.7+.06*sin(v*3+phase);
          const theta=a+side*gather*tau/count*(.28+.72*sin(2.22*v))+curl+lobe*v*v;
          const scallop=season*ruffle*rim*(.48*sin(18*u+crease)+.52*sin(31*u+phase));
          const torn=senescence*.18*Math.exp(-130*(u-.5-.29*sin(crease))**2);
          const r=radius*(.072+v*(.89-.19*side*side)+.034*rim*sin(14*u+phase)+scallop-torn*rim+lobe*v);
          const ribs=flute*sin(u*21+phase+3*v)*v*v;
          const cup=lift*v+.13*sin(PI*v)+.18*side*side*v+side*twist*v*.35;
          const oldLift=cup+ribs-.24*opening*rim+scallop*.63+v*v*(lobe-.56*senescence);
          if(!botanical)return radial(theta,r,radius*oldLift);
          // A flared fan with round shoulders, cupped sides, radiating
          // pleats and an uneven terminal margin. Fine ridges fade before
          // the distant sample spacing would turn them into jagged spikes.
          const breadth=Math.sqrt(max(0,1-side*side*.985));
          const lip=frill*(sin(16*u+phase)+.48*sin(33*u+crease))*rim*(near?1:.27);
          const edge=.69+.27*breadth+.048*sin(5*u+wave)+skew*side;
          const throat=.058+(.98-.16*side*side)*v;
          const outline=radius*(throat*mix(1,edge,v*v)+lip-.39*torn*rim);
          const angle=a+side*gather*tau/count*(.18+.82*sin(2.52*v))+
            .51*twist*v*v+skew*v+.07*sin(PI*v+phase);
          const pleat=sin(17*u+crease+v*1.8)*(.035+.24*flute)*v*v;
          const liftAtEdge=(large?.26:.11)*(1-opening)+.65*lift+skew;
          const silkHeight=v*(liftAtEdge+.25*side*side+.093*side*twist)+.075*sin(PI*v)
            +pleat+.76*lip-(.14*opening+.23*senescence)*rim;
          return radial(mix(theta,angle,botanical),mix(r,outline,botanical),
            radius*mix(oldLift,silkHeight,botanical));
        },false,true);
        continue;
      }
      if(missing)continue;
      // Two sides share the boundary. Ruffled petal tips sag slightly at
      // the outer edge while their bases follow the centre cup.
      const petal=(u,v)=>{
        const theta=a+(u-.5)*tau/count*(large?1.36:1.12)*(.36+.64*sin(PI*v*.83))+twist*v*v+lobe*v*v;
        const r=length*(.07+.92*v*(1-(u-.5)**2*.56)+.021*cos(u*20)*v+.046*fold*v*v*sin(10*u+wave));
        const cup=(u-.5)**2*.57*v+.1*sin(u*18+i)*v*v*v;
        const ripple=flare*(.64*sin(PI*v)+v*(u-.5)*sin(wave)+.36*sin(u*16+wave+3*v)*v*v);
        return radial(theta,r,length*(v*tilt+cup+.12*sin(PI*v)+ripple+v*v*(lobe-.56*senescence)));
      };
      const dense=detail&&large&&fold;
      for(const back of [false,true])tissue.sheet(dense?10:detail&&large?6:2,dense?5:detail?3:2,(s,t)=>{
        const p=petal(s,t);
        return back?add(p,axis,-.00049):p;
      },false,!back);
    }
    const center=batch(large?"ink":"pollen");
    const disc=fine?size*(.14+.071*form()):size*.26;
    center.fruit(add(top,axis,.003),disc,fine?disc*.83:size*.203,detail?10:6,4);
    if(detail&&fine&&large){
      for(let i=0;i<16;i++){
        const a=tau*i/16;
        const tip=radial(a,disc*(1.22+.37*form()),size*(.17+.16*form()));
        center.spindle(radial(a,disc*.6,.002),tip,.00062*(1-.31*botanical),3,.61);
        batch("pollen").fruit(tip,.0013*(1-.28*botanical),.0019*(1-.2*botanical),4,3);
      }
      return;
    }
    if(detail){
      for(let i=0;i<11;i++){
        const point=radial(i*tau/11,size*.19,.002);
        batch("pollen").spindle(point,add(point,axis,size*.195),size*.019,3,.7);
      }
    }
  }
  // Blended drifts with gaps preserve a view along the fence.
  const clumps=[[.56,-1.38,.814],[.84,-2.13,.694],[-.31,-1.69,.665],
    [.25,-3.07,.63],[-1.08,-3.72,.81],[1.84,-4.39,.67],[.56,-5.16,.68]];
  for(const [x,z,h] of clumps){
    for(let j=0;j<Math.round(8*flowers);j++){
      if(controls)rand=stream(controls.seed,"bloom."+x+"."+j);
      const poppy=j===0||rand()<.26;
      const q=j===0?0:1;
      const X=x+q*(rand()-.5)*.64,Z=z+(rand()-.5)*q*.44;
      const colony=botanical*q*(poppy?.09:.68);
      const drift=sin(x*17-z*2+j%2*4);
      bloom(mix(X,x+.19*drift,colony),mix(Z,z+.14*cos(x*7+j%2),colony),
        h+q*((rand()-.5)*.329-.11)+colony*(.09*drift-.056),poppy?"poppy":"daisy",poppy?.062:.035);
    }
  }
  for(let i=0;i<floor(70*flowers);i++){
    if(controls)rand=stream(controls.seed,"drift."+i);
    const d=3.72+rand()*7;
    const p=rand()<.39;
    bloom((rand()-.5)*d*1.38,-d,.58+rand()*.29,p?"poppy":"daisy",p?.061:.043);
  }
}

const palette={
  oak:[.392,.297,.216],cracks:[.042,.027,.018],oxide:[.148,.065,.028],
  loam:[.29,.269,.081],bark:[.077,.039,.015],grove:[.115,.131,.041],shade:[.054,.072,.021],
  blade:[.161,.329,.037],hay:[.392,.337,.088],grass:[.194,.282,.031],
  straw:[.47,.324,.103],olive:[.178,.287,.054],
  fallow:[.358,.267,.079],ochre:[.338,.289,.119],moss:[.148,.197,.039],
  ear:[.792,.51,.168],grain:[.502,.354,.127],reed:[.263,.283,.035],
  leaves:[.087,.169,.018],stems:[.153,.223,.026],
  poppy:[.951,.037,.011],vermilion:[1,.119,.026],daisy:[.906,.849,.689],
  scarlet:[.817,.018,.029],hedgeTips:[.184,.211,.071],
  calyx:[.144,.207,.056],capsule:[.28,.165,.058],hedgerow:[.083,.051,.033],
  pollen:[.94,.471,.029],ink:[.035,.009,.014]
};

const fixed=new Set(["hedgeTips","hedgerow","loam","oak","oxide","cracks","bark","grove","shade","fallow","ochre","moss"]);
export function meadowScene(options={}){
  const {seed=371,density=1,flowers=1,wind=1,posts=13,detail,bloom=.51,hedge=1,
    branching=0,patchiness=0,petalFold=0,phenology=0,petalDetail=0,fenceSetback,botanicalDetail="standard"}=options;
  const fine=botanicalDetail==="fine"||petalDetail>0;
  const active=fine||["phenology","bloom","hedge","branching","patchiness","petalFold","fenceSetback"].some(k=>Object.hasOwn(options,k));
  if((detail!==undefined&&!["preview","production"].includes(detail))||(active&&detail==="preview")||
    !["standard","fine"].includes(botanicalDetail)||
    ![branching,patchiness,petalFold,phenology,petalDetail].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||
    (fenceSetback!==undefined&&(!Number.isFinite(fenceSetback)||fenceSetback<0||fenceSetback>1.5))||
    ![bloom,hedge].every(Number.isFinite)||bloom<0||bloom>1||hedge<0||hedge>2)
    throw Error("Invalid meadow controls or incompatible preview detail");
  const controls=active||detail==="production"?{seed,bloom,hedge,branching,patchiness,petalFold,fine,phenology,petalDetail}:null;
  if(!Number.isSafeInteger(seed)||![density,wind,flowers].every(Number.isFinite)||
      density<.1||density>2||wind<0||wind>2||flowers<0||flowers>2||
      !Number.isInteger(posts)||posts<2||posts>35)throw Error("Invalid meadow controls");
  const field=(x,z)=>meadowGround(x,z,seed);
  const scene={version:1,units:"m",up:"Y",meshes:[],nodes:[],materials:[],clips:[]};
  const map=new Map();
  const batch=id=>{
    if(!map.has(id))map.set(id,new Batch(id));
    return map.get(id);
  };
  terrain(batch,field,randomize(seed),controls);
  wood(batch,field,randomize(seed+75),posts,fenceSetback);
  plants(batch,field,randomize(seed+357),density,flowers,controls);
  const clip={id:"wind",durationMs:2000,loop:true,tracks:[],meshSamples:[]};
  const maps=textures(seed,petalDetail);
  for(const [id,m] of map){
    if(!m.indices.length)continue;
    const mesh={...m};
    if(!fixed.has(id)&&wind>0){
      clip.meshSamples.push(animate(mesh,(p,i,time)=>{
        const [x,y,z]=[p[i],p[i+1],p[i+2]];
        const h=max(0,y-field(x,z)-.005);
        const ripple=fine?.26*sin(5*x+7*z+time*tau)+.21*sin(9*x-5*z+time*PI):0;
        const lag=phenology*(.13*sin(4*x+3*z)+.09*cos(10*z-5*x));
        const bend=.141*wind*h*(breeze(x,z,time+lag)+ripple*(1-.51*petalDetail))*(1-.12*petalDetail);
        p[i]=metric(x+bend*h);
        p[i+1]=metric(y-h*bend*bend*.57);
        p[i+2]=metric(z+bend*h*.23+.083*ripple*h*h*wind);
      },7));
    }
    mesh.normals=normals(mesh).map(metric);
    scene.meshes.push(mesh);
    const material={id,baseColor:palette[id],metallic:id==="oxide"?.56:0,roughness:id==="oxide"?.47:.77};
    if(id==="loam")material.baseColorPng=maps.earth;
    if(id==="oak")material.baseColorPng=maps.timber;
    if(id==="poppy"||id==="vermilion"||id==="scarlet")material.baseColorPng=maps.petal;
    scene.materials.push(material);
    scene.nodes.push({id,meshId:id,materialId:id,parentId:null,transform:{
      translation:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1],pivot:[0,0,0]
    }});
  }
  if(!clip.meshSamples.length)delete clip.meshSamples;
  scene.clips.push(clip);
  return scene;
}
