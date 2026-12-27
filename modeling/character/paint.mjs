import {skinSamples} from "./measurements.mjs";
import { deflateSync } from "node:zlib";
import { clip, gauss as g, mix, sequence, smooth, tau } from "./surface.mjs";

const integer=n=>{
  const bytes=Buffer.alloc(4);
  bytes.writeUInt32BE(n>>>0);
  return bytes;
};
function chunk(name,bytes){
  const body=Buffer.concat([Buffer.from(name,"ascii"),bytes]);
  let crc=0xffffffff;
  for(const byte of body){
    crc^=byte;
    for(let bit=0;bit<8;bit++) crc=(crc>>>1)^(crc&1?0xedb88320:0);
  }
  return Buffer.concat([integer(bytes.length),body,integer(~crc)]);
}

function atlas(width,height,color){
  const row=1+3*width, raster=Buffer.alloc(row*height);
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const linear=color((i+.5)/width,(j+.5)/height);
    let k=row*j+1+i*3;
    for(const value of linear){
      raster[k++]=Math.round(255*(value<.0031308?12.92*clip(value):1.055*clip(value)**(1/2.4)-.055));
    }
  }
  const header=Buffer.concat([integer(width),integer(height),Buffer.from([8,2,0,0,0])]);
  return [...Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
    chunk("IHDR",header),chunk("IDAT",deflateSync(raster)),chunk("IEND",Buffer.alloc(0))])];
}

// Preserve welded topology on the closed shell. The region visible behind
// the hair uses a mirrored chart. No seam crosses the nose or forehead.
export const facialUV=([x,y])=>[.5+x/168,.5-y/240];

// Stable fields in millimetres of the head chart. The coarser fields vary the
// distribution of pigment itself. They do not encode shading or highlights.
export function tissue(seed){
  const random=sequence(seed);
  const data=Float32Array.from({length:128*128},()=>2*random()-1);
  return (x,y,size)=>{
    const a=x/size,b=y/size,i=Math.floor(a),j=Math.floor(b);
    const u=smooth(a-i),v=smooth(b-j);
    const left=i&127,right=(i+1)&127,top=(j&127)*128,bottom=((j+1)&127)*128;
    return mix(mix(data[top+left],data[top+right],u),mix(data[bottom+left],data[bottom+right],u),v);
  };
}

