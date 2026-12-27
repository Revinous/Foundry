import {captureDigest} from "./scan.mjs";

// Source is a registered 4096-square BGR triplet raster of monochrome
// heights. Keep one common origin and average before decimation.
export function captureRelief(bytes,expected,detail=1){
  if(!(bytes instanceof Uint8Array)||bytes.length!==4096*4096*3||captureDigest(bytes)!==expected||
     !Number.isFinite(detail)||detail<0||detail>3)throw Error("Invalid registered height field");
  const width=1024,raw=new Float32Array(width*width);
  for(let y=0;y<4096;y++)for(let x=0;x<4096;x++){
    raw[(y>>2)*width+(x>>2)]+=bytes[3*(y*4096+x)+1]/16;
  }
  // Keep the source's low frequency displacement. Accent fine changes
  // within the chart, avoiding a halo at large height discontinuities.
  const values=Array.from(raw,(h,i)=>{
    if(!(i%width)||i%width===width-1||i<width||i>=raw.length-width)return Math.round(h);
    const d=(raw[i-1]+raw[i+1]+raw[i-width]+raw[i+width])*.25;
    const delta=Math.abs(h-d)<16?(h-d)*(detail-1):0;
    return Math.round(Math.max(0,Math.min(255,h+delta)));
  });
  return {width,height:width,values};
}
