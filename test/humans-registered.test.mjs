import {test} from "node:test";
import assert from "node:assert/strict";
import {PNG} from "pngjs";
import {inspectTopology} from "../dist/geometry.js";
import {captureDigest,capturePortrait} from "../modeling/character/scan.mjs";
import {refineRegion,scanResidual} from "../modeling/character/scan-refine.mjs";
import {registeredGrowth} from "../modeling/character/scan-follicles.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";
import {createProduction,openProduction} from "../dist/index.js";

const positions=[0,.1,0,0,-.1,0,-.1,0,0,.1,0,0,0,0,.1,0,0,-.1,0,.1,0];
const mesh={id:"capture",positions,normals:positions.map(v=>10*v),
  indices:[0,2,4,6,4,3,0,3,5,0,5,2,1,4,2,1,3,4,1,5,3,1,2,5],
  uv:[.1,0,0,.9,.3,.2,.7,.2,.5,.4,.9,.2,.8,0]};

test("local refinement welds split seams, keeps anchors and closes every transition",()=>{
 for(let mask=1;mask<256;mask++){
  let i=0;
  const result=refineRegion(mesh,()=>Boolean(mask&(1<<i++)));
  const info=inspectTopology(result);
  assert.equal(info.boundaryEdges+info.inconsistentEdges+info.nonManifoldEdges+info.degenerateFaces,0);
  assert.deepEqual(result.positions.slice(0,positions.length),positions);
  assert.deepEqual(result.uv.slice(0,mesh.uv.length),mesh.uv);
  assert.ok(result.indices.length>mesh.indices.length);
  if(mask===1)assert.equal(result.indices.length/3,14);
 }
 assert.throws(()=>refineRegion(mesh,()=>false),/Empty/);
 assert.throws(()=>refineRegion(mesh,()=>NaN),/selection/);
});

test("native scan detail requires bound bytes and cannot bleed into a masked region",()=>{
 const bytes=Buffer.alloc(4096*4096*3,128);
 bytes[(2048+1638*4096)*3+1]=220;
 const digest=captureDigest(bytes);
 const options={rangeMm:1,mask:(x,y,z)=>z>50?1:0};
 const result=scanResidual(mesh,bytes,digest,options);
 assert.ok(result.positions[14]>positions[14]);
 assert.deepEqual(result.positions.slice(0,12),positions.slice(0,12));
 assert.throws(()=>scanResidual(mesh,bytes,digest,{...options,mask:()=>2}),/mask/);
 bytes[10]=0;
 assert.throws(()=>scanResidual(mesh,bytes,digest,options),/bound/);
});

function captured(x){
 const data=Buffer.alloc(64*64*3,160);
 if(x)data.fill(55,(64*22+x)*3,(64*22+x)*3+3);
 const png=PNG.sync.write({width:64,height:64,data},{colorType:2,inputColorType:2,inputHasAlpha:false});
 const map=Array(512**2).fill(128);
 const raw=Buffer.from(JSON.stringify({mesh,baseColorPng:[...png],spec:map,height:map}));
 return [capturePortrait(raw,captureDigest(raw)),captureDigest(png)];
}

test("roots follow observed contrast, repeat without jitter and persist on the actual film",async()=>{
 const run=x=>{
  const [a,key]=captured(x);
  const sites=registeredGrowth(a,key,()=>1);
  assert.deepEqual(sites.map(q=>q.pixel),[64*22+x]);
  validateWorld(a.scene,a.world);
  return {a,sites};
 };
 const {a,sites}=run(27);
 assert.deepEqual(run(27).sites,sites);
 assert.notDeepEqual(run(32).sites[0].pointMm,sites[0].pointMm);
 const prod=await createProduction(a.scene),file=prod.save(prod.start(null));
 const reopened=await openProduction(file);
 assert.equal(reopened.production.save(reopened.cut),file);
});
test("unbound, blank and excluded references cannot fall back to random hair",()=>{
 const [a,key]=captured(27);
 assert.throws(()=>registeredGrowth(a,"wrong",()=>1),/reference/);
 assert.throws(()=>registeredGrowth(a,key,()=>0),/eligible/);
 assert.throws(()=>registeredGrowth(a,key,()=>NaN),/region/);
 assert.throws(()=>registeredGrowth(...captured(),()=>1),/eligible/);
 assert.equal(a.scene.meshes.length,1);
 assert.equal(a.world.hair,undefined);
});

