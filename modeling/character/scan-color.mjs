import {PNG} from "pngjs";
import {captureDigest} from "./scan.mjs";

// Bind a 4x linear-resolution source to the *same* registered color
// texture. Reject a different crop, flipped scan or unrelated subject.
// Keep one local fine-contrast observation per original texel. Bake RGB
// at 2x resolution to avoid expanding a full 4K chart into scene JSON.
export function recoverColor(material,baseDigest,bgr,sourceDigest){
  const original=Buffer.from(material.baseColorPng??[]);
  if(original.length<32||captureDigest(original)!==baseDigest||
     original.readUInt32BE(16)>1024||original.readUInt32BE(20)>1024||
     !(bgr instanceof Uint8Array)||captureDigest(bgr)!==sourceDigest)
    throw Error("Unbound color source");
  const {width,height,data}=PNG.sync.read(original);
  const size=width*height;
  if(bgr.length!==size*48)throw Error("Invalid source dimensions");
  const rgb=Buffer.alloc(size*12),support=new Float32Array(size);
  let error=0,signal=0,mean=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*width+x;
    let darkest=255,green=0;
    for(let c=0;c<3;c++){
      let total=0;
      for(let v=0;v<2;v++)for(let u=0;u<2;u++){
        const k=3*((y*4+v*2)*width*4+x*4+u*2)+2-c;
        const a=bgr[k],b=bgr[k+3],d=bgr[k+width*12],f=bgr[k+width*12+3];
        if(c===1)darkest=Math.min(darkest,a,b,d,f);
        const sample=(a+b+d+f)/4;
        total+=sample;
        rgb[3*((y*2+v)*width*2+x*2+u)+c]=Math.round(sample);
      }
      if(c===1)green=total/4;
      const value=data[i*4+c];
      mean+=value;
      signal+=value*value;
      error+=(value-total/4)**2;
    }
    support[i]=green-darkest;
  }
  // Require substantial matching detail, not merely similar average color.
  const variance=signal-mean*mean/(3*size);
  if(variance<=0||error>variance*.04)throw Error("Color source is not registered");
  return {support,width,height,relativeError:error/variance,
    baseColorPng:[...PNG.sync.write({width:width*2,height:height*2,data:rgb},
      {inputColorType:2,colorType:2,inputHasAlpha:false})]};
}
