import {test} from "node:test";
import assert from "node:assert/strict";
import {Surface} from "../modeling/character/surface.mjs";
import {reconstructEyes} from "../modeling/character/scan-eyes.mjs";
import {reconstructHair} from "../modeling/character/scan-groom.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";
import {createProduction,openProduction} from "../dist/index.js";
import {transform} from "../modeling/character/performance.mjs";

const sheet=new Surface();
sheet.patch(112,60,(x,y)=>[112*x-56,y*60-16,100]);
const mesh=sheet.mesh("head");
const anchors=[-1,1].map(s=>({apex:[s*30,6,101],innerX:17*s,outerX:43*s,innerY:4,outerY:3,upper:6,lower:3}));
const weight=mesh.positions.filter((_,i)=>i%3===1).map(y=>y>.029?1:0);
const mask={weight,lightness:weight.map(()=>.5)};
const original=structuredClone(mesh);
test("lid contact is independent of the first vertex of crossing faces",async()=>{
  const {traceLids}=await import("../modeling/character/scan-tear.mjs");
  const plane={positions:[-.09,-.08,.1,.09,-.08,.1,0,.08,.1],indices:[0,1,2]};
  const eye={...anchors[0],innerX:-27,outerX:-33,innerY:6,outerY:6,lower:6};
  const a=traceLids(plane,eye);
  assert.equal(a.rows.length,81);
  assert.deepEqual(traceLids({...plane,indices:[1,2,0]},eye),a);
  assert.throws(()=>traceLids({...plane,indices:[]},eye),/Missing registered lid/);
});

test("registered eyes seat behind original lid, preserve skin topology and keep optical roles separate",()=>{
  const a=reconstructEyes(mesh,anchors),b=reconstructEyes(mesh,anchors,{pupil:3});
  assert.deepEqual(mesh,original);
  assert.deepEqual(a.head.indices,mesh.indices);
  assert.deepEqual(a.head.uv,mesh.uv);
  assert.deepEqual(a.world.thinOptics,["leftCornea","rightCornea"]);
  assert.equal(a.world.innerOptics.length,4);
  assert.ok(a.edits.every(x=>x>30));
  for(const [i,m] of a.meshes.entries()){
    if(m.id.endsWith("Pupil"))assert.notDeepEqual(b.meshes[i].positions,m.positions);
    else assert.deepEqual(b.meshes[i],m);
  }
  for(const s of [-1,1]){
    const point=(x,y)=>a.head.positions[((y+16)*113+x+56)*3+2];
    assert.ok(point(30*s,6)<.098);
    assert.equal(point(30*s,24),original.positions[((24+16)*113+30*s+56)*3+2]);
  }
});
test("unregistered, overlapping or unsupported orbital fits fail before changes",()=>{
  assert.throws(()=>reconstructEyes(mesh,anchors,{white:NaN}));
  assert.throws(()=>reconstructEyes(mesh,anchors.map(e=>({...e,apex:[e.apex[0],6,130]}))),/Insufficient/);
  assert.throws(()=>reconstructEyes(mesh,anchors.map(e=>({...e,upper:1}))),/outside/);
  assert.throws(()=>reconstructEyes(mesh,anchors.map(e=>({...e,apex:[0,6,101],outerX:Math.sign(e.outerX)*13,innerX:-Math.sign(e.outerX)*13}))),/Overlapping/);
  assert.deepEqual(mesh,original);
});
test("registered scalp yields repeatable tapered shafts and leaves unmasked skin intact",()=>{
  const a=reconstructHair(mesh,mask),b=reconstructHair(mesh,mask,{shaftMm:24});
  assert.deepEqual(a,reconstructHair(mesh,mask));
  assert.deepEqual(mesh,original);
  assert.deepEqual(a.head,b.head);
  assert.ok(a.shafts>a.units&&a.units>0);
  for(let i=0;i<weight.length;i++)if(!weight[i])assert.equal(a.head.positions[i*3+2],mesh.positions[i*3+2]);
  for(const id of a.world.hair){
    const s=a.world.curves[id][0],t=b.world.curves[id][0];
    assert.deepEqual(s[0],t[0]);
    assert.notDeepEqual(s.at(-1),t.at(-1));
    assert.ok(s[0][3]>s.at(-1)[3]);
  }
  assert.throws(()=>reconstructHair(mesh,{...mask,weight:[1]}),/Invalid/);
  assert.throws(()=>reconstructHair(mesh,{...mask,weight:weight.map(()=>0)}),/No registered/);
});
test("edited head and component identities reopen with bound optical and curve sidecars",async()=>{
  const a=reconstructEyes(mesh,anchors),b=reconstructHair(a.head,mask);
  const scene={version:1,units:"m",up:"Y",clips:[],meshes:[b.head,...a.meshes,...b.meshes],
    materials:[{id:"skin",baseColor:[.6,.4,.35],roughness:.55,metallic:0},...a.materials,...b.materials],
    nodes:[{id:"head",meshId:"head",materialId:"skin",parentId:null,transform:transform()},...a.nodes,...b.nodes]};
  const world={...a.world,...b.world};
  validateWorld(scene,world);
  const p=await createProduction(scene),saved=p.save(p.start(null,12));
  const {production,cut}=await openProduction(saved);
  const next=JSON.parse(production.save(cut)).scene;
  assert.deepEqual(next,JSON.parse(saved).scene);
  validateWorld(next,JSON.parse(JSON.stringify(world)));
});

