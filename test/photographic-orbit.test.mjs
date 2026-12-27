import {test} from "node:test";
import assert from "node:assert/strict";
import {createProduction,compileSampler} from "../dist/index.js";
import {humanoid} from "../examples/realism/humanoid.mjs";
import {buildCharacter,openCharacter,saveCharacter} from "../modeling/character/index.mjs";
import {anatomy} from "../modeling/character/anatomy.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";
import {Vector3} from "three";

for(const variant of ["amber","cedar"]){
  test(variant+" retains eye centers and landmarks while orbital tissue, lips and cheek surfaces blend",async t=>{
    const sceneSettings=variant==="amber"?{gazeYaw:-20,angle:-18,travel:-9,light:-36,
      blinkMs:1480,expression:.43,eyeClarity:.97,facialDetail:1,looseHair:.98,knitDepth:.93,
      smile:.32,jawOpen:.23,scatter:1.28,windowLight:.84}:
      {gazeYaw:-2,eyeClarity:.94,expression:.36,smile:.25,jawOpen:.04,facialDetail:.95,
        looseHair:.84,knitDepth:.90,windowLight:.82};
    const {scene,controls,landmarks,cut,world}=await humanoid({...sceneSettings,detail:"portrait",backdrop:"shielded",
      variant,portraitAnatomy:1});
    validateWorld(scene,world);
    const size=(await createProduction(scene)).save(cut).length;
    const prev=openCharacter(saveCharacter(controls),{portraitAnatomy:0});
    assert.deepEqual(landmarks,prev.landmarks);
    const material=(source,id)=>source.materials.find(m=>m.id===id);
    const mesh=(source,id)=>source.meshes.find(m=>m.id===id);
    const model=anatomy(controls),oldModel=anatomy(prev.controls);
    for(const sign of [-1,1]){
      const x=controls.eyeOffset*sign;
      assert(model.z(x,-8)>oldModel.z(x,-8)+2);
      assert(model.z(x,8)>oldModel.z(x,8)+2);
      assert(model.z(x,0)<landmarks.leftGlobe[2]*1000+12);
      assert(model.z(7.7*controls.noseWidth*sign,-39)<oldModel.z(7.7*controls.noseWidth*sign,-39));
    }
    assert(material(scene,"leftCornea").roughness>material(prev.scene,"leftCornea").roughness);
    assert(material(scene,"rightWhite").baseColor[1]<material(prev.scene,"rightWhite").baseColor[1]);
    assert(mesh(scene,"hairFine").positions.length>mesh(prev.scene,"hairFine").positions.length);
    assert.deepEqual(mesh(scene,"leftIris"),mesh(prev.scene,"leftIris"));
    const pose=compileSampler(scene,"glance")(controls.blinkMs);
    const points=id=>pose.meshSamples.find(m=>m.meshId===id).positions;
    for(const side of [0,1]){
      const apex=(side*45*18+22)*3;
      assert(Math.abs(points("lid")[apex+1]-points("lower")[apex+17*45*3+1])<1e-7);
    }
    for(const track of scene.clips[0].meshSamples.filter(m=>["lid","lower","tear","waterline"].includes(m.meshId))){
      for(let j=1;j<track.positions.length;j++){
        const a=track.positions[j-1],b=track.positions[j];
        for(let k=0;k<a.length;k+=3){
          const p=new Vector3().fromArray(a,k);
          const d=new Vector3().fromArray(b,k).sub(p);
          p.sub(new Vector3(...(p.x<0?landmarks.leftGlobe:landmarks.rightGlobe)));
          const u=Math.min(1,Math.max(0,-d.dot(p)/(d.lengthSq()||1)));
          assert(p.addScaledVector(d,u).length()>.015005,track.meshId+" breaches corneal envelope");
        }
      }
    }
    t.diagnostic(JSON.stringify({variant,size,triangles:scene.meshes.reduce((n,m)=>n+m.indices.length/3,0)}));
  });
}
test("portraitAnatomy rejects non-physical controls",()=>{
  for(const v of [-.1,1.01,Infinity,"high"])assert.throws(()=>buildCharacter({portraitAnatomy:v}),/Invalid/);
});


test("lip structure and complexion edit independently on both identities and survive old and new controls",()=>{
  for(const variant of ["amber","cedar"]){
    const legacy=JSON.stringify({variant,detail:"preview",expression:.65,portraitAnatomy:.9});
    const prior=openCharacter(legacy);
    const lip=openCharacter(legacy,{vermilion:1});
    const both=openCharacter(saveCharacter(lip.controls),{complexion:.8});
    const restored=openCharacter(saveCharacter(both.controls));
    const mesh=(p,id)=>p.scene.meshes.find(m=>m.id===id);
    const color=(p,id)=>p.scene.materials.find(m=>m.id===id).baseColorPng;
    assert.deepEqual(prior.landmarks,restored.landmarks);
    assert.deepEqual(color(prior,"face"),color(lip,"face"));
    assert.notDeepEqual(color(prior,"face"),color(both,"face"));
    assert.deepEqual(color(restored,"face"),color(both,"face"));
    assert.deepEqual(mesh(prior,"face"),mesh(restored,"face"));
    assert.deepEqual(mesh(prior,"leftIris"),mesh(restored,"leftIris"));
    for(const id of ["lip","blush"]){
      assert.notDeepEqual(mesh(prior,id).positions,mesh(lip,id).positions);
      assert.deepEqual(mesh(lip,id),mesh(restored,id));
      assert.deepEqual(mesh(prior,id).indices,mesh(restored,id).indices);
      for(const t of [0,610,1350,1990]){
        const sample=compileSampler(restored.scene,"glance")(t);
        assert.ok(sample.meshSamples.find(m=>m.meshId===id).positions.every(Number.isFinite));
      }
    }
    validateWorld(restored.scene,restored.world);
    assert.throws(()=>openCharacter(legacy,{complexion:-.2}),/Invalid/);
    assert.throws(()=>openCharacter(legacy,{vermilion:1.2}),/Invalid/);
  }
});