function pigmentation(c){
  const field=tissue(c.seed+7901);
  const amount=c.skinResponse;
  return (x,y,spot,original)=>{
    const a=Math.abs(x);
    const regional=(xc,yc,w,h)=>g((a-xc)/w)*g((y-yc)/h);
    const offset=field(x,y,27);
    const xx=x+2.2*field(31+x,y,14),yy=y+2*offset;
    const mid=field(xx,yy,6.7),fine=field(xx-21,yy,2.8);
    const orbit=regional(c.eyeOffset,1,19,12);
    const under=regional(c.eyeOffset-3,-8-.12*(a-c.eyeOffset),14,5);
    const cheek=regional(39,-21+.24*(a-36),22,15);
    const bridge=regional(3,-14,8,24);
    const nose=regional(4,-34,12,9)+.58*regional(11,-37,4,5);
    const chin=regional(0,-81,26,14);
    const beard=c.beard?regional(19,-77,30,21)+.75*regional(9,-51,14,6):0;
    const temples=regional(52,19,15,27);
    const lip=regional(0,-59,22,9);
    const brow=regional(0,33,49,27);
    const capillary=.84+.13*mid+.18*fine+.16*field(xx,yy,13);
    const flush=c.flush*capillary*((.105+.037*c.expression)*cheek+
      .141*nose+.048*chin+.075*lip+.038*bridge);
    const amber=.051*brow+.031*bridge+.05*temples;
    const continuous=c.orbitalSkin==="continuous";
    const cool=.077*chin+(continuous?.113:.151)*under*c.age+.098*orbit+.09*beard;
    const speckle=.038*field(xx,yy,1.8)+.031*field(xx+35,yy+6,4.5);
    const pores=(cheek+.71*nose+.25*brow)*speckle+
      (continuous ? .033*mid*temples+.02*fine*orbit+.042*mid*cheek+.027*offset*chin:0);
    const tone=.861+.051*offset+.034*mid+.022*fine+
      (.064*c.complexion-.142)*orbit-.099*c.age*under-.095*beard-
      .054*temples-.71*spot+.017*field(xx,yy,1.22)+pores;
    const color=[tone+.77*flush+.71*amber-.6*cool,
      tone-.77*flush-.07*amber-.53*cool,
      tone-.54*flush-amber+.22*cool];
    if(c.dermalDetail){
      // Resolve oil, vascular patches, warm pigment and fine pores at
      // independent scales. Offset both sides with a non-mirrored field.
      const local=c.dermalDetail,venous=under*(1+.28*mid)+.6*temples;
      const central=nose+.33*cheek+.46*bridge;
      const stain=.084*field(xx,yy,12)+.062*mid+.042*fine;
      const freckle=.19*(cheek+.4*bridge)*Math.max(0,-field(xx,yy,1.15)-.41);
      const pores=(.78*central+.22*cheek+.32*brow)*
        Math.max(0,field(x,y,.51)+.31*field(yy,xx,1.36)-.31);
      const capillaries=(.057+.053*mid+.047*fine)*(.96*cheek+.84*nose+.4*chin);
      const variation=stain*(.42+.74*cheek+.33*chin)-freckle-.118*pores;
      color[0]+=local*(variation+.39*capillaries-.064*venous);
      color[1]+=local*(variation-.78*capillaries-.048*venous+.044*brow);
      color[2]+=local*(variation-.45*capillaries+.023*venous-.059*brow);
    }
    if(c.skinTransport){
      // Anchored capillary and pigment patches, at different spatial
      // scales. Use measured absorption contrast, not a light direction.
      const optical=skinSamples[c.skinSample];
      const perfusion=(.56*mid+.44*offset+.38*fine)*(.26+.83*cheek+.62*nose+.28*chin);
      const melanin=field(xx+4,yy-3,3.2)*.083+field(yy,xx,9.2)*.12;
      const cap=c.skinTransport*(.58+.42*capillary);
      for(let k=0;k<3;k++){
        const chroma=optical[3+k]/optical[5];
        color[k]*=Math.exp(-cap*(melanin*(.71+.46*chroma)+.34*perfusion*(chroma-.28)));
      }
    }
    // Preserve freckles and a little of the original complexion response.
    return original.map((v,k)=>mix(v,color[k],amount*.89));
  };
}

export function epidermis(c){
  const {seed,age,eyeOffset,flush,freckles,facialDetail=0,expression=0,portraitAnatomy=0,complexion=0}=c;
  const organic=c.skinResponse?pigmentation(c):null;
  const rand=sequence(seed+38);
  const w=448,h=640;
  const speck=new Float32Array(w*h);
  for(let n=0;n<freckles*320;n++){
    const x=w*(.5+(rand()-.5)*.61),y=h*(.5+(rand()+rand()-.5)*.113);
    const r=.44+rand()**3*1.58,d=.1+.38*rand();
    for(let j=Math.floor(y)-4;j<y+4;j++)for(let i=Math.floor(x)-4;i<x+4;i++){
      speck[j*w+i]+=d*g((i-x)/r)*g((j-y)/r);
    }
  }
  return atlas(w,h,(u,v)=>{
    const x=(u-.5)*168,y=(.5-v)*240,a=Math.abs(x);
    const region=(xx,yy,rx,ry)=>g((a-xx)/rx)*g((y-yy)/ry);
    const cheek=region(37,-23,20,13);
    const nose=region(0,-31,14,11);
    const orbit=region(eyeOffset,1,18,10);
    const shadow=region(eyeOffset,-7,14,5);
    const vascular=flush*(cheek+.69*nose+.48*region(9,-54,18,9));
    const mottling=.017*Math.sin(x*.65+Math.cos(y*1.4))+.011*Math.sin(y*.9-x*.43);
    const spot=speck[Math.floor(v*h)*w+Math.floor(u*w)];
    const pore=.5+(rand()-.5)*(1-.84*complexion);
    const variation=(nose+.65*cheek-.76*orbit)*mottling+.05*(pore-.5)*(nose+cheek)
      -.052*region(22,-49,4,14)-.048*region(10,-57,17,8)
      +.014*Math.sin(x*.34+y*.46)*Math.cos(x*.27-y*.17);
    const micro=.028*Math.sin(.193*x+.55*Math.cos(y*.31))+
      .024*Math.sin(.43*y-.53*Math.cos(x*.23));
    const blood=portraitAnatomy*(.098*region(39,-18,19,13)+.12*region(11,-36,10,7))*
      (1+.35*Math.sin(x*.22-y*.19)+.26*Math.sin(y*.51+x*.48));
    const warmth=expression*(.17*cheek+.093*region(7,-37,12,7))*(1+4*micro)+blood;
    const tone=.88+pore*.057+mottling-.26*orbit-.12*shadow*age-spot+facialDetail*variation+
      expression*(micro*(.87*cheek+.34*nose+.26*region(13,27,35,22))+.075*shadow+.051*orbit)+
      portraitAnatomy*(.072*shadow+.065*orbit-.053*region(43,15,9,11)+
        .046*Math.sin(x*.45+.47*Math.sin(y*.61))*Math.sin(.43*y-.12*x)*(.68*cheek+.52*nose));
    let color;
    if(complexion){
      // Broad, asymmetric colour zones remain stable when the face turns.
      const cheekTint=region(38,-18,28,18)*(.79+.21*Math.sin(.12*x+.08*y));
      const warmer=complexion*(.085*cheekTint+.04*nose+.025*region(0,31,32,18));
      const cool=complexion*(.036*shadow+.055*region(8,-81,26,12));
      const graded=tone-complexion*(.72*mottling+.28*spot);
      color=[graded+.05*vascular+.16*warmth+warmer-cool,
        graded-.123*vascular-.21*warmth-.062*shadow-.21*cool,
        graded-.099*vascular-.12*warmth+.025*orbit+.32*cool];
    }else color=[tone+.064*vascular+.26*warmth,tone-.171*vascular-.08*shadow-.31*warmth,
      tone-.148*vascular+.03*orbit-.18*warmth];
    return organic?organic(x,y,spot,color):color;
  });
}