import {fairBoundary} from "../modeling/character/scan-boundary.mjs";
test("a confidence mask confines fringe repair and welded texture seams survive",()=>{
  const m=structuredClone(mesh);
  const i=52*113+44;
  m.positions[i*3+2]+=.003;
  const j=m.positions.length/3;
  for(const k of ["positions","normals"])m[k].push(...m[k].slice(3*i,3*i+3));
  m.uv.push(.2,.9);
  m.indices[m.indices.indexOf(i)]=j;
  const mask=[...weight,1];
  const a=fairBoundary(m,mask,{limitMm:1.5,passes:8});
  assert.equal(a.positions[3*i+2],a.positions[3*j+2]);
  assert.ok(a.positions[3*i+2]<m.positions[3*i+2]);
  assert.ok(a.positions[3*i+2]>=m.positions[3*i+2]-.001501);
  assert.equal(a.positions[2],m.positions[2]);
  assert.deepEqual(a.uv,m.uv);
  assert.throws(()=>fairBoundary(m,weight),/Invalid/);
  assert.throws(()=>fairBoundary(m,mask,{passes:Infinity}),/Invalid/);
});


import {lidContact,refineOrbits} from "../modeling/character/scan-orbit.mjs";
import {inspectTopology} from "../dist/geometry.js";
test("adaptive orbital split stays conformal and local while increasing aperture resolution",()=>{
  const detailed=refineOrbits(mesh,anchors);
  const a=inspectTopology(mesh),b=inspectTopology(detailed);
  assert.equal(b.boundaryEdges,a.boundaryEdges);
  assert.equal(b.nonManifoldEdges+b.degenerateFaces+b.inconsistentEdges,0);
  assert.deepEqual(detailed.positions.slice(0,mesh.positions.length),mesh.positions);
  assert.deepEqual(detailed.uv.slice(0,mesh.uv.length),mesh.uv);
  const first=reconstructEyes(mesh,anchors).edits;
  assert.ok(reconstructEyes(detailed,anchors).edits.every((n,i)=>n>first[i]*10));
  assert.throws(()=>refineOrbits(mesh,anchors,3));
  const lid=lidContact(anchors);
  assert.equal(lid.meshes.length,4);
  assert.deepEqual(lid.meshes.filter(m=>m.id.endsWith("Lashes")),lidContact(anchors,{wetMm:.22}).meshes.filter(m=>m.id.endsWith("Lashes")));
  assert.throws(()=>lidContact(anchors,{wetMm:-1}));
});

