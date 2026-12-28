import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {shapeAperture} from "../modeling/character/clay-aperture.mjs";
import {lidAttachments} from "../modeling/character/clay-contact.mjs";
import {bindPortrait} from "../viewer/registered-portrait.mjs";
const study=process.env.FOUNDRY_GNM_STUDY;
const load=n=>JSON.parse(readFileSync(join(study,n+".json")));
test("reject unsafe aperture or unregistered frames",()=>{
  assert.throws(()=>shapeAperture({},{arch:Infinity}),/Invalid/);
  assert.throws(()=>shapeAperture({aperture:{}}),/Invalid/);
  assert.throws(()=>bindPortrait({},{width:1280},{}),/Unregistered/);
});
test("aperture stays on globe without altering lip samples or input",{skip:!study},()=>{
  const base=load("fitClosed"),snapshot=JSON.stringify(base);
  const a=shapeAperture(base),b=shapeAperture(base);
  assert.ok(snapshot===JSON.stringify(base));
  assert.ok(JSON.stringify(a)===JSON.stringify(b));
  assert.deepEqual(a.aperture.before.lips,a.aperture.after.lips);
  assert.ok(a.aperture.after.lids.every(l=>l.rmsMm<.015));
  const original=lidAttachments(base),updated=lidAttachments(a);
  for(const [k,lid] of updated.entries()){
    assert.equal(lid.ring.length,56);
    assert.notDeepEqual(lid.ring,original[k].ring);
    assert.deepEqual(lid.center,original[k].center);
  }
});
test("registered UV corresponds to each base vertex",{skip:!study},()=>{
  const base=load("fitClosed"),source=load("../fitClosed-normal-0"),target=load("../reference");
  const uv=bindPortrait(base,source,target);
  assert.equal(uv.length*3,base.scene.meshes[0].positions.length*2);
  assert.ok(uv.every(Number.isFinite));
  assert.throws(()=>bindPortrait(base,source,{...target,detector:"other"}),/Unregistered/);
});

import {eyeFrame} from "../viewer/registered-portrait.mjs";
import {Vector3} from "three";
test("eye frames converge on a shared editable fixation without parallel gaze or roll",()=>{
  const target=[.16,-.035,1.25];
  for(const x of [-.0315,.0315]){
    const center=[x,0,.06325],frame=eyeFrame({center},target);
    const ray=new Vector3(...target).sub(new Vector3(...center)).normalize();
    assert.ok(ray.applyMatrix3(frame).distanceTo(new Vector3(0,0,1))<1e-10);
    assert.ok(Math.abs(frame.determinant()-1)<1e-10);
    for(const bad of [[0,0,-1],[0,0,NaN],[5,0,.5]])
      assert.throws(()=>eyeFrame({center},bad),/fixation/i);
  }
});
test("relaxed lid control reduces aperture without altering contact samples at lips",{skip:!study},()=>{
  const base=load("fitClosed");
  const wide=lidAttachments(shapeAperture(base,{relax:0}));
  const relaxed=shapeAperture(base),rings=lidAttachments(relaxed);
  const height=lid=>Math.max(...lid.ring.map(p=>p[1]))-Math.min(...lid.ring.map(p=>p[1]));
  assert.ok(rings.every((r,i)=>height(r)<height(wide[i])));
  assert.deepEqual(relaxed.aperture.before.lips,relaxed.aperture.after.lips);
  assert.throws(()=>shapeAperture(base,{relax:1}),/Invalid/);
});