// Upper v=0 and lower v=1 meet the same seal. Keep this field independent
// of complexion so a face-only edit cannot change either mouth material.
export function vermilionAtlas(c,upper,original,scale){
  const noise=tissue(c.seed+908);
  const body=upper?[.69,.337,.452]:[.85,.477,.594];
  const edge=[.898,.814,.828];
  return atlas(256,64,(u,v)=>{
    const t=upper?v:1-v,x=(u-.5)*c.mouthWidth;
    const variation=noise(x,t*8,1.6);
    const rim=smooth((t-.64+.05*variation)/.37);
    const corner=smooth((Math.abs(u-.5)-.36)/.135);
    const blend=Math.max(rim,.82*corner);
    const groove=noise(x+.18*t,t*.72,.37);
    // Vary the vermilion border and vertical striations independently
    // of the skin-only complexion control and animated contact curve.
    const lipDetail=c.dermalDetail||0;
    const ripple=noise(x-.19*t+.08*variation,t*.42,.22);
    const folds=.033*groove+.023*variation+lipDetail*(.074*ripple-.072*groove**2)*
      smooth(t/.18)*(1-smooth((t-.72)/.28));
    return original.map((base,k)=>{
      const center=mix(body[k],base/Math.max(.001,c.skin[k]),.24)*
        (.899+.101*smooth(t/.25)+folds);
      const feather=smooth((t-.28+.12*variation+.074*groove)/.61);
      const transition=mix(blend,Math.max(feather,.9*corner),.76*lipDetail);
      const border=Math.max(smooth((t-.23+.121*variation+.063*groove)/.67),.98*corner);
      const soft=(c.referenceFit||0)*.12*(1-smooth(t/.92));
      const value=c.skin[k]*mix(mix(center,edge[k],soft),mix(edge[k],1,.82*(c.lipRoll||0)),mix(transition,border,c.lipRoll||0));
      return scale[k]>0?mix(base,value,c.skinResponse)/scale[k]:0;
    });
  });
}