import {PNG} from "pngjs";
import {captureDigest} from "../modeling/character/scan.mjs";
import {reconstructAnatomy} from "../modeling/character/scan-anatomy.mjs";
test("assemble one or both layers only on the approved original scan",async()=>{
  const shape=new Surface();
  shape.oval([0,6,63],[80,55,40],192,104);
  const head=shape.mesh("registered");
  const lightness=head.positions.filter((_,i)=>i%3===1).map(y=>y>.052?.6:0);
  const scalp={weight:lightness,lightness};
  const data=Buffer.from(JSON.stringify({mesh:head,baseColorPng:[...PNG.sync.write({width:2,height:2,
    data:Buffer.alloc(12,142)},{inputColorType:2,colorType:2,inputHasAlpha:false})],
    spec:Array(512**2).fill(60),height:Array(512**2).fill(128)}));
  const digest=captureDigest(data);
  const regions=[{center:[0,61,63],radii:[12,9,13]}];
  const observations=[];
  for(let i=0;i<head.positions.length;i+=3){
    const p=head.positions.slice(i,i+3).map(x=>x*1000);
    if(p[1]<55)continue;
    const n=head.normals.slice(i,i+3);
    observations.push([...p.map((x,j)=>x+.24*n[j]),...n]);
  }
  const register=(samples,capture=digest)=>{
    const bytes=Buffer.from(JSON.stringify({version:1,capture,samples}));
    return {bytes,digest:captureDigest(bytes),regions};
  };
  const fit=(surface,extra={})=>reconstructAnatomy(data,digest,{digest,surface},
    {surface:{radiusMm:4,limitMm:.45,minSupport:.5,...extra}});
  const ref=register(observations);
  const accepted=fit(ref);
  assert.ok(accepted.regional.accepted,JSON.stringify(accepted.regional));
  assert.equal(accepted.topology.boundaryEdges,0);
  const rebuilt=accepted.scene.meshes[0];
  assert.ok(rebuilt.indices.length>head.indices.length);
  assert.deepEqual(rebuilt.uv.slice(0,head.uv.length),head.uv);
  for(let i=0;i<head.positions.length;i+=3){
    if(head.positions[i+1]<.05)assert.deepEqual(rebuilt.positions.slice(i,i+3),head.positions.slice(i,i+3));
  }
  assert.throws(()=>fit({...ref,digest:"f".repeat(64)}),/Unbound/);
  assert.throws(()=>fit(register(observations,"f".repeat(64))),/Wrong registered/);
  assert.throws(()=>fit({...ref,regions:[...regions,...regions]}),/Overlapping/);
  assert.throws(()=>fit(ref,{radiusMm:Number.MIN_VALUE}),/spatial grid/);
  const bad=observations.map((s,i)=>s.map((x,k)=>(i%4===3&&k<3)?x-s[k+3]*.9:x));
  for(const samples of [[],observations.map(s=>s.map((x,j)=>j<3?x:-x)),bad]){
    const rollback=fit(register(samples));
    if(samples===bad)assert.ok(rollback.regional.evidence[0].afterMm>rollback.regional.evidence[0].beforeMm);
    assert.equal(rollback.regional.accepted,false);
    assert.deepEqual(rollback.scene.meshes[0].positions,head.positions);
    assert.deepEqual(rollback.scene.meshes[0].indices,head.indices);
  }
  assert.equal(captureDigest(data),digest);
  const build=r=>reconstructAnatomy(data,digest,{digest,...r});
  assert.throws(()=>build({eyes:anchors,digest:"0".repeat(64)}),/registered/);
  assert.throws(()=>build({}),/No registered/);
  const ocular=build({eyes:anchors}),hair=build({scalp}),both=build({eyes:anchors,scalp});
  assert.equal(ocular.world.hair,undefined);
  assert.equal(hair.world.thinOptics,undefined);
  assert.deepEqual(both.world.curves,hair.world.curves);
  assert.deepEqual(ocular.world.innerOptics,both.world.innerOptics);
  for(const c of [ocular,hair,both])validateWorld(c.scene,c.world);
  const clear=reconstructAnatomy(data,digest,{digest,eyes:anchors,scalp:{...scalp,coverage:lightness}},
    {skin:{skinTransport:.6},eyes:{refract:true},stroma:true,
      vault:{center:[0,6,63],radii:[80,54,40],limitMm:2},scalp:{albedo:[.32,.18,.12],size:64}});
  const {world:w,scene:s}=clear;
  validateWorld(s,w);
  assert.equal(w.thinOptics,undefined);
  const contact={tearFilm:.013};
  assert.throws(()=>reconstructAnatomy(data,digest,{digest,eyes:anchors},{contact}),/refracting/);
  const liquid=reconstructAnatomy(data,digest,{digest,eyes:anchors},{eyes:{refract:true},contact});
  assert.ok(liquid.junctions.every(j=>j.samples===162&&j.maxErrorMm<=.03));
  assert.deepEqual(liquid.world.thinOptics,["leftMeniscus","rightMeniscus"]);
  validateWorld(liquid.scene,liquid.world);
  for(const bad of [{leftAqueous:.015},{leftCornea:0},{rightCornea:NaN},{leftCornea:.08},{}])
    assert.throws(()=>validateWorld(liquid.scene,{...liquid.world,cornealFilm:bad}),/corneal/);
  const prod=await createProduction(liquid.scene);
  const {prepare}=await import("../tools/offline/film-plan.mjs");
  const liquidFilm=prod.save(prod.start(null,12));
  const liquidCopy=await openProduction(liquidFilm);
  const parts=JSON.parse(liquidCopy.production.save(liquidCopy.cut)).scene.meshes;
  for(const side of ["left","right"]){
    const id=side+"WetMargin";
    assert.ok(parts.some(m=>m.id===id));
    assert.deepEqual(parts.find(m=>m.id===id),liquid.scene.meshes.find(m=>m.id===id));
  }
  const {plan}=await prepare(liquidFilm,liquid.world,
    {width:160,height:90,start:0,count:1,steps:1});
  const mapped=plan.parts.filter(p=>p.maps?.cornealFilm!==undefined);
  assert.equal(mapped.length,2);
  assert.ok(mapped.every(p=>p.role==="cornea"&&p.maps.cornealFilm===contact.tearFilm));
  const chart=Object.values(w.skinOptics)[0].scalp;
  assert.ok(chart.values.includes(153)&&chart.values.includes(0));
  assert.deepEqual(w.cornea,["leftCornea","rightCornea"]);
  assert.deepEqual(w.aqueous,["leftAqueous","rightAqueous"]);
  for(const side of ["left","right"]){
    const apex=id=>Math.max(...s.meshes.find(m=>m.id===side+id).positions.filter((_,i)=>i%3===2));
    assert.ok(Math.abs(apex("Cornea")-apex("Aqueous")-.00055)<1e-7);
    assert.ok(apex("Pupil")<apex("Aqueous"));
  }
  assert.throws(()=>validateWorld(s,{...w,aqueous:[]}),/paired/);
  const sample=chart.values.pop();
  assert.throws(()=>validateWorld(s,w),/scalp/);
  chart.values.push(sample);
  const fresh=await createProduction(s),raw=fresh.save(fresh.start(null,12));
  const reopened=await openProduction(raw);
  validateWorld(JSON.parse(reopened.production.save(reopened.cut)).scene,JSON.parse(JSON.stringify(w)));
  const p=await createProduction(both.scene),saved=p.save(p.start(null,12));
  const {production,cut}=await openProduction(saved);
  validateWorld(JSON.parse(production.save(cut)).scene,both.world);
  assert.equal(captureDigest(data),digest);
});