test("regional eligibility can recover weak evidence without inventing roots elsewhere",()=>{
 const data=Buffer.alloc(64*64*3,160);
 for(const [x,h] of [[27,154],[32,65]])data.fill(h,(22*64+x)*3,(22*64+x)*3+3);
 const png=PNG.sync.write({width:64,height:64,data},{colorType:2,inputColorType:2,inputHasAlpha:false});
 const map=Array(512**2).fill(128);
 const raw=Buffer.from(JSON.stringify({mesh,baseColorPng:[...png],spec:map,height:map}));
 const run=(contrast,mask)=>registeredGrowth(capturePortrait(raw,captureDigest(raw)),captureDigest(png),mask,{contrast});
 const right=run(8,()=>1),both=run(2,()=>1),strong=run(2,(x,y,z,score)=>score>8?1:0);
 assert.equal(right.length,1);
 assert.equal(both.length,2);
 assert.deepEqual(strong,right);
 assert.ok(both.some(p=>p.pixel===22*64+27));
});

test("minimum root separation is in physical distance even on a densely sampled chart",()=>{
 const [a]=captured(27);
 const img=PNG.sync.read(Buffer.from(a.scene.materials[0].baseColorPng));
 img.data.fill(60,(22*64+32)*4,(22*64+32)*4+3);
 const png=PNG.sync.write(img);
 a.scene.materials[0].baseColorPng=[...png];
 a.scene.meshes[0].positions=a.scene.meshes[0].positions.map(v=>v*.02);
 const copy=structuredClone(a);
 const sample=(cap,spacing)=>registeredGrowth(cap,captureDigest(png),()=>1,{spacing});
 assert.equal(sample(a,.15).length,2);
 assert.equal(sample(copy,3).length,1);
});

import {registeredNormals} from "../modeling/character/scan-normals.mjs";
test("registered normals respect top-origin sign and mirrored charts without changing geometry",()=>{
 const plane={positions:[0,0,0,1,0,0,0,1,0],indices:[0,1,2],normals:[0,0,1,0,0,1,0,0,1],uv:[0,0,1,0,0,1]};
 const bgr=Buffer.from([255,177,190,255,177,190,255,177,190,255,177,190]);
 const apply=uv=>registeredNormals({...plane,uv},bgr,captureDigest(bgr),{width:2,height:2,strength:()=>1});
 const normal=apply(plane.uv),mirror=apply([1,0,0,0,1,1]);
 assert.equal(normal.positions,plane.positions);
 assert.ok(normal.normals[0]>0&&normal.normals[1]<0&&normal.normals[2]>0);
 assert.equal(mirror.normals[0],-normal.normals[0]);
 assert.equal(mirror.normals[1],normal.normals[1]);
 assert.deepEqual(apply(plane.uv.map(()=>0)).normals,plane.normals);
 assert.throws(()=>registeredNormals(plane,bgr,"wrong",{width:2,height:2,strength:()=>1}),/reference/);
 assert.throws(()=>registeredNormals(plane,bgr,captureDigest(bgr),{width:2,height:2,strength:()=>-1}),/strength/);
});

import {recoverColor} from "../modeling/character/scan-color.mjs";
test("higher resolution color verifies registration, channel order and dark-mark support",()=>{
 const w=8,h=6,rgb=Buffer.alloc(w*h*3),bytes=Buffer.alloc(w*h*48);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<3;c++){
  const val=60+x*15+y*6+c*3;
  rgb[(y*w+x)*3+c]=val;
  for(let v=0;v<4;v++)for(let u=0;u<4;u++)
   bytes[((4*y+v)*4*w+x*4+u)*3+2-c]=val;
 }
 const png=PNG.sync.write({width:w,height:h,data:rgb},{inputColorType:2,colorType:2,inputHasAlpha:false});
 const material={baseColorPng:[...png]},key=captureDigest(png);
 bytes[1]-=24;
 const source=captureDigest(bytes),result=recoverColor(material,key,bytes,source);
 assert.ok(result.support[0]>20&&result.support[1]===0);
 const baked=PNG.sync.read(Buffer.from(result.baseColorPng));
 assert.equal(baked.width,2*w);
 assert.equal(baked.height,2*h);
 assert.deepEqual([...baked.data.slice(0,3)],[60,57,66]);
 assert.throws(()=>recoverColor(material,key,bytes,"wrong"),/Unbound/);
 assert.throws(()=>recoverColor(material,"wrong",bytes,source),/Unbound/);
 bytes.reverse();
 assert.throws(()=>recoverColor(material,key,bytes,captureDigest(bytes)),/registered/);
});

