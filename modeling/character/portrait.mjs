import {createHash} from "node:crypto";
import {buildCharacter,saveCharacter} from "./index.mjs";
import {skinRGB,relief} from "./bio.mjs";

// Coordinates in displayed pixels, left to right. These are ratios unless the
// caller has independently calibrated scale. Depth cannot be inferred here.
export function extractFront({width:w,height:h,rgba,points,source,scale}){
  const fail=()=>{throw Error("Unusable frontal portrait reference")};
  if(!["synthetic","licensed"].includes(source)||![w,h].every(n=>Number.isInteger(n)&&n>=128&&n<=8192)||
     !(rgba instanceof Uint8Array)||rgba.length!==4*w*h||!["assumed","measured"].includes(scale?.basis)||
     !Number.isFinite(scale.ipd)||scale.ipd<54||scale.ipd>74)fail();
  const swatches={},pairs={};
  for(const key of ["pupils","mouth","jaw","nose","cheeks"]){
    const pair=points?.[key];
    if(!Array.isArray(pair)||pair.length!==2)fail();
    for(const point of pair){
      if(!Array.isArray(point)||point.length!==2||!point.every(Number.isInteger))fail();
      const [x,y]=point;
      if(x<4||x>=w-4||y<4||y>=h-4)fail();
      const rgb=[0,0,0];
      for(let i=x-4;i<=x+4;i++)for(let j=y-4;j<=y+4;j++){
        const o=(j*w+i)*4;
        if(rgba[o+3]!==255)fail();
        for(let c=0;c<3;c++)rgb[c]+=rgba[o+c]/81;
      }
      (swatches[key]??=[]).push(rgb.map(Math.round));
    }
    const [[x,y],[u,v]]=pair;
    if(u-x<18||Math.abs(y-v)>.12*(u-x))fail();
    pairs[key]=[u-x,(v+y)/2,(x+u)/2];
  }
  const {pupils:P,nose:N,mouth:M,jaw:J}=pairs;
  if(P[0]<64||!(P[1]<N[1]&&N[1]<M[1]&&P[1]<J[1])||
     [N,M,J].some(a=>Math.abs(a[2]-P[2])>.14*P[0]))fail();
  const mm=scale.ipd/P[0];
  const ratios={eyeOffset:scale.ipd/2,noseWidth:N[0]*mm/33.4,mouthWidth:M[0]*mm,jawWidth:J[0]*mm/2};
  const sha=createHash("sha256").update(JSON.stringify([w,h,points,source,scale])).update(rgba).digest("hex");
  return {sha,source,scale:{...scale},points:structuredClone(points),swatches,ratios,depth:null};
}
export const portraitRanges={melanin:[.005,.15],blood:[.001,.15],oxygen:[.3,.95],age:[.3,1.9],smile:[-4,6],
  fullness:[.8,1.38],aperture:[.84,1.16],cant:[.41,2.62],chin:[-3,4],freckles:[0,1.5],browDepth:[3,6],
  strandCount:[12000,48000],keyLight:[1,4],reliefStrength:[0,1],noseWidth:[.79,1.26],jawWidth:[48,57],mouthWidth:[43,54],eyeOffset:[29,34]};
export const portraitOptions={skinRoughness:[.32,.88],lightX:[-1.5,1.5],lightY:[.1,1.6],
  irisRed:[.01,.35],irisGreen:[.01,.35],irisBlue:[.01,.35],softTissue:[0,1],facialPlanes:[0,1],
  flush:[0,1.5],fill:[.2,2],fitWeight:[0,1],pupil:[1.7,3.3]};
