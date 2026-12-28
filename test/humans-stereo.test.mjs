import {test} from "node:test";
import assert from "node:assert/strict";
import {PNG} from "pngjs";
import {captureDigest} from "../modeling/character/scan.mjs";
import {solveViews} from "../modeling/character/scan-stereo.mjs";
import {reconstructPortrait} from "../modeling/character/scan-reconstruction.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";
import {createProduction,openProduction} from "../dist/index.js";

const positions=[0,.1,0,0,-.1,0,-.1,0,0,.1,0,0,0,0,.1,0,0,-.1,0,.1,0];
const mesh={id:"capture",positions,normals:positions.map(v=>10*v),
 indices:[0,2,4,6,4,3,0,3,5,0,5,2,1,4,2,1,3,4,1,5,3,1,2,5],
 uv:[.1,0,0,.9,.3,.2,.7,.2,.5,.4,.9,.2,.8,0]};
const map=Array(512**2).fill(128);
const png=PNG.sync.write({width:256,height:256,data:Buffer.alloc(256*256*3,140)},
 {colorType:2,inputColorType:2,inputHasAlpha:false});
const bytes=x=>Buffer.from(JSON.stringify(x));
const src=bytes({mesh,baseColorPng:[...png],spec:map,height:map}),master=captureDigest(src);
function sample(){
 const cameras=[-.09,.08,.018].map(x=>({eye:[x,0,.8],right:[1,0,0],down:[0,-1,0],forward:[0,0,-1],
   fx:1300,fy:1300,cx:400,cy:300,width:800,height:600,frame:captureDigest(bytes(x))}));
 const observations=cameras.map((c,view)=>({view,pixel:[400-1300*c.eye[0]/.6996,300],
   cross:[.3,.2,.15],parallel:[.71,.59,.55],root:true,width:.38}));
 return {kind:"fixture",source:master,units:"m",cameras,tracks:[{vertex:4,observations}]};
}
const solve=p=>solveViews(bytes(p),captureDigest(bytes(p)),master,mesh);
test("two independent rays solve depth, third validates geometry and separated light",()=>{
 const s=solve(sample()).samples[0];
 assert.ok(Math.abs(s.offsetMm-.4)<1e-7&&s.heldPx<1e-7);
 assert.deepEqual(s.diffuse,[.6,.4,.3]);
 assert.ok(Math.abs(s.specular[1]-.39)<1e-9&&s.root);
 const q=sample();q.tracks[0].observations[2].pixel[0]+=.5;
 const held=solve(q).samples[0];
 assert.deepEqual(held.point,s.point);assert.ok(Math.abs(held.heldPx-.5)<1e-6);
});
test("rebound, invalid, occluded or inconsistent observations fail closed",()=>{
 for(const change of [
  q=>q.source="0".repeat(64),q=>q.units="mm",q=>q.cameras[1].right[0]=-1,
  q=>q.cameras[2].frame=q.cameras[0].frame,q=>q.cameras[1].eye=q.cameras[0].eye,
  q=>q.tracks[0].observations.pop(),q=>q.tracks[0].observations[2].view=1,
  q=>q.tracks[0].observations[2].pixel[1]+=3,q=>q.tracks[0].observations[2].root=false,
  q=>q.tracks[0].observations[0].parallel=[.1,.2,.3],q=>q.tracks[0].observations[1].width=.79,
  q=>q.tracks.push(q.tracks[0]),q=>q.tracks[0].vertex=5
 ]){const q=sample();change(q);assert.throws(()=>solve(q),/Invalid stereo/)}
 const q=sample(),s=bytes(q);
 assert.throws(()=>solveViews(s,"wrong",master,mesh),/digest/);
 const occluder={...mesh,positions:[...positions,-.3,-.3,.2,.3,-.3,.2,0,.3,.2],indices:[...mesh.indices,7,8,9]};
 assert.throws(()=>solveViews(s,captureDigest(s),master,occluder),/occlusion/);
});
test("reconstruction changes geometry, local albedo, width and reflection and attaches the observed root after reopen",async()=>{
 const q=sample(),s=bytes(q),pin=captureDigest(s);
 assert.throws(()=>reconstructPortrait(src,master,s,pin),/independent/);
 const {scene,world,rootPositionsMm}=reconstructPortrait(src,master,s,pin,{radiusMm:6,fixture:true});
 assert.equal(rootPositionsMm.length,1);assert.ok(Math.abs(rootPositionsMm[0][2]-100.4)<1e-7);
 assert.ok(world.skinOptics.skin.reflection.values.some(v=>v>80));
 assert.ok(world.roughnessMap.skin.response.values.some(v=>v<104));
 assert.ok(PNG.sync.read(Buffer.from(scene.materials[0].baseColorPng)).data.some((v,i)=>i%4===0&&v>160));
 assert.equal(scene.meshes[0].positions[2],0);
 validateWorld(scene,world);
 const p=await createProduction(scene),film=p.save(p.start(null,1));
 const {production,cut}=await openProduction(film);
 assert.deepEqual(JSON.parse(production.save(cut)).scene,JSON.parse(film).scene);
 const w=JSON.parse(JSON.stringify(world));validateWorld(JSON.parse(film).scene,w);
 w.skinOptics.skin.reflection.values[0]=256;assert.throws(()=>validateWorld(scene,w),/reflection/);
 assert.equal(captureDigest(src),master);
});
test("synthetic camera projections can check registration but never furnish skin observations",()=>{
 const q=sample();q.kind="projected";const s=bytes(q);
 assert.equal(solve(q).samples[0].root,undefined);
 assert.throws(()=>reconstructPortrait(src,master,s,captureDigest(s)),/independent/);
});