import {fitRegisteredScalp} from "../modeling/character/scan-fit.mjs";
test("a registered ridge retries from the original within authority and abstains on inadequate evidence",()=>{
  const head={positions:[.014,0,0,0,.01,0,-.02,0,0],normals:[1,0,0,0,1,0,-1,0,0]};
  const original=structuredClone(head);
  const options={center:[0,0,0],radii:[10,10,10],limitMm:1,maxMm:5,toleranceMm:.5};
  const result=fitRegisteredScalp(head,[1,1,0],options);
  assert.deepEqual(result.attempts.map(r=>r.above),[1,0]);
  assert.deepEqual(result.head.positions,[.01,0,0,0,.01,0,-.02,0,0]);
  assert.equal(fitRegisteredScalp(result.head,[1,1,0],options).attempts.length,1);
  assert.throws(()=>fitRegisteredScalp(head,[.25,.5,0],options),/fully registered/);
  assert.throws(()=>fitRegisteredScalp(head,[1,1,0],{...options,maxMm:3}),e=>
    e.attempts.length===2&&e.attempts[1].above===1);
  assert.deepEqual(head,original);
});

import {chartContinuity} from "../modeling/character/scan-continuity.mjs";
test("a texture split is measured at the same physical points without painting over the scan",()=>{
  const surface={positions:[0,0,0,.002,0,0,0,.002,0,0,0,0,.002,0,0,0,-.002,0],
    indices:[0,1,2,4,3,5],uv:[.25,.25,.25,.75,0,0,.75,.25,.75,.75,1,1]};
  const regions=[{center:[1,0,0],radii:[2,2,2]},{center:[10,0,0],radii:[1,1,1]}];
  const material={baseColorPng:[...PNG.sync.write({width:2,height:2,
    data:Buffer.from([10,20,30,50,50,30,10,20,30,50,50,30])},
    {inputColorType:2,colorType:2,inputHasAlpha:false})]};
  const before=structuredClone([surface,material]);
  const [visible,missing]=chartContinuity(surface,material,regions).regions;
  assert.equal(visible.median,50);
  assert.equal(visible.count,4);
  assert.equal(missing.peak,null);
  assert.deepEqual([surface,material],before);
});

