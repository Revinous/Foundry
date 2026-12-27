import assert from "node:assert/strict";
import test from "node:test";
import {Matrix4,Vector3} from "three";
import {validateScene} from "../dist/index.js";
import {compileSampler} from "../dist/animation.js";
import {buildCharacter,saveCharacter,openCharacter} from "../modeling/character/index.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";

function opticalAxis(actor,side,at){
  const matrix=new Matrix4().fromArray(at.nodes.find(n=>n.id===side+"Eye").worldMatrix);
  const pivot=new Vector3(...actor.landmarks[side+"Globe"]);
  return {center:pivot.applyMatrix4(matrix),look:new Vector3(0,0,1).transformDirection(matrix)};
}
const mesh=(actor,id)=>actor.scene.meshes.find(m=>m.id===id);
const material=(actor,id)=>actor.scene.materials.find(m=>m.id===id);

test("target gaze stays in world space while head turns and returns; corneal highlights are optical",()=>{
  const a=buildCharacter({detail:"preview"});
  validateScene(a.scene);
  validateWorld(a.scene,a.world);
  assert(!a.scene.nodes.some(n=>/glint/i.test(n.id)));
  assert(material(a,"face").baseColorPng.length>1000);
  const sample=compileSampler(a.scene,"glance");
  for(const side of ["left","right"]){
    const cornea=material(a,side+"Cornea");
    assert.equal(cornea.transmission,1);
    assert(cornea.roughness<.1);
    assert(material(a,side+"Iris").baseColorPng.length>100);
    for(const [time,goal] of [[0,"gaze"],[a.controls.blinkMs*.42+100,"glance"],[1100,"gaze"],[2000,"gaze"]]){
      const {center,look}=opticalAxis(a,side,sample(time));
      const target=new Vector3(...a.controls[goal].point).multiplyScalar(.001);
      assert(look.dot(target.sub(center).normalize())>1-1e-10,"fixation changed at "+time);
    }
  }
});

test("editable master changes hold time without rebuilding a different head or changing the groom",()=>{
  const a=buildCharacter({variant:"cedar",detail:"preview",gaze:{direction:[.1,0,1]},glance:{direction:[0,-.13,1]}});
  validateWorld(a.scene,a.world);
  assert(a.world.hair.includes("beard"));
  const saved=saveCharacter(a.controls);
  const b=openCharacter(saved,{pauseMs:800});
  const first=compileSampler(b.scene,"glance");
  assert.equal(b.scene.clips[0].durationMs-a.scene.clips[0].durationMs,800);
  assert.deepEqual(a.scene.meshes,b.scene.meshes);
  assert.deepEqual(a.scene.materials,b.scene.materials);
  const at=t=>first(t).meshSamples.find(m=>m.meshId==="lip").positions;
  assert.deepEqual(at(1500),at(2180));
  assert.notDeepEqual(at(1500),at(0));
  const left=opticalAxis(b,"left",first(0)),right=opticalAxis(b,"right",first(0));
  assert(left.look.distanceTo(right.look)<1e-10);
  const other=buildCharacter({variant:"amber",detail:"preview"});
  assert.notDeepEqual(other.landmarks,a.landmarks);
  assert.notDeepEqual(mesh(other,"face").positions,mesh(a,"face").positions);
  assert.notDeepEqual(material(other,"face").baseColor,material(a,"face").baseColor);
  assert.throws(()=>openCharacter(saved,{jawOpen:Infinity}),/controls/);
});

test("groom roots follow the head, tips lag, and cloth recovers after exhaling",()=>{
  const a=buildCharacter({detail:"preview"});
  const sample=compileSampler(a.scene,"glance");
  const read=(id,t)=>sample(t).meshSamples.find(m=>m.meshId===id).positions;
  const rest=read("tendril",0), deflected=read("tendril",a.controls.blinkMs);
  for(let i=0;i<rest.length;i+=24*4*3){
    assert.deepEqual(rest.slice(i,i+12),deflected.slice(i,i+12));
    assert(Math.abs(rest[i+276]-deflected[i+276])>.001);
  }
  for(const id of ["tendril","tendrilLight","knit","wool","brow","lip","face"]){
    assert.deepEqual(read(id,0),read(id,2000));
    assert.notDeepEqual(read(id,0),read(id,1100));
  }
});

test("lid vertex paths keep radial clearance over the rotating eye envelope between keys",()=>{
  for(const variant of ["amber","cedar"]){
    const a=buildCharacter({variant,detail:"preview"});
    for(const row of a.scene.clips[0].meshSamples){
      if(!["lid","lower","lash","waterline","tear"].includes(row.meshId))continue;
      for(let t=1;t<row.positions.length;t++){
        const p=row.positions[t-1],q=row.positions[t];
        for(let i=0;i<p.length;i+=3){
          const center=p[i]<0?a.landmarks.leftGlobe:a.landmarks.rightGlobe;
          const x=p[i]-center[0], y=p[i+1]-center[1], z=p[i+2]-center[2];
          const u=q[i]-p[i],v=q[i+1]-p[i+1],w=q[i+2]-p[i+2];
          const k=Math.max(0,Math.min(1,-(x*u+y*v+z*w)/(u*u+v*v+w*w||1)));
          // Upper bound of the lens at its apex is 14.45 + .064 + .491 mm.
          const mm=1000*Math.hypot(x+k*u,y+k*v,z+k*w);
          assert(mm>15.005,variant+" "+row.meshId+" "+mm);
        }
      }
    }
  }
});