import {markSupport} from "../modeling/character/scan-marks.mjs";
test("sample the bound image pixels, ignore inline claims, reject stale images and undecided root masks",()=>{
 const q=sample(),rasters=new Map();q.kind="capture";
 const build=()=>{
   const b=bytes(q);
   return reconstructPortrait(src,master,b,captureDigest(b),{rasters,radiusMm:6});
 };
 for(const o of q.tracks[0].observations){
   const c=q.cameras[o.view];
   const bytes=Buffer.alloc(c.width*c.height*16);
   const base=16*(Math.floor(o.pixel[1])*c.width+Math.floor(o.pixel[0]));
   [...o.cross,...o.parallel,o.width,1].forEach((v,i)=>bytes.writeUInt16LE(Math.round(v*65535),base+2*i));
   c.frame=captureDigest(bytes);rasters.set(c.frame,bytes);
   o.root=false;o.parallel=null;
 }
 const r=build();assert.equal(r.rootPositionsMm.length,1);assert.ok(r.evidence.samples[0].surfaceHeldPx<1e-7);
 assert.ok(Math.abs(r.evidence.samples[0].diffuse[0]-.6)<.0001);
 const c=q.cameras[1],im=rasters.get(c.frame);
 im[0]=1;
 assert.throws(build,/frame binding/);
 const [x,y]=q.tracks[0].observations[1].pixel;
 im.writeUInt16LE(2000,16*(Math.floor(y)*c.width+Math.floor(x))+14);
 c.frame=captureDigest(im);rasters.set(c.frame,im);
 assert.throws(build,/root mask/);
 rasters.clear();assert.throws(build,/frame binding/);
});
test("a dark streak has stronger follicle support than isolated pigment",()=>{
 const a=Buffer.alloc(16*16*3,162);
 const dot=x=>a.fill(64,(16*6+x)*3,(16*6+x+1)*3);
 const score=()=>markSupport(a,captureDigest(a),4,4)[5];
 dot(6);assert.equal(score(),0);
 dot(5);dot(7);assert.equal(score(),98);
 assert.throws(()=>markSupport(a,"wrong",4,4),/detail/);
});