test("approved surface color repair follows split charts, survives save, and abstains on stale or unsupported evidence",async()=>{
  const shape=new Surface();
  shape.oval([0,0,0],[20,24,20],32,16);
  const head=shape.mesh("splitHead");
  const copies=new Map();
  // Two halves of one closed surface occupy separate texture charts.
  for(let i=0;i<head.indices.length;i+=3){
    const tri=head.indices.slice(i,i+3);
    if(tri.reduce((sum,j)=>sum+head.positions[3*j],0)>=0)continue;
    tri.forEach((j,k)=>{
      if(!copies.has(j)){
        copies.set(j,head.positions.length/3);
        for(const key of ["positions","normals"])head[key].push(...head[key].slice(3*j,3*j+3));
        head.uv.push(head.uv[2*j]||1,head.uv[2*j+1]);
      }
      head.indices[i+k]=copies.get(j);
    });
  }
  const start=Math.min(...copies.values());
  for(let j=0;j<head.uv.length;j+=2){
    head.uv[j]=.08+.73*head.uv[j]+(j/2>=start ? .1 : 0);
  }
  const pixels=Buffer.alloc(128*128*3);
  for(let i=0;i<pixels.length;i++){
    const x=Math.floor(i/3)%128,y=Math.floor(i/384);
    const defect=Math.abs(y-64)<9&&Math.abs(x-64)<16;
    pixels[i]=x<64?(defect?90:110):(defect?160:135);
  }
  const png=PNG.sync.write({width:128,height:128,data:pixels},{colorType:2,inputColorType:2,inputHasAlpha:false});
  const source=Buffer.from(JSON.stringify({mesh:head,baseColorPng:[...png],
    spec:Array(512**2).fill(60),height:Array(512**2).fill(128)}));
  const digest=captureDigest(source),atlas=captureDigest(png);
  const regions=[{center:[0,0,-20],radii:[15,15,10]},{center:[0,0,20],radii:[8,8,8]}];
  const run=(registration,control={limit:34,strength:.9})=>reconstructAnatomy(source,digest,
    {digest,color:registration},{color:control});
  assert.throws(()=>run({regions,atlas:"f".repeat(64)}),/Unbound/);
  assert.throws(()=>run({regions,atlas},{limit:12,strength:NaN}),/controls/);
  assert.throws(()=>run(),/Unregistered/);
  const skipped=run({regions:[{center:[100,0,0],radii:[3,3,3]}],atlas});
  assert.equal(skipped.color.accepted,false);
  assert.deepEqual(skipped.scene.materials[0].baseColorPng,[...png]);
  const refs=[{center:[20,0,0],radii:[13,12,13]},{center:[-20,0,0],radii:[12,12,12]}];
  const policy={limit:34,strength:.9,balance:.6};
  assert.throws(()=>run({regions,atlas},policy),/tone controls/);
  assert.throws(()=>run({regions,atlas,references:regions},policy),/overlaps/);
  const matched=run({regions,atlas,references:refs},policy);
  assert.equal(matched.color.accepted,false);
  assert.deepEqual(matched.scene.materials,skipped.scene.materials);
  assert.throws(()=>run({regions,atlas,sharedSkin:[]}),/shared skin/);
  assert.throws(()=>run({regions,atlas,sharedSkin:[regions[0],regions[0]]}),/Ambiguous/);
  const scoped=run({regions,atlas,sharedSkin:regions});
  assert.ok(scoped.color.accepted);
  const tint=run({regions,atlas,references:refs.slice().reverse()},policy);
  assert.ok(tint.color.accepted,JSON.stringify(tint.color.attempt??tint.color.reason));
  assert.ok(tint.color.tones[0].distance>tint.color.assessed[0].distance);
  assert.deepEqual(tint.color.tones[0].reference,tint.color.assessed[0].reference);
  const missing=run({regions,atlas,references:refs.map(r=>({...r,center:[100,0,0]}))},policy);
  assert.equal(missing.color.accepted,false);
  assert.deepEqual(missing.scene.materials,skipped.scene.materials);
  const fit=run({regions,atlas});
  assert.ok(fit.color.accepted,fit.color.reason);
  assert.deepEqual(fit.color.applied,[true,false]);
  assert.deepEqual(fit.color.after.regions[1],fit.color.before.regions[1]);
  assert.ok(fit.color.after.regions[0].peak.rgbDistance<fit.color.before.regions[0].peak.rgbDistance);
  const declined=run({regions:[regions[1]],atlas});
  assert.equal(declined.color.accepted,false);
  assert.deepEqual(declined.scene.materials,skipped.scene.materials);
  assert.deepEqual(fit.scene.meshes,skipped.scene.meshes);
  const encoded=fit.scene.materials[0].baseColorPng;
  const result=PNG.sync.read(Buffer.from(encoded)).data;
  const old=PNG.sync.read(png).data;
  for(let i=0;i<result.length;i++){
    assert.ok(Math.abs(result[i]-old[i])<=34);
    if(Math.floor(i/512)<20)assert.equal(result[i],old[i]);
  }
  assert.equal(captureDigest(source),digest);
  const project=await createProduction(fit.scene);
  const reopened=await openProduction(project.save(project.start()));
  assert.equal(captureDigest(Buffer.from(JSON.parse(reopened.production.save(reopened.cut)).scene.materials[0].baseColorPng)),fit.color.after.atlas);
});
