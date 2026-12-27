import {clip,mix} from "./surface.mjs";
import {tissue,vermilionAtlas} from "./paint.mjs";

export function applySkin(scene,c,world){
  const amount=c.skinResponse??0;
  if(!Number.isFinite(amount)||amount<0||amount>1)throw Error("Invalid skin response");
  if(amount===0)return;
  const byId=new Map(scene.materials.map(m=>[m.id,m]));
  const blend=(id,target,roughness)=>{
    const m=byId.get(id);
    if(!m)throw Error("Missing portrait material "+id);
    m.baseColor=m.baseColor.map((v,k)=>clip(mix(v,c.skin[k]*target[k],amount)));
    m.roughness=mix(m.roughness,roughness,amount);
  };
  // Keep the existing scattering shell. Reduce the high-frequency variation
  // of the roughness lobe and preserve physical bump scale on features.
  blend("face",[1.07,1.075,1.095],.442);
  blend("neck",[.918,.855,.844],.515);
  blend("dermis",[.99,.76,.735],.485);
  blend("ear",[.79,.51,.489],.532);
  world.pigment.face.strength*=1-.71*amount;
  world.relief.face.scale*=1-.28*amount;
  world.roughnessMap.face.strength*=1-.49*amount;
  world.roughnessMap.face.cycles=Math.round(mix(world.roughnessMap.face.cycles,8,amount));
  world.roughnessMap.face.seed=(c.seed+3187)>>>0;
  // Use the same physical chart as facialUV. Smooth local masks describe
  // variations in surface oil, independent of the diffuse pigment pattern.
  const depth=amount*(c.dermalDetail||0);
  const width=depth?224:112,height=depth?320:160;
  const grain=tissue(c.seed+70531);
  if(depth){
    const face=byId.get("face");
    face.roughness=mix(face.roughness,.482,depth);
    world.relief.face.scale=mix(world.relief.face.scale,.000026,depth);
    world.skin.face*=1-.36*depth;
  }
  const values=Array.from({length:width*height},(_,k)=>{
    const x=168*((k%width+.5)/width-.5),y=240*(.5-(Math.floor(k/width)+.5)/height);
    const field=(a,b,w,h)=>Math.exp(-(((Math.abs(x)-a)/w)**2+((y-b)/h)**2));
    const oil=.34*field(0,-24,11,24)+.21*field(0,23,23,13)+.17*field(0,-81,15,8)
      +.15*field(34,-18,13,8)-.16*field(36,-41,12,17)-.14*field(26,-7,15,4);
    const moist=.163*field(5,-27,9,12)+.154*field(0,28,25,17)+.12*field(7,-72,8,5);
    const dry=.205*field(44,-29,19,17)+.11*field(18,-46,8,8);
    const noise=grain(x,y,1.6)*.065+grain(x,y,5.8)*.085+grain(x,y,.84)*.045;
    const relief=(c.poreRelief||0)*(.28*field(38,-24,18,16)+.21*field(25,-7,17,5)
      +.14*field(26,-57,13,13)+.11*grain(x,y,9.5)-.103*field(3,-29,6,9));
    return Math.min(255,Math.round(128*mix(1-amount*oil,Math.max(.51,1-.56*oil-moist+dry+noise+relief),depth)));
  });
  world.roughnessMap.face.response={width,height,values};
  if(c.poreRelief){
    // Fixed millimetre UV chart. Local pores are shallow basins with a
    // soft raised lip. Model the outer canthal lines as a fan of unequal
    // creases. Bake height only, leaving their contrast to the lighting.
    const strength=c.poreRelief*amount;
    const w=448,h=512;
    const relief=Array.from({length:w*h},(_,k)=>{
      const x=168*((k%w+.5)/w-.5),y=240*(.5-(Math.floor(k/w)+.5)/h);
      const a=Math.abs(x), bell=v=>Math.exp(-v*v);
      const field=(cx,cy,dx,dy)=>bell((a-cx)/dx)*bell((y-cy)/dy);
      const rough=.28+.33*field(32,-22,20,15)+.47*field(7,-30,9,9)+.19*field(0,26,38,18);
      const scale=.87+.13*grain(x,y,4.2);
      const val=grain(x+.9*grain(y,x,2.4),y,.63);
      const pore=.19*bell((val-.52)/.14)-.8*bell((val-.81)/.21);
      const u=a-c.eyeOffset-12;
      const crease=bell((u-8)/8)*(
        .39*bell((y+1+.33*u+.54*grain(x,y,4))/.52)+
        .28*bell((y-1+.09*u)/.44)+.32*bell((y+4+.58*u)/.59));
      const under=.31*field(c.eyeOffset,-8,12,5)*bell((y+9-.011*(a-c.eyeOffset)**2+.48*grain(x,y,6))/.55);
      const profile=rough*(pore*scale+.25*grain(x+7,y,1.61)+.18*grain(x,y,4.22))-crease-under;
      return Math.round(255*clip(.5+.49*profile));
    });
    world.relief.face.scale=mix(world.relief.face.scale,.000119,strength);
    world.relief.face.response={width:w,height:h,values:relief};
    world.roughnessMap.face.strength*=1+.69*strength;
  }
  // The lip chart runs outward from the seal in opposite directions for
  // upper/lower. Paint a feathered transition without touching positions.
  for(const id of ["lip","blush"]){
    const mat=byId.get(id);
    if(!mat)throw Error("Missing lip surface");
    const original=mat.baseColor;
    // The texture stores multiplicative linear weights in sRGB. A shared
    // envelope keeps both brighter rim and darker core representable.
    const scale=original.map((v,k)=>clip(mix(v,Math.max(v,c.skin[k]*1.09),amount)));
    mat.baseColorPng=vermilionAtlas(c,id==="lip",original,scale);
    mat.baseColor=scale;
    mat.roughness=mix(mat.roughness,id==="lip"?.464:.417,amount);
    world.pigment[id].strength*=1-.78*amount;
  }
  blend("seal",[.235,.11,.117],.5);
}