export function portraitRecipe(params,reference,style){
  const fields=Object.keys(params).length===Object.keys(portraitRanges).length?portraitRanges:{...portraitRanges,...portraitOptions};
  if(Object.keys(params).length!==Object.keys(fields).length||!Number.isInteger(params.strandCount))throw Error("Invalid portrait fields");
  for(const [k,[lo,hi]] of Object.entries(fields)){
    if(!Object.hasOwn(params,k)||!Number.isFinite(params[k])||params[k]<lo||params[k]>hi)throw Error("Invalid "+k);
  }
  const {melanin,blood,oxygen,strandCount,keyLight,reliefStrength,skinRoughness,lightX,lightY,irisRed,irisGreen,irisBlue,fill,fitWeight=.5,...shape}=params;
  const applied=[],unresolved=[];
  if(reference){
    if(!/^[a-f0-9]{64}$/.test(reference.sha))throw Error("Missing reference binding");
    for(const k of ["eyeOffset","mouthWidth","jawWidth","noseWidth"]){
      const n=reference.ratios[k],[lo,hi]=portraitRanges[k];
      if(!Number.isFinite(n)||n<lo||n>hi){unresolved.push(k);continue;}
      shape[k]+=fitWeight*(n-shape[k]);applied.push(k);
    }
  }
  const controls=JSON.parse(saveCharacter({version:2,portraitAnatomy:1,orbitalSkin:"continuous",
    facialPlanes:1,softTissue:1,facialDetail:1,lidContour:1,nasalForm:1,lipRoll:1,
    skinResponse:1,eyeResponse:1,ocularDetail:1,eyeClarity:.9,dermalDetail:1,knitDepth:.85,
    jawOpen:0,looseHair:.65,lockVariation:.7,browLift:.15,jewelry:false,...style,...shape,...(irisRed===undefined?{}:{iris:[irisRed,irisGreen,irisBlue]}),
    skin:skinRGB(melanin,blood,oxygen)}));
  return {version:1,controls,params:{...params},reference:reference?.sha??null,applied,unresolved};
}
export function openPortrait(record,reference,production=null){
  if(record.version!==1||(reference?.sha??null)!==record.reference)throw Error("Wrong portrait reference");
  const check=portraitRecipe(record.params,reference,record.controls);
  if(JSON.stringify(check)!==JSON.stringify(record))throw Error("Inconsistent portrait master");
  return buildCharacter(record.controls,production);
}

// Rasterize the actual rest surface into its frontal chart, highest z wins.
// Mip filtering integrates the relief when the footprint exceeds a texel.
export function bakeRelief(face,seed,width=1536){
  if(!Number.isInteger(width)||width<128||width>4096)throw Error("Invalid relief resolution");
  const h=Math.round(width*240/168),pixels=new Uint8Array(width*h).fill(128);
  const zbuf=new Float32Array(width*h).fill(-Infinity);
  const {positions:v,indices:t,uv}=face;
  for(let i=0;i<t.length;i+=3){
    const a=t[i],b=t[i+1],c=t[i+2];
    const ax=uv[2*a]*width,ay=uv[2*a+1]*h,bx=uv[2*b]*width,by=uv[2*b+1]*h,cx=uv[2*c]*width,cy=uv[2*c+1]*h;
    const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
    if(Math.abs(det)<1e-8)continue;
    const endX=Math.min(width,Math.ceil(Math.max(ax,bx,cx))),endY=Math.min(h,Math.ceil(Math.max(ay,by,cy)));
    for(let y=Math.max(0,Math.floor(Math.min(ay,by,cy)));y<endY;y++)
      for(let x=Math.max(0,Math.floor(Math.min(ax,bx,cx)));x<endX;x++){
        const u=((by-cy)*(x+.5-cx)+(cx-bx)*(y+.5-cy))/det;
        const l=((cy-ay)*(x+.5-cx)+(ax-cx)*(y+.5-cy))/det;
        if(u<0||l<0||u+l>1)continue;
        const o=y*width+x,z=1000*(u*v[3*a+2]+l*v[3*b+2]+(1-u-l)*v[3*c+2]);
        if(z<=zbuf[o])continue;
        zbuf[o]=z;
        pixels[o]=Math.min(255,Math.max(0,Math.round(128+2500*relief(((x+.5)/width-.5)*168,(.5-(y+.5)/h)*240,z,168/width,seed))));
      }
  }
  return {width,height:h,pixels};
}
