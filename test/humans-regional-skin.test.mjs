import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {shaftState,groomProfile,regionalSkin,posteriorRoots} from "../viewer/portrait-groom.mjs";
import {anatomyMaster,surfaceSites} from "../modeling/character/anatomy-master.mjs";

test("caliber, pigment, curl and weathering are independent on retained guides",()=>{
  const state=edit=>shaftState(groomProfile(edit),227,94);
  const hairy=state({diameter:100}),thin=state({diameter:45});
  assert.ok(hairy.coverage>thin.coverage);
  assert.equal(hairy.gray,thin.gray);
  assert.equal(state({gray:1}).gray,true);
  assert.equal(state({gray:0}).gray,false);
  assert.equal(state({weathering:0}).weathering,0);
  assert.equal(state({curl:0}).bend,0);
  assert.deepEqual(state({density:.5}),state({density:1.5}));
  assert.deepEqual(state(),state(JSON.parse(JSON.stringify(groomProfile()))));
  for(const bad of [{diameter:0},{gray:null},{weathering:NaN},{density:1.6},{foo:1}])assert.throws(()=>state(bad));
});
test("posterior roots bind to Phase A sites through deformation and JSON reopening",()=>{
  const face={id:"scalp",positions:[-.01,0,-.08,.01,0,-.08,0,.012,-.068],indices:[0,1,2]};
  const sites=[],roots=posteriorRoots(face,32,()=>.36,sites);
  const scene={units:"m",up:"Y",meshes:[face]};
  const record=anatomyMaster({scene},{assets:[{id:"skin",license:"unknown",scope:"private",sha:"4".repeat(64)}],sites});
  const r=JSON.parse(JSON.stringify(record));
  assert.deepEqual(surfaceSites(scene,r.sites).map(x=>x.position),roots.map(p=>p.toArray()));
  face.positions[1]=.01;
  assert.ok(surfaceSites(scene,r.sites)[0].position[1]>roots[0].y);
});
test("regional skin uses an independent rest attribute and leaves the original comparison untouched",()=>{
  const face={positions:[0,0,0,1,0,0,0,1,0]},geometry=new T.BufferGeometry(),m=new T.MeshStandardMaterial();
  geometry.setAttribute("position",new T.Float32BufferAttribute(face.positions,3));
  assert.equal(regionalSkin(m,face,geometry),m);
  assert.equal(geometry.getAttribute("skinBind"),undefined);
  assert.throws(()=>regionalSkin(m,face,geometry,{oil:-1}));
  regionalSkin(m,face,geometry,{folds:1.45});
  geometry.getAttribute("position").setX(1,2);
  assert.equal(geometry.getAttribute("skinBind").getX(1),1);
  const shader={uniforms:{},vertexShader:"#include <begin_vertex>",fragmentShader:"vec2 skinUV=vec2(0.); vec3 observed=tex*mix(1.,shade,.35+.65*chroma); vec3 delta=normalMatrix*slope; roughnessFactor=clamp(.61+0.,0.,1.);"};
  m.onBeforeCompile(shader);
  assert.equal(shader.uniforms.dermisOptions.value.z,1.45);
  assert.match(shader.fragmentShader,/float strain=/);
  assert.match(shader.fragmentShader,/removeShade=/);
  assert.match(shader.fragmentShader,/dermisOptions.y/);
});

test("silver fibers retain individual pigment and stay off at zero",()=>{
 const states=gray=>Array.from({length:64},(_,i)=>shaftState(groomProfile({gray}),24,i));
 assert.ok(states(0).every(s=>!s.gray&&s.pigmentLoss===0));
 assert.ok(new Set(states(1).map(s=>s.pigmentLoss)).size>50);
 assert.deepEqual(states(1).map(s=>s.bend),states(0).map(s=>s.bend));
});
