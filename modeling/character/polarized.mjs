import {solveViews,projectReference} from "./scan-stereo.mjs";
import {PNG} from "pngjs";
import {captureDigest as hash} from "./scan.mjs";
import {reconstructPortrait} from "./scan-reconstruction.mjs";

function requireValue(ok, why) {
  if (!ok) throw Error("Capture: " + why);
}

// Input is linear sensor data after demosaicing and geometric rectification.
// A single frame of ordinary RGB cannot be converted into a polarized pair.
function preparePairs(source, manifest, {pin, master, subject, files, approved, fixture=false}) {
  requireValue(manifest instanceof Uint8Array && manifest.length<=32*1024**2 &&
    hash(manifest)===pin && hash(source)===master,"registration binding");
  const data=JSON.parse(new TextDecoder().decode(manifest));
  const {cameras, tracks, holdout}=data;
  const kind=fixture?"fixture":"independent";
  requireValue(data.format==="foundry-polarized/1" && data.kind===kind &&
    data.subject===subject && /^[a-f0-9]{64}$/.test(subject) && data.source===master &&
    data.units==="m" && data.space==="linear-rectified" && Array.isArray(cameras) &&
    cameras.length>=3 && cameras.length<=64 && Number.isInteger(holdout) && cameras[holdout] &&
    Array.isArray(tracks) && tracks.length && tracks.length<=50000,"capture definition");
  const rasters=new Map(), sensorImages=new Set(), origins=new Set();
  let pixels=0;
  const rig=cameras.map(({id,cross,parallel,lobe,roots,...camera})=>{
    const {width:w,height:h}=camera;
    requireValue(typeof id==="string" && id.length && Number.isSafeInteger(w) && Number.isSafeInteger(h) &&
      w>1 && h>1 && w<=8192 && h<=8192 && (pixels+=w*h)<=32*1024**2,"dimensions");
    function decode(key,role,color) {
      const b=files.get(key), a=approved.get(key);
      requireValue(Buffer.isBuffer(b) && b.length>=33 && b.length<=128*1024**2 && hash(b)===key &&
        a?.kind===kind && a.subject===subject && a.camera===id && a.role===role &&
        a.source===master && /^[a-f0-9]{64}$/.test(a.origin) && !origins.has(a.origin),"unapproved "+role);
      origins.add(a.origin);
      requireValue(b.readUInt32BE(16)===w && b.readUInt32BE(20)===h &&
        b[24]===16 && b[25]===(color?2:0),"expected registered 16-bit PNG "+role);
      const image=PNG.sync.read(b,{skipRescale:true,checkCRC:true});
      requireValue(!image.gamma && image.data instanceof Uint16Array,"linear samples required");
      if(color){
        const digest=hash(Buffer.from(image.data.buffer,image.data.byteOffset,image.data.byteLength));
        requireValue(!sensorImages.has(digest),"duplicate exposure");
        sensorImages.add(digest);
      }
      return image.data;
    }
    const packed=Buffer.alloc(w*h*16);
    for(const [j,frame] of [cross,parallel].entries()){
      const {black,white}=frame,role=j?"parallel":"cross";
      requireValue([black,white].every(v=>Array.isArray(v)&&v.length===3&&
        v.every(k=>Number.isInteger(k)&&k>=0&&k<=65535))&&white.every((v,k)=>v>black[k]),"exposure reference");
      const raw=decode(frame.image,role,true);
      for(let i=0;i<w*h;i++) for(let k=0;k<3;k++){
        const code=raw[i*4+k];
        // Preserve invalidity in the lobe-width channel. Never clip a bad
        // measurement into something a selected landmark can accept.
        if(code<=black[k]||code>=white[k]) packed[i*16+12]=1;
        else packed.writeUInt16LE(Math.round(65535*(code-black[k])/(white[k]-black[k])),i*16+6*j+k*2);
      }
    }
    const widths=decode(lobe,"lobe",false),mask=roots?decode(roots,"roots",false):null;
    for(let i=0;i<w*h;i++){
      packed.writeUInt16LE(packed[i*16+12]?0:widths[4*i],i*16+12);
      packed.writeUInt16LE(mask?mask[4*i]:0,i*16+14);
    }
    const frame=hash(packed);
    rasters.set(frame,packed);
    return {...camera,frame};
  });
  const ordered=tracks.map(({vertex,observations})=>{
    requireValue(Array.isArray(observations)&&observations.filter(o=>o.view===holdout).length===1,"holdout");
    return {vertex,observations:observations.map(({view,pixel})=>({view,pixel})).sort((a,b)=>
      Number(a.view===holdout)-Number(b.view===holdout))};
  });
  const bytes=Buffer.from(JSON.stringify({kind:"capture",source:master,units:"m",cameras:rig,tracks:ordered}));
  return {bytes,rasters,registration:{pin,subject,holdout,roots:cameras.every(c=>c.roots)?"provided":"unmeasured",
    response:"normalized linear paired polarization and independent lobe width"}};
}

export function reconstructPairs(source,manifest,options){
  const {master,fixture=false}=options;
  const {bytes,rasters,registration}=preparePairs(source,manifest,options);
  const result=reconstructPortrait(source,master,bytes,hash(bytes),{rasters});
  result.evidence.kind=fixture?"fixture":"capture";

  result.evidence.registration=registration;
  return result;
}



// The Studio master already has a rig and a different UV projection from
// a scanned head. Bind measured response by original vertex, never by color.
export function registeredPairs(source,manifest,options){
  const {master,fixture=false}=options;
  const {bytes,rasters,registration}=preparePairs(source,manifest,options);
  const data=JSON.parse(new TextDecoder().decode(source));
  const face=data.head.scene.meshes[0];
  if(data.head.pairedSkin)throw Error("Apply to the original master");
  const {samples}=solveViews(bytes,hash(bytes),master,face,rasters);
  const {tracks,cameras}=JSON.parse(bytes);
  // This route only adds a material. Verify the existing rig itself, not just
  // the intersection of the calibration rays, against every observation.
  for(const [i,s] of samples.entries()){
    for(const o of tracks[i].observations){
      const p=projectReference(cameras[o.view],s.anchor);
      requireValue(Math.hypot(p[0]-o.pixel[0],p[1]-o.pixel[1])<=.75,"fit geometry before shading");
    }
  }
  data.head.pairedSkin=samples.map(({vertex,diffuse,specular,width})=>[vertex,...diffuse,...specular,width]);
  const output=Buffer.from(JSON.stringify(data));
  return {output,receipt:{...registration,kind:fixture?"fixture":"independent",master,
    output:hash(output),samples:samples.length,geometry:"unchanged"}};
}
