import test from "node:test";
import assert from "node:assert/strict";
import {createCheekTissue} from "../modeling/character/tissue.mjs";
import {buildCharacter} from "../modeling/character/index.mjs";

const drag=[.004,0,-.004];
function swatch(){
  const xyz=[];
  for(let y=-10;y<=10;y++)for(let x=-10;x<=10;x++)xyz.push(x*.003,y*.003,-.00008*x*x);
  return createCheekTissue(xyz,{center:[0,0,0]});
}

test("fixed-step tissue returns to neutral and leaves the original mesh intact",()=>{
  const sim=swatch(), initial=sim.step(0);
  assert.deepEqual(sim.step(.1),initial);
  const pressed=sim.step(.12,drag), mid=220;
  assert.ok(pressed.displacements[mid*3]>.001);
  assert.ok(pressed.displacements[mid*3+2]<-.001);
  assert.ok(pressed.pressure[mid]>.2);
  assert.ok(pressed.pressure.every(p=>p>=0&&p<=1));
  assert.ok(pressed.minJ>0&&pressed.maxJ<1.5);
  assert.ok(Math.abs(pressed.volumeRatio-1)<.05);
  const released=sim.step(.4);
  assert.ok(released.displacements.every(v=>Math.abs(v)<1e-8));
  assert.ok(released.pressure.every(v=>v<1e-6));
  assert.deepEqual(sim.reset(),initial);
  assert.deepEqual(sim.step(.12,drag),pressed);
});

test("display timing and fractional frames preserve the same physical substeps",()=>{
  const target=swatch().step(.25,drag);
  for(const fps of [24,60,144,300]){
    const sim=swatch();
    for(let i=0;i<fps/4;i++)sim.step(1/fps,drag);
    assert.deepEqual(sim.step(0),target);
  }
});

test("alternating extreme pulls keep a positive signed volume",()=>{
  const sim=swatch();
  for(let i=0;i<96;i++){
    const t=i*2.73;
    const result=sim.step(1/240,[.0065*Math.sin(t),0,.0065*Math.cos(t)]);
    assert.ok(result.minJ>.4&&result.maxJ<1.6);
    assert.ok(Math.abs(result.volumeRatio-1)<.05);
  }
});

test("invalid targets, buffers and contacts cannot alter state",()=>{
  const sim=swatch(),state=sim.step(.02,drag);
  for(const dt of [-.1,1.1,Infinity,NaN])assert.throws(()=>sim.step(dt));
  for(const v of [[0,0,-.007],[.005,.005,0],new Array(3),[0,0,NaN],null])assert.throws(()=>sim.step(.1,v));
  assert.deepEqual(sim.step(0),state);
  for(const mesh of [[0,1,0],[.036,-.024,.067],[],[0,0,NaN],["0",0,0]])assert.throws(()=>createCheekTissue(mesh));
});

test("new adult binds both cheeks independently with zero movement outside the contact patch",()=>{
  const {scene}=buildCharacter({detail:"preview",seed:9174,facialPlanes:.73,softTissue:.8,eyeOffset:32.12});
  const face=scene.meshes.find(m=>m.id==="face"), original=face.positions.slice();
  for(const side of [-1,1]){
    const sim=createCheekTissue(face.positions,{center:[side*.036,-.024,.067]});
    assert.equal(sim.tetrahedra,432);
    assert.ok(sim.boundVertices>100);
    const a=sim.step(.1,drag);
    assert.ok(a.minJ>.4&&a.maxJ<1.6&&Math.abs(1-a.volumeRatio)<.05);
    let moved=0;
    for(let i=0;i<original.length;i+=3){
      const x=original[i],y=original[i+1],z=original[i+2];
      const d=Math.hypot(x-sim.center[0],y-sim.center[1],z-sim.center[2]);
      const shift=Math.hypot(a.displacements[i],a.displacements[i+1],a.displacements[i+2]);
      if(d>=.021||side*x<0||y<-.05||y>0||z<0){
        assert.equal(shift,0);
        assert.equal(a.pressure[i/3],0);
      }
      if(shift>.001)moved++;
    }
    assert.ok(moved>10);
  }
  assert.deepEqual(face.positions,original);
});
