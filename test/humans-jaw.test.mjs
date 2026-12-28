import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {Group,Box3,Vector3} from "three";
import {contactPose,oralRig} from "../viewer/registered-portrait.mjs";
import {areasSafe} from "../modeling/character/dense-fit.mjs";
import {jawAttachments,oralLining,lidAttachments} from "../modeling/character/clay-contact.mjs";

test("jaw and tongue controls reject invalid values and absent attachments",()=>{
  for(const key of ["jaw","tongue"])for(const x of [NaN,Infinity,-.1,1.01,null,"1"])
    assert.throws(()=>contactPose({},[],null,{[key]:x}),/Invalid/);
  assert.throws(()=>contactPose({positions:[]},[],null,{jaw:.5}),/attachment/);
});
for(const [label,path,file] of [["cage",process.env.FOUNDRY_GNM_STUDY,"fitClosed.json"],["take",process.env.FOUNDRY_REGISTERED_TAKE,"aperture.json"]]){
 test(label+" jaw preserves orientation, yields to closure and resets",{skip:!path},()=>{
  const master=JSON.parse(readFileSync(join(path,file)));
  const face=master.scene.meshes[0],rest=face.positions.slice();
  const lids=master.jaw?JSON.parse(readFileSync(join(path,"lids.json"))):lidAttachments(master);
  const attachment=master.jaw??jawAttachments(master),lining=master.oralLining??oralLining(master);
  assert.ok(attachment.weights.every(x=>x>=0&&x<=1));
  const pose=(jaw,closure=0)=>contactPose(face,lids,lining,{jaw,attachment,closure}).positions;
  let previous=0;
  for(const amount of [.1,.25,.5,.75,1]){
    const p=pose(amount);
    assert.ok(areasSafe(rest,p,face.indices));
    const distance=p.reduce((d,x,i)=>Math.max(d,Math.abs(x-rest[i])),0);
    assert.ok(distance>previous&&distance<.02);
    previous=distance;
  }
  assert.deepEqual(pose(1,1),pose(0,1));
  assert.deepEqual(pose(0),rest);
  assert.deepEqual(face.positions,rest);
  const head=new Group(),back=new Group();back.name="restMucosa";head.add(back);
  const move=oralRig(head,lining,attachment),cavity=head.children[1],jaw=cavity.children[0];
  const tongue=jaw.children.at(-1),base=tongue.position.clone();
  const enamel=o=>o.geometry?.type==="BoxGeometry";
  const upper=cavity.children.filter(enamel),lower=jaw.children.filter(enamel);
  assert.equal(upper.length,10);assert.equal(lower.length,10);
  for(let step=0;step<=20;step++){
    move(step/20,1);head.updateMatrixWorld(true);
    const bounds=o=>new Box3().setFromObject(o,true);
    assert.ok(Math.min(...upper.map(o=>bounds(o).min.y))>Math.max(...lower.map(o=>bounds(o).max.y)));
    // A unit sphere encloses the tapered tongue in its own local space.
    const offset=new Vector3();
    for(const tooth of [...upper,...lower]){
      const vertices=tooth.geometry.attributes.position;
      for(let i=0;i<vertices.count;i++){
        tongue.worldToLocal(tooth.localToWorld(offset.fromBufferAttribute(vertices,i)));
        assert.ok(offset.lengthSq()>1);
      }
    }
  }
  move(1,0);assert.ok(!back.visible&&cavity.visible&&jaw.rotation.x>0);
  move(1,1);assert.ok(tongue.position.y>base.y);
  move(0,0);assert.ok(back.visible&&!cavity.visible&&tongue.position.equals(base)&&jaw.rotation.x===0);
 });
}
