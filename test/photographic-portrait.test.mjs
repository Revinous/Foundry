import {test} from "node:test";
import assert from "node:assert/strict";
import {Matrix4,Vector3} from "three";
import {humanoid} from "../examples/realism/humanoid.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";
import {compileSampler} from "../dist/animation.js";
import {saveCharacter,openCharacter} from "../modeling/character/index.mjs";

const options={detail:"preview",eyeClarity:1,looseHair:1,facialDetail:1,
  knitDepth:1,windowLight:1,gazeYaw:-16};
const mesh=(scene,id)=>scene.meshes.find(m=>m.id===id);
const material=(scene,id)=>scene.materials.find(m=>m.id===id);

for(const variant of ["amber","cedar"]){
  test(variant+" retains optical clearance, world fixation, textile detail and independent groom replay",async()=>{
    const {scene,world,landmarks,controls,cut}=await humanoid({variant,...options});
    validateWorld(scene,world);
    const initial=compileSampler(scene,"glance")(0);
    const target=new Vector3(...controls.gaze.point).multiplyScalar(.001);
    for(const side of ["left","right"]){
      const matrix=new Matrix4().fromArray(initial.nodes.find(n=>n.id===side+"Eye").worldMatrix);
      const pivot=new Vector3(...landmarks[side+"Globe"]).applyMatrix4(matrix);
      const axis=new Vector3(0,0,1).transformDirection(matrix);
      assert.ok(axis.dot(target.clone().sub(pivot).normalize())>1-1e-9);
      const iris=mesh(scene,side+"Iris"),center=landmarks[side+"Globe"];
      for(let i=0;i<iris.positions.length;i+=3){
        const p=new Vector3().fromArray(iris.positions,i).sub(new Vector3(...center)).multiplyScalar(1000);
        const r=Math.hypot(p.x,p.y);
        const lens=14.514-.052*r*r-.491*Math.sqrt(1-(r/6.38)**2);
        assert.ok(lens-p.z>.25,"iris touches rear cornea");
      }
    }
    for(const row of scene.clips[0].meshSamples){
      if(!["lid","lower","lash","waterline","tear"].includes(row.meshId))continue;
      // Test the closest point along each interpolated vertex path.
      for(let t=1;t<row.positions.length;t++){
        const p=row.positions[t-1],q=row.positions[t];
        for(let i=0;i<p.length;i+=3){
          const center=p[i]<0?landmarks.leftGlobe:landmarks.rightGlobe;
          const delta=new Vector3().fromArray(q,i).sub(new Vector3().fromArray(p,i));
          const start=new Vector3().fromArray(p,i).sub(new Vector3(...center));
          const k=Math.min(1,Math.max(0,-start.dot(delta)/(delta.lengthSq()||1)));
          assert.ok(start.addScaledVector(delta,k).length()>.015005,row.meshId+" intersects rotating cap");
        }
      }
    }
    assert.ok(material(scene,"wool").baseColorPng.length>1000);
    assert.ok(cut.shots[0].look[0].fill<.5);
    const saved=saveCharacter(controls);
    const restored=openCharacter(saved);
    assert.deepEqual(mesh(restored.scene,"face"),mesh(scene,"face"));
    assert.deepEqual(mesh(restored.scene,"hairFine"),mesh(scene,"hairFine"));
    const changed=openCharacter(saved,{looseHair:0});
    assert.ok(mesh(changed.scene,"hairFine").positions.length<mesh(scene,"hairFine").positions.length);
    for(const name of ["face","lid","leftIris","wool","knit"])
      assert.deepEqual(mesh(changed.scene,name),mesh(scene,name));
  });
}

test("unrecognized or unsafe portrait controls are rejected",async()=>{
  for(const settings of [{eyeClarity:2},{gazeYaw:21},{windowLight:NaN},{knitDepth:-1},
    {looseHair:Infinity},{facialDetail:true},{gazeYaw:1,gaze:{direction:[0,0,1]}}])
    await assert.rejects(humanoid(settings),/Invalid portrait/);
});
