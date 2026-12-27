import {deflateSync, crc32} from "node:zlib";
const {sin,cos,abs,floor,max,min}=Math;
const clamp=x=>min(1,max(0,x));
const mix=(a,b,k)=>a.map((v,i)=>v*(1-k)+b[i]*k);
const code=v=>Math.round(255*clamp(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055));
const word=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
function chunk(type,data){
  const bytes=Buffer.concat([Buffer.from(type),data]);
  return Buffer.concat([word(data.length),bytes,word(crc32(bytes))]);
}

// Paint linear values into portable sRGB. No texture files or scene URLs.
export function atlas(w,h,sample){
  const data=Buffer.alloc((3*w+1)*h);
  let p=0;
  for(let y=0;y<h;y++){
    p++;
    for(let x=0;x<w;x++){
      const rgb=sample((x+.5)/w,(y+.5)/h);
      for(let c=0;c<3;c++)data[p++]=code(rgb[c]);
    }
  }
  return [...Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
    chunk("IHDR",Buffer.concat([word(w),word(h),Buffer.from([8,2,0,0,0])])),
    chunk("IDAT",deflateSync(data)),chunk("IEND",Buffer.alloc(0))])];
}

export function stainStone(mesh,mat,noise,size=256) {
  // Wrap in noise space. Warped silica bands, mica, faults and grain
  // persist through a camera move, a relight and a save/reopen.
  mat.baseColorPng=atlas(size,size,(u,v)=>{
    const n=(f,off=0)=>noise(256*u/f+off,256*v/f);
    const warp=n(32)+.34*n(8)+.09*n(2);
    const band=abs(sin((u*3+v*2)*Math.PI+warp*2.7));
    const micro=n(1,6)*.23+n(2)*.18+n(4)*.19;
    let base=.44+micro+.14*n(16,101)+.09*n(64,58);
    if(band<.098)base+=.18;
    if(abs(n(16,17)+.17*n(4))<.054)base*=.38;
    return [base,base*.97,base*.89+.04];
  });
  mat.baseColor=mat.baseColor.map(n=>min(1,n*1.44));
}

// A continuous, slope-aware biome mask. A single raster spans all triangle
// edges, so an avalanche chute can cross hundreds of facets without seams.
export function paintRelief(mesh,point,noise,snowLine,treeLine,palette) {
  const {moraine,bed,moss,stone}=palette;
  return atlas(1024,768,(u,v)=>{
    const [x,y,z]=point(2*u-1,v);
    const a=noise(.73*x,.65*z), b=noise(.25*x,.34*z);
    const strata=noise(x/7+z/19,y*.64+z/17);
    const grit=noise(21*x,25*z)*.54+noise(x*7,z*9)*.48+noise(x*2,z*3)*.32;
    const texture=Math.max(.11,.83+.22*a+.18*b+.23*strata+.5*grit);
    if(y<-.12)return bed.map(n=>n*texture);
    const h=point(2*u-1+.001,v)[1];
    const steep=abs(h-y)/(.001*(abs(z)*.92+4));
    const peat=clamp(.31-1.2*steep+strata*.69+a*.5+grit*.73)*clamp((treeLine-y)/4);
    const bank=clamp((y+.12)*6+.2*grit);
    const wet=mix(bed,[.032,.026,.018],bank);
    const earth=mix([.059,.032,.019],moraine,clamp(.25+.42*strata+.45*grit));
    const mineral=mix(earth,stone,clamp(steep-.45+.4*grit));
    const dry=mix(mineral,moss,peat);
    const soil=palette.wetBand?
      mix(wet,dry,clamp((y-.032)/palette.wetBand+.19*b+.36*grit)):
      mix(wet,dry,clamp(1.52*y+.17*b+grit*.29));
    const line=snowLine+noise(x/19,z/23)*21+min(1.4,steep)*29-20+strata*7+a*5;
    const grade=abs(point(2*u-1,v+.00055)[1]-y)/(.00055*(37+160*v+746*v**1.7));
    const slip=clamp((Math.hypot(steep,grade)-.6)*.54);
    const snow=clamp((y-line+grit*11-strata*7)/6)*(1-slip*.95);
    return mix(soil.map(c=>c*texture),[.75,.82,.89].map(c=>c*(.96+.09*a)),snow);
  });
}