import {reconstructPairs} from "../modeling/character/polarized.mjs";
function rigTrial(){
 const files=new Map(),approved=new Map(),q=sample(),subject=captureDigest(bytes("rig subject"));
 Object.assign(q,{format:"foundry-polarized/1",kind:"fixture",subject,space:"linear-rectified",holdout:2});
 q.cameras.forEach((cam,i)=>{
   delete cam.frame;
   const id="lens-"+i,width=80,height=60;
   Object.assign(cam,{id,width,height,fx:130,fy:130,cx:40,cy:30});
   const o=q.tracks[0].observations[i];
   o.pixel=o.pixel.map(v=>v/10);
   o.cross=[0,0,0];o.width=.98; // Decoys must not influence measured pixels.
   for(const [role,code] of [["cross",6100],["parallel",9100],["lobe",24576]]){
     const sensor=role!=="lobe",channels=sensor?3:1;
     const data=Buffer.alloc(width*height*channels*2);
     for(let j=0;j<data.length;j+=2)data.writeUInt16LE(code+i,j);
     const b=PNG.sync.write({width,height,data},{colorType:sensor?2:0,inputColorType:sensor?2:0,
       inputHasAlpha:false,bitDepth:16});
     const image=captureDigest(b);
     files.set(image,b);
     approved.set(image,{source:master,camera:id,kind:"fixture",role,origin:image,subject});
     cam[role]=sensor?{image,black:[100,100,100],white:[20100,20100,20100]}:image;
   }
 });
 const build=(fixture=true)=>reconstructPairs(src,bytes(q),{files,approved,pin:captureDigest(bytes(q)),master,subject,fixture});
 return {build,q,files,approved};
}
test("16 bit calibrated captures recover known relief, diffuse, polarized residual and width",()=>{
 const {build}=rigTrial(),r=build(),s=r.evidence.samples[0];
 assert.equal(r.evidence.kind,"fixture");
 assert.ok(Math.abs(s.offsetMm-.4)<.0001 && s.surfaceHeldPx<.001);
 assert.ok(Math.abs(s.diffuse[0]-.60005)<.0001 && Math.abs(s.specular[0]-.15)<.0001);
 assert.ok(Math.abs(s.width-.375)<.0001);
 assert.equal(r.evidence.registration.roots,"unmeasured");
 assert.notDeepEqual(r.scene.materials[0].baseColorPng,[...png]);
 assert.ok(r.world.skinOptics.skin.reflection.values.some(v=>v<65));
 assert.ok(r.world.skinOptics.skin.reflection.values.some(v=>v===70));
 validateWorld(r.scene,r.world);
});
test("raw capture rejects stale files, subject mixing, clipped samples, missing width and false production claims",()=>{
 for(const change of [
   ({files})=>{files.values().next().value[1]^=1},
   ({approved})=>{approved.values().next().value.subject=master},
   ({q})=>{q.cameras[1].cross.white[0]=6000},
   ({q})=>{delete q.cameras[2].lobe},
   ({q})=>{q.tracks[0].observations.pop()},
   ({q})=>{q.cameras[1].parallel=q.cameras[0].parallel},
   ({q})=>{q.cameras[2].parallel.white=[11000,11000,11000]}
 ]){
   const r=rigTrial();change(r);assert.throws(()=>r.build(),/Capture|stereo/);
 }
 assert.throws(()=>rigTrial().build(false),/definition/);
});

import {registeredPairs} from "../modeling/character/polarized.mjs";
import {bindPairedSkin} from "../viewer/paired-skin.mjs";
import * as THREE from "three";
test("paired response stays on the registered rig after reopening and refuses a foreign rig",()=>{
 const {files,approved,q}=rigTrial();
 const source=bytes({head:{scene:{meshes:[mesh]}}});
 q.source=captureDigest(source);
 for(const item of approved.values())item.source=q.source;
 const build=()=>registeredPairs(source,bytes(q),{files,approved,subject:q.subject,fixture:true,
   master:q.source,pin:captureDigest(bytes(q))});
 const {receipt,output}=build(),head=JSON.parse(output).head;
 assert.equal(receipt.output,captureDigest(output));
 assert.deepEqual(mesh,head.scene.meshes[0]);
 const g=new THREE.BufferGeometry();
 g.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
 bindPairedSkin(THREE,g,head.pairedSkin);
 assert.equal(g.attributes.pairedColor.getW(4),1);
 assert.equal(g.attributes.pairedColor.getW(3),0);
 assert.ok(Math.abs(g.attributes.pairedResponse.getW(4)-.375)<.0001);
 g.setIndex(mesh.indices);
 bindPairedSkin(THREE,g,head.pairedSkin);
 assert.ok(g.attributes.pairedColor.getW(4)>0 && g.attributes.pairedColor.getW(4)<.1);
 assert.equal(g.attributes.pairedColor.getW(3),0);
 assert.ok(Math.abs(g.attributes.pairedResponse.getW(4)/g.attributes.pairedColor.getW(4)-.375)<.0001);
 assert.throws(()=>bindPairedSkin(THREE,g,[...head.pairedSkin,...head.pairedSkin]),/sample/);
 approved.values().next().value.source=master;
 assert.throws(build,/unapproved/);
});