export function irisAtlas(seed,clarity=0,detail=0,fit=0){
  const stroma=tissue(seed+127);
  const rand=sequence(seed+11);
  return atlas(192,192,(u,v)=>{
    const x=2*u-1,y=2*v-1,r=Math.hypot(x,y);
    const theta=Math.atan2(y,x)+.016*Math.sin(r*22);
    const fibres=.58+.13*Math.sin(53*theta)+.11*Math.sin(101*theta+4*r)+.14*rand()
      +clarity*(.064+.12*Math.sin(31*theta+3*r)+.09*Math.cos(16*theta-r*7));
    const ring=g((r-.53-.06*Math.cos(theta*14))/.11);
    if(detail){
      // A varying pupil collar, stroma and a soft outer edge. All
      // highlights come from the world lighting and optical geometry.
      const fold=.041*Math.sin(11*theta+seed)+.022*Math.sin(27*theta-5*r);
      const rim=.48+.52*(1-smooth((r-.76-fold*.33)/.26));
      if(fit){
        // Sample on a warped radial chart so bundles fork, merge and
        // break at the collar. No painted catchlights.
        const a=theta+.09*stroma(x,y,.38)+.071*fold;
        const strand=stroma(Math.cos(a)*7,Math.sin(a)*7+2*r,.33);
        const gap=stroma(x,y,.089);
        const collar=g((r-.61-fold)/.105);
        const tone=(.63+.33*strand+.17*gap+.13*collar)*(1-.53*smooth((r-.81+.31*fold)/.18));
        return [1.04,.91,.73].map((v,k)=>clip(mix(rim*fibres,
          tone*(v+.24*collar*(1-k*.59)),fit)));
      }
      const strands=.17*Math.cos(79*theta+3.1*Math.sin(r*6)+seed)+.08*Math.sin(21*theta-r*9);
      const pigment=(fibres+strands+.29*g((r-.58-fold)/.06))*(.55+.45*g((r-.65)/.21));
      const light=1-(.8+.1*clarity)*clip((r-.78)/.18);
      return [.26,.10,-.19].map((v,k)=>clip(mix(light*(fibres+v*ring),
        rim*clip(pigment+v*ring+(.1-.05*k)*fold),detail)));
    }
    const dark=1-(.8+.1*clarity)*clip((r-.78)/.18);
    return [dark*(fibres+.26*ring),dark*(fibres+.10*ring),dark*(fibres-.19*ring)];
  });
}

export function jerseyAtlas(depth){
  // Interlocking chevrons follow the panel's own UV charts, including the
  // shoulder folds. Warp and weft repeat across the rear chart boundary.
  return atlas(1024,224,(u,v)=>{
    const loop=128*u+.08*Math.sin(tau*(4*v+3*u));
    const column=2*Math.abs(loop-Math.floor(loop)-.5);
    const crossing=.5+.5*Math.cos(tau*(v*29+.39*column));
    const yarn=.5-.5*Math.cos(tau*column);
    const tone=1-depth*(.06+.32*(1-yarn)**2+.21*crossing**2);
    return [tone,tone,tone];
  });
}

// The atlas follows the rotating globe. Keep blood vessels away from the
// iris and do not paint specular reflections or a stationary lid shadow.
export function scleraAtlas(seed,detail=0){
  const random=sequence(seed+71);
  const vessels=Array.from({length:14},()=>[random()*tau,.07*random(),random()*tau]);
  return atlas(192,192,(u,v)=>{
    const x=2*u-1,y=2*v-1,r=Math.hypot(x,y),a=Math.atan2(y,x);
    const limb=g((r-.426)/.048);
    const angle=clip((r-.45)*2.5);
    let vessel=0;
    for(const [axis,bend,phase] of vessels){
      const d=a-axis+bend*Math.sin(17*r+phase)+.009*Math.cos(63*r+phase);
      if(Math.cos(d)>0)vessel+=g(Math.sin(d)/.008);
    }
    const color=[.92-.25*limb,.944-.22*limb-angle*(.17+.22*vessel),
      .97-.17*limb-angle*(.21+.21*vessel)];
    if(detail){
      const junction=g((r-.443)/.072);
      const pigment=clip((r-.44)*2.3)*(.16+.068*Math.sin(a*5+seed)+.19*vessel);
      const warmth=.046+.037*Math.sin(8*a+.57*Math.cos(5*r));
      color[0]-=detail*(.21*junction+.23*pigment);
      color[1]-=detail*(.16*junction+.91*pigment+warmth);
      color[2]-=detail*(.079*junction+.84*pigment+warmth);
    }
    return color;
  });
}