import {posteriorRoots,earClearance} from "../viewer/portrait-groom.mjs";
test("nape sampling stays on triangles and rejects missing coverage",()=>{
  const face={positions:[-.01,0,-.08,.01,0,-.08,0,.012,-.068],indices:[0,1,2]};
  const roots=posteriorRoots(face,32,()=>.36);
  assert.equal(roots.length,32);
  for(const p of roots){
    assert.ok(Math.abs(p.z-p.y+.08)<1e-10);
    assert.ok(Math.abs(p.x)<.01&&p.y>=0&&p.y<=.012);
  }
  assert.throws(()=>posteriorRoots({...face,indices:[]},1,Math.random),/Missing posterior/);
});
test("swept ear bounds exclude shoulders from lateral extents",{skip:!study},()=>{
  const face=load("fitClosed").scene.meshes[0];
  const ears=earClearance(face);
  assert.deepEqual(ears,earClearance({positions:[...face.positions,1,-.24,0,-1,-.24,0]}));
  for(const ear of ears){
    assert.ok(ear.top>0&&ear.top<.03);
    assert.ok(ear.z<0&&ear.z>-.04);
  }
});
import {localVisibility} from "../modeling/character/local-visibility.mjs";
import {shapeLowerFace} from "../modeling/character/clay-aperture.mjs";
test("hemisphere visibility excludes self, attenuates nearby blockers and respects range",()=>{
  const mesh={positions:[0,0,0,.001,0,0,0,.001,0],normals:[0,0,1,0,0,1,0,0,1],indices:[0,1,2]};
  assert.deepEqual(localVisibility(mesh),[1,1,1]);
  mesh.positions.push(-1,-1,.002,0,1,.002,1,-1,.002);
  mesh.normals.push(0,0,-1,0,0,-1,0,0,-1);
  mesh.indices.push(3,4,5);
  const saved=structuredClone(mesh),v=localVisibility(mesh);
  assert.ok(v[0]<.15&&v.every(x=>x>=0&&x<=1));
  assert.deepEqual(localVisibility(mesh),v);
  assert.equal(localVisibility(mesh,{range:.001})[0],1);
  assert.deepEqual(saved,mesh);
  assert.throws(()=>localVisibility(mesh,{rays:0}),/Invalid/);
});
test("profile handles preserve contact and reject stale visibility",{skip:!study},()=>{
  const source=shapeAperture(load("fitClosed")),saved=JSON.stringify(source);
  const out=shapeLowerFace(source),{before,after}=out.profileEdit;
  assert.ok(saved===JSON.stringify(source));
  assert.deepEqual(before.lids,after.lids);
  assert.ok(after.lips.minMm>0&&after.lips.rmsMm<.18);
  assert.ok(out.scene.meshes[0].positions[1661]<source.scene.meshes[0].positions[1661]-.001);
  assert.throws(()=>shapeLowerFace(out),/Invalid/);
  assert.throws(()=>shapeLowerFace({...source,localVisibility:[]}),/Invalid/);
});
import {knitSurface} from "../viewer/portrait-sweater.mjs";
test("rolled knit proxy closes at the nape and responds to fold controls",()=>{
  const a=knitSurface(104,40,{loft:0}),b=knitSurface(104,40,{loft:0,fold:0});
  assert.deepEqual(a.indices,b.indices);
  assert.notDeepEqual(a.positions,b.positions);
  for(let j=0;j<=40;j++){
    for(let k=0;k<3;k++){
      const i=315*j+k;
      assert.ok(Math.abs(a.positions[i]-a.positions[i+312])<1e-8);
    }
  }
  assert.throws(()=>knitSurface(104,40,{fold:Infinity}),/Invalid/);
});
test("independent garment occludes skin without adding samples to the face",()=>{
  const face={positions:[0,0,0,.001,0,0,0,.001,0],normals:[0,0,1,0,0,1,0,0,1],indices:[0,1,2]};
  const occluder={positions:[-1,-1,.021,0,1,.021,1,-1,.021],indices:new Uint16Array([0,1,2])};
  assert.deepEqual(localVisibility(face,{occluder}),[1,1,1]);
  const covered=localVisibility(face,{occluder,reach:()=>.062});
  assert.equal(covered.length,3);
  assert.ok(covered.every(x=>x<.5));
  assert.throws(()=>localVisibility(face,{reach:()=>NaN}),/Invalid/);
});
import {sculptEars} from "../modeling/character/clay-aperture.mjs";
import {templeRoots} from "../viewer/portrait-groom.mjs";
test("pinna relief is bilateral, editable and isolated from central anatomy",{skip:!study},()=>{
  const base=shapeLowerFace(shapeAperture(load("fitClosed")));
  const copy=structuredClone(base.scene.meshes[0].positions);
  const ear=sculptEars(base),p=ear.scene.meshes[0].positions;
  assert.deepEqual(base.scene.meshes[0].positions,copy);
  assert.deepEqual(sculptEars(base,{fold:0,lobe:0}).scene.meshes[0].positions,copy);
  const changed=[0,0];
  for(let i=0;i<p.length;i+=3){
    if(p[i]===copy[i]&&p[i+1]===copy[i+1]&&p[i+2]===copy[i+2])continue;
    assert.ok(Math.abs(copy[i])>.066&&copy[i+2]<.012&&copy[i+2]>-.037);
    changed[Number(copy[i]>0)]++;
  }
  assert.ok(changed.every(x=>x>30));
  assert.throws(()=>sculptEars(ear),/Invalid/);
  assert.throws(()=>sculptEars(base,{fold:2}),/Invalid/);
});
test("temple down uses repeatable lateral roots near both ears",{skip:!study},()=>{
  const mesh=load("fitClosed").scene.meshes[0],roots=templeRoots(mesh);
  assert.deepEqual(templeRoots(mesh),roots);
  for(const sign of [-1,1])assert.ok(roots.filter(p=>p.x*sign>.055).length>40);
  assert.ok(roots.every(p=>Math.abs(p.y)<.04&&Math.abs(p.z)<.04));
});
import {canthusFrame} from "../viewer/portrait-groom.mjs";
test("medial canthus tracks both actual relaxed rims independently of gaze and ring ordering",{skip:!study},()=>{
  const candidate=shapeAperture(load("fitClosed"),{relax:.071,arch:.025,asymmetry:.16});
  for(const lid of lidAttachments(candidate)){
    const {position,rotation,radius}=canthusFrame(lid);
    assert.ok(Math.abs(rotation.determinant()-1)<1e-9);
    assert.ok(Math.abs(position.distanceTo(new Vector3(...lid.center))/radius-.992)<1e-9);
    assert.ok(Math.abs(position.x)<Math.abs(lid.center[0])-.009);
    assert.ok(position.z>lid.center[2]);
    assert.deepEqual(canthusFrame({...lid,ring:[...lid.ring].reverse()}),canthusFrame(lid));
    assert.throws(()=>canthusFrame({...lid,ring:[]}),/Invalid/);
  }
});
test("neutral portrait gaze converges below globe center on a single plane",()=>{
  for(const x of [-.0315,.0315]){
    const center=[x,0,.06325],axis=new Vector3(0,0,1).applyMatrix3(eyeFrame({center}).transpose());
    assert.ok(axis.y<0);
    const hit=new Vector3(...center).addScaledVector(axis,(1.18-center[2])/axis.z);
    assert.ok(hit.distanceTo(new Vector3(0,-.045,1.18))<1e-9);
  }
});
import {oralLining,lipShelter} from "../modeling/character/clay-contact.mjs";
test("resting mouth lining follows depth and never modifies lip contact",{skip:!study},()=>{
  const head=shapeLowerFace(shapeAperture(load("fitClosed")));
  const saved=JSON.stringify(head),a=oralLining(head),b=oralLining(head,{recessMm:3.2});
  assert.equal(a.positions.length,119*6);
  assert.equal(a.indices.length,118*6);
  assert.ok(a.indices.every(x=>x>=0&&x<238));
  assert.ok(a.positions[59*6+2]-a.positions[2]>.004);
  a.positions.forEach((v,i)=>assert.ok(Math.abs(v-b.positions[i]-(i%3===2?.001:0))<1e-12));
  assert.ok(saved===JSON.stringify(head));
  assert.throws(()=>oralLining(head,{recessMm:-1}),/Invalid/);
});
test("mucosal attenuation stays local to the slit and stable under changes to backing depth",{skip:!study},()=>{
  const master=load("fitClosed"),face=master.scene.meshes[0];
  const a=lipShelter(face,oralLining(master)),b=lipShelter(face,oralLining(master,{recessMm:4}));
  assert.ok(Math.max(...a)>.88);
  assert.ok(a.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=1&&Math.abs(v-b[i])<1e-10));
  assert.ok(a.every((v,i)=>Math.abs(face.positions[3*i])<.036||v<1e-9));
  assert.throws(()=>lipShelter(face,{positions:[]}),/Invalid/);
});
import {Triangle} from "three";
import {eyelashAnchors} from "../viewer/portrait-groom.mjs";
import {follicleMask} from "../viewer/registered-portrait.mjs";
test("lash anchors coincide with fitted upper and lower skin triangles on both sides",{skip:!study},()=>{
  const head=shapeAperture(load("fitClosed"),{relax:.071,arch:.025,asymmetry:.16});
  const mesh=head.scene.meshes[0];
  for(const lid of lidAttachments(head)){
    const roots=eyelashAnchors(mesh,lid);
    for(const upper of [true,false])assert.ok(roots.filter(r=>r.top===upper).length>100);
    assert.deepEqual(roots,eyelashAnchors(mesh,lid));
    assert.throws(()=>eyelashAnchors(mesh,lid,Infinity),/Invalid/);
    for(const {root,triangle} of roots){
      const t=new Triangle(...triangle.map(k=>new Vector3().fromArray(mesh.positions,k*3)));
      assert.ok(t.closestPointToPoint(root,new Vector3()).distanceTo(root)<1e-10);
    }
  }
});
test("lash shadow channels stay local to their own follicles",()=>{
  const face={positions:[.03,.004,.08,.03,-.005,.08,0,0,0]};
  const mask=follicleMask(face,[{root:new Vector3(.03,.004,.08),top:true},{root:new Vector3(.03,-.005,.08),top:false}]);
  assert.ok(mask[0]===1&&mask[3]===1&&mask[1]<1e-9&&mask[2]<1e-9);
  assert.equal(mask[4]+mask[5],0);
});
import {shapeExpressionPlanes} from "../modeling/character/clay-aperture.mjs";
import {browFibres} from "../viewer/portrait-groom.mjs";
import {inspectContact as measureRest} from "../modeling/character/clay-contact.mjs";
test("philtrum and chin edits preserve sampled lip and lid contacts",{skip:!study},()=>{
  const base=sculptEars(shapeLowerFace(shapeAperture(load("fitClosed"))));
  const before=measureRest(base);
  const out=shapeExpressionPlanes(base);
  assert.deepEqual(before,measureRest(out));
  const zero=shapeExpressionPlanes(base,{philtrumMm:0,creaseMm:0,chinFoldMm:0});
  assert.deepEqual(zero.scene.meshes[0].positions,base.scene.meshes[0].positions);
  const a=out.scene.meshes[0].positions,b=base.scene.meshes[0].positions;
  assert.ok(a.some((z,i)=>Math.abs(z-b[i])>.0003));
  assert.ok(a.every((v,i)=>i%3===2||v===b[i]));
  assert.throws(()=>shapeExpressionPlanes(out),/Invalid/);
  assert.throws(()=>shapeExpressionPlanes(base,{creaseMm:NaN}),/Invalid/);
});
test("brow roots follow the sampled skin triangle, separate from color lookup",()=>{
  const face={positions:[.023,.015,.08,.036,.015,.08,.029,.02,.081],indices:[0,1,2]};
  const uv=[.3,.5,.4,.5,.35,.6],tri=new Triangle(...[0,3,6].map(i=>new Vector3().fromArray(face.positions,i)));
  assert.deepEqual(browFibres(face,uv,()=>0),[]);
  const fibers=browFibres(face,uv,(u,v)=>u>.28&&u<.41&&v>.49&&v<.61?1:0);
  assert.ok(fibers.length>30);
  for(const {root,end} of fibers){
    assert.ok(tri.closestPointToPoint(root,new Vector3()).distanceTo(root)<1e-10);
    assert.ok(end.x>root.x);
  }
});
