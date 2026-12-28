import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {sweepField,regionalSkin,temporalLocks,sweepHelix,earClearance} from "../viewer/portrait-groom.mjs";
import {anatomyMaster,surfaceSites} from "../modeling/character/anatomy-master.mjs";
import {readFileSync} from "node:fs";
import {join} from "node:path";

const dir=process.env.FOUNDRY_GNM_STUDY;
test("the comb respects the outer helix without collapsing locks onto a shelf",{skip:!dir},()=>{
  const head=JSON.parse(readFileSync(join(dir,"fitClosed.json")));
  const face=head.scene.meshes[0],ears=earClearance(face);
  let samples=0;
  for(let i=0;i<face.positions.length;i+=3){
    const p=new T.Vector3().fromArray(face.positions,i),ear=ears[Number(p.x>0)];
    if(Math.abs(p.y)>.07||Math.abs(p.x)<ear.inner*.925/.68)continue;
    const high=p.clone(),low=p.clone();
    high.y=low.y=-.011;
    sweepHelix(low,ears,-Math.PI/2,0);
    sweepHelix(high,ears,Math.PI/2,1);
    assert.ok(low.y>p.y,"lower lock intersects the lateral contour");
    assert.ok(high.y>low.y,"shelf formation");
    samples++;
  }
  assert.ok(samples>20);
});
test("tuck stalks remain bound through density changes and reopening",{skip:!dir},()=>{
  const head=JSON.parse(readFileSync(join(dir,"fitClosed.json")));
  const face=head.scene.meshes[0],sites=[];
  const sparse=temporalLocks(face,321,.6,sites);
  const dense=temporalLocks(face,321,1.2);
  const reference=new Map(dense.map(lock=>[lock.id,lock]));
  assert.ok(sparse.length>0&&dense.length>sparse.length);
  const a=anatomyMaster(head,{sites,assets:[{id:"skin",license:"unknown",scope:"private",sha:"4".repeat(64)}]});
  const saved=JSON.parse(JSON.stringify(a));
  const positions=surfaceSites(head.scene,saved.sites);
  assert.deepEqual(new Set(sparse.map(lock=>Math.sign(lock.points[0].x))),new Set([-1,1]));
  for(const [i,lock] of sparse.entries()){
    assert.deepEqual(lock,reference.get(lock.id));
    assert.deepEqual(positions[i].position,lock.points[0].toArray());
    assert.ok(lock.points.every(v=>v.toArray().every(Number.isFinite)));
  }
});

test("sweep locks preserve their irregular spacing and continuous comb through replay",()=>{
  const a=sweepField(321),b=sweepField(321),c=sweepField(999);
  assert.throws(()=>a(Infinity));
  assert.throws(()=>b(NaN));
  const widths=[];
  let start=null,prior=null;
  for(let i=0;i<=4000;i++){
    const azimuth=Math.PI*(i/2000-1),lock=a(azimuth);
    assert.deepEqual(lock,b(azimuth));
    assert.notDeepEqual(lock,c(azimuth));
    assert.ok(Object.values(lock).every(Number.isFinite));
    if(prior){
      assert.ok(Math.abs(prior.part-lock.part)<.002);
      assert.ok(Math.abs(prior.twist-lock.twist)<.007);
      assert.ok(Math.abs(Math.sin(prior.phase)-Math.sin(lock.phase))<.12);
      if(lock.part<0&&prior.part>=0){
        if(start!==null)widths.push(i-start);
        start=i;
      }
    }
    prior=lock;
  }
  assert.ok(widths.length>12&&Math.max(...widths)>2*Math.min(...widths));
});

test("regional skin separates reference light, protects features and preserves unilateral marks",()=>{
  const face={positions:[0,0,0,.02,0,0,0,.02,0]},geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(face.positions,3));
  const material=regionalSkin(new T.MeshStandardMaterial(),face,geometry,{delight:1.23});
  const shader={uniforms:{},vertexShader:"#include <begin_vertex>",fragmentShader:[
    "vec2 skinUV=vec2(0.);","vec3 observed=tex*mix(1.,shade,.35+.65*chroma);",
    "vec3 pigment=mix(fallback,observed,coverage);","roughnessFactor=clamp(.61+0.,0.,1.);",
    "vec3 delta=normalMatrix*slope;"].join("\n")};
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.dermisOptions.value.w,1.23);
  const src=shader.fragmentShader;
  assert.match(src,/float intact=.*eyeArea.*browZone.*lipRegion/);
  assert.match(src,/vec3 recovered=low\*lightEstimate/);
  assert.match(src,/vec2 flank=.*bindPoint\.x/);
  assert.equal(src.match(/vec3 pigment=/g).length,1);
});
