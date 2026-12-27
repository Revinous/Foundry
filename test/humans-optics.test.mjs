import assert from "node:assert/strict";
import test from "node:test";
import {Matrix4,Vector3} from "three";
import {buildCharacter,saveCharacter,openCharacter} from "../modeling/character/index.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";
import {compileSampler} from "../dist/animation.js";

const byId=(rows,id)=>rows.find(r=>r.id===id);
const mesh=(actor,id)=>byId(actor.scene.meshes,id);
const material=(actor,id)=>byId(actor.scene.materials,id);
const rims=["lid","lower","tear","corner","lash","lashesLower","waterline"];

function clearance(actor){
  for(const {meshId,positions} of actor.scene.clips[0].meshSamples){
    if(!rims.includes(meshId))continue;
    for(let t=1;t<positions.length;t++){
      const p=positions[t-1],q=positions[t];
      // Analytic closest approach for the entire linear segment between keys.
      for(let i=0;i<p.length;i+=3){
        const center=p[i]<0?actor.landmarks.leftGlobe:actor.landmarks.rightGlobe;
        const x=p[i]-center[0], y=p[i+1]-center[1], z=p[i+2]-center[2];
        const u=q[i]-p[i],v=q[i+1]-p[i+1],w=q[i+2]-p[i+2];
        const k=Math.max(0,Math.min(1,-(x*u+y*v+z*w)/(u*u+v*v+w*w||1)));
        assert(Math.hypot(x+k*u,y+k*v,z+k*w)>.015005,"cap intersection on "+meshId);
      }
    }
  }
}

// Optical geometry diagnostic only. A tracer still has to establish whether
// an unoccluded, adequately sampled highlight is visible in a rendered shot.
function reflectionSite(cap,angle){
  const half=new Vector3(Math.sin(angle),0,1+Math.cos(angle)).normalize();
  let best=-1,index;
  const n=new Vector3();
  for(let i=0;i<cap.normals.length;i+=3){
    const match=n.fromArray(cap.normals,i).dot(half);
    if(match>best){best=match;index=i;}
  }
  assert(best>.985);
  return cap.positions[index];
}

for(const variant of ["amber","cedar"]){
  test(variant+" eye response preserves fixation and wet tissue through blinks",()=>{
    const actor=buildCharacter({variant,detail:variant==="amber"?"preview":"portrait",
      eyeResponse:1,eyeClarity:1,portraitAnatomy:1,expression:1,gaze:{point:[-453,1,1268]}});
    const {scene,world,controls,landmarks}=actor;
    validateWorld(scene,world);
    assert.deepEqual(world.thinOptics,["leftCornea","rightCornea","tear"]);
    for(const id of ["lid","lower"])assert(material(actor,id).baseColorPng.length>200);
    for(const name of ["brow","browFine"]){
      // Sweep uses one four-vertex ring per row, five rows per fiber.
      const p=mesh(actor,name).positions;
      assert(p.length%60===0);
      for(let i=0;i<p.length;i+=60){
        const halfWidth=Math.hypot(p[i]-p[i+6],p[i+1]-p[i+7],p[i+2]-p[i+8])/2;
        assert(halfWidth<.00009,"heavy brow fiber");
      }
    }
    const sample=compileSampler(scene,"glance");
    const blink=sample(controls.blinkMs);
    const at=id=>blink.meshSamples.find(m=>m.meshId===id).positions;
    for(const s of [0,1])for(let col=0;col<=44;col++){
      const t=3*(s*18*45+col),b=t+3*17*45;
      assert.deepEqual(at("lid").slice(t,t+3),at("lower").slice(b,b+3));
    }
    for(const side of ["left","right"]){
      const cap=mesh(actor,side+"Cornea"),glass=material(actor,side+"Cornea");
      assert.equal(glass.transmission,1);
      assert(!glass.baseColorPng&&glass.roughness<.05);
      assert(reflectionSite(cap,.6)-reflectionSite(cap,-.6)>.003);
      const center=new Vector3(...landmarks[side+"Globe"]);
      for(const name of ["Iris","Pupil"]){
        const {positions}=mesh(actor,side+name);
        for(let i=0;i<positions.length;i+=3){
          const {x,y,z}=new Vector3().fromArray(positions,i).sub(center).multiplyScalar(1000);
          const r2=x*x+y*y,posterior=14.514-.052*r2-.491*Math.sqrt(1-r2/6.38**2);
          assert(posterior-z>.25,"optical layer intersects cap");
        }
      }
      for(const [time,field] of [[0,"gaze"],[controls.blinkMs*.42+100,"glance"],[2000,"gaze"]]){
        const matrix=new Matrix4().fromArray(byId(sample(time).nodes,side+"Eye").worldMatrix);
        const look=new Vector3(0,0,1).transformDirection(matrix);
        const ray=new Vector3(...controls[field].point).multiplyScalar(.001)
          .sub(center.clone().applyMatrix4(matrix)).normalize();
        assert(look.dot(ray)>1-1e-9);
      }
    }
    clearance(actor);
    const restored=openCharacter(saveCharacter(controls));
    for(const name of [...rims,"leftIris","rightCornea","brow","browFine"]){
      assert.deepEqual(mesh(actor,name),mesh(restored,name));
      assert.deepEqual(material(actor,name),material(restored,name));
    }
    const frames=scene.clips[0].meshSamples.find(m=>m.meshId==="corner").positions;
    frames[0].splice(0,3,...landmarks.leftGlobe);
    assert.throws(()=>clearance(actor),/cap intersection on corner/);
  });
}

test("zero preserves legacy optics and rejects out-of-range edits",()=>{
  const neutral=buildCharacter({detail:"preview",eyeResponse:0});
  const old=buildCharacter({detail:"preview",version:1});
  for(const id of [...rims,"rightWhite","leftCornea","rightIris"]){
    assert.deepEqual(mesh(old,id),mesh(neutral,id));
    assert.deepEqual(material(old,id),material(neutral,id));
  }
  assert.throws(()=>openCharacter(saveCharacter(neutral.controls),{eyeResponse:1.1}));
});
