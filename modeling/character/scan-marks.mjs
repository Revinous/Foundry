import {captureDigest} from "./scan.mjs";

// Directional contrast in the high-resolution source. A hair-scale
// dark streak is stronger support than broad shadows or a single spot.
// Report it as relative support only, never as a measured follicle.
export function markSupport(bgr,approved,width,height){
  if(![width,height].every(v=>Number.isInteger(v)&&v>=4&&v<=1024)||
    !(bgr instanceof Uint8Array)||bgr.length!==width*height*48||captureDigest(bgr)!==approved)
    throw Error("Invalid registered detail");
  const w=4*width,data=new Float32Array(w*height*4),output=new Float32Array(width*height);
  for(let k=0;k<data.length;k++)data[k]=.25*(bgr[3*k]+2*bgr[3*k+1]+bgr[3*k+2]);
  const axes=[[1,w],[w,1],[w+1,w-1],[w-1,w+1]];
  for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
    let best=0;
    for(let dy=0;dy<4;dy++)for(let dx=0;dx<4;dx++){
      const i=(y*4+dy)*w+4*x+dx;
      for(const [along,across] of axes){
        const flank=2*across;
        const light=Math.min(data[i-flank],data[i+flank]);
        if(light<=data[i]+best)continue;
        const dark=Math.max(data[i-along],data[i],data[i+along]);
        best=Math.max(best,light-dark);
      }
    }
    output[y*width+x]=best;
  }
  return output;
}