import {registerFringe} from "../modeling/character/scan-fringe.mjs";

test("lid density follows local contrast on the registered surface without moving endpoints",()=>{
  const plane={positions:[-1,1,0,-1,-1,0,1,-1,0,1,1,0],indices:[0,1,2,0,2,3],uv:[0,0,0,1,1,1,1,0]};
  const camera={width:128,height:128,center:[0,0,0],eye:[0,0,1],halfWidth:1};
  const data=Buffer.alloc(128*128*3,176);
  for(let x=36;x<60;x+=3)data[(64*128+x)*3+1]=44;
  const run=(guide,hash=captureDigest(data))=>registerFringe(plane,camera,guide,data,hash,{width:128,height:128});
  const line=[[16,64],[112,64]],a=run(line);
  assert.deepEqual(a,run(line));
  assert.deepEqual([a.points[0],a.points.at(-1)],line);
  assert.ok(a.points.filter(([x])=>x>=35&&x<=61).length>32);
  assert.ok(a.points.every(([x,y],i)=>y===64&&(!i||x>a.points[i-1][0])));
  assert.throws(()=>run(line,"bad"),/registration/);
  assert.throws(()=>run([[16,NaN],[112,64]]),/registration/);
  assert.throws(()=>registerFringe(plane,{...camera,halfWidth:3},line,data,captureDigest(data),{width:128,height:128}),/contact/);
});

import {captureGloss} from "../modeling/character/scan-gloss.mjs";

test("gloss retains contrast within a former texel and matches all pinned averages",()=>{
 const bgr=Buffer.alloc(1024*1024*3,96);
 bgr[1]=64;
 bgr[4]=128;
 const base=Array(512*512).fill(96),digest=captureDigest(bgr);
 const r=captureGloss(bgr,digest,base,1);
 assert.deepEqual(r.values.slice(0,3),[149,107,128]);
 assert.throws(()=>captureGloss(bgr,"wrong",base,1),/reference/);
 base[base.length-1]++;
 assert.throws(()=>captureGloss(bgr,digest,base,1),/registration/);
});

test("native lobe preserves alternating scan samples and the legacy chart size",
 {skip:!process.env.FOUNDRY_TRACE_PYTHON},async()=>{
 const {execFileSync}=await import("node:child_process");
 execFileSync(process.env.FOUNDRY_TRACE_PYTHON,["-I","-B","-c",`
import sys
sys.path.insert(0,"tools/offline")
import surfaces as s
out=[]
s.texture=lambda obj, name, data, *args:out.append(data)
for n in (1024,512,256):
    chart=dict(width=n,height=n,values=[64,192]*(n*n//2))
    spec=dict(response=chart,strength=0,seed=0,cycles=1)
    s.roughness(None,.5,dict(roughnessMap=spec),0)
    a=out[-1]
    assert a.shape==(max(512,n),)*2
    if n>=512:
        assert (a[:,::2]==.25).all() and (a[:,1::2]==.75).all()
`]);
});

import {shapeGrowth} from "../modeling/character/scan-shafts.mjs";
test("shaft detail preserves the registered base and rejects stale roots atomically",async()=>{
 const [a,key]=captured(27),sites=registeredGrowth(a,key,()=>1);
 const old=a.shortStrands[0];
 assert.throws(()=>shapeGrowth(a,[{pointMm:[0,0,0]}],()=>({length:1,width:1})),/Stale/);
 assert.throws(()=>shapeGrowth(a,sites,()=>({length:NaN,width:1})),/profile/);
 assert.equal(a.shortStrands[0],old);
 shapeGrowth(a,sites,()=>({length:1.6,width:1.25}));
 const now=a.shortStrands[0];
 const start=v=>v[0].slice(0,3),length=v=>Math.hypot(...start(v).map((x,k)=>v.at(-1)[k]-x));
 assert.ok(Math.abs(length(now)/length(old)-1.6)<1e-8);
 assert.ok(Math.abs(now[0][3]/old[0][3]-1.25)<1e-8);
 assert.ok(start(now).every((v,i)=>Math.abs(v-start(old)[i])<1e-10));
 const p=await createProduction(a.scene),file=p.save(p.start(null));
 const {production,cut}=await openProduction(file);
 assert.equal(production.save(cut),file);
});
