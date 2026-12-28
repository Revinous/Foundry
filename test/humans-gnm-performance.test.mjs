import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {join} from "node:path";
import {openGNM,gnmSha} from "../modeling/character/gnm-head.mjs";
import {shapeSupport,shapeAperture,shapeLowerFace,sculptEars,shapeExpressionPlanes} from "../modeling/character/clay-aperture.mjs";
import {inspectContact} from "../modeling/character/clay-contact.mjs";
import {validateScene} from "../dist/index.js";
const dir=process.env.FOUNDRY_GNM_STUDY,python=process.env.FOUNDRY_GNM_NUMPY;
const start={ms:0,expression:[],rotations:Array(12).fill(0),translation:[0,0,0]};
const end={ms:500,expression:[.15,-.3],rotations:[.02,.1,0,.08,.13,.002,0,.12,.03,.02,-.1,0],translation:[.01,-.03,.03]};
const track={frame:"provider",sha256:gnmSha,identity:[.1,.3],keys:[start,end]};
test("GNM v4 editable joint keys, regions and optional upstream per-vertex parity",{skip:!dir},()=>{
  const source=join(dir,"gnm_head.npz"),provider=openGNM(readFileSync(source));
  const pose=provider.performance(track,500);
  validateScene(pose.scene);
  assert.equal(pose.scene.materials.length,6);
  assert.ok(pose.regions.gums.upperTeeth.length&&pose.regions.teeth.upperTeeth.length);
  assert.ok(pose.regions.iris.leftEye.length&&pose.regions.pupil.rightEye.length);
  const middle=provider.performance(track,250);
  assert.notDeepEqual(middle.landmarks,pose.landmarks);
  assert.deepEqual(provider.performance(JSON.parse(JSON.stringify(middle.track)),250),middle);
  assert.throws(()=>provider.performance({...track,keys:[start,start]},0));
  assert.throws(()=>provider.performance({...track,sha256:"bad"},0));
  assert.throws(()=>provider.performance(track,501));
  if(python){
    const check=spawnSync(python,["-B","-c",`
import numpy as np,sys,json
from gnm.shape.gnm_numpy import GNM
model=GNM.from_custom_file(sys.argv[1])
data=json.load(sys.stdin)
for row in data:
 k=row['key']
 v=model(identity=np.pad([.1,.3],(0,251)).astype('f'),expression=np.pad(k['expression'],(0,383-len(k['expression']))).astype('f'),rotations=np.array(k['rotations'],'f').reshape(4,3),translation=np.array(k['translation'],'f'))
 expected=np.vstack([v[model.vertex_groups[i]>.5] for i in [0,14,15,11,12,8]])
 actual=np.array(row['v']).reshape(-1,3)
 err=np.max(np.abs(expected-actual))
 print(k['ms'],len(actual),err)
 assert err<1e-6
`,source],{cwd:join(dir,"google"),encoding:"utf8",input:JSON.stringify([start,end].map(key=>({key,v:provider.performance(track,key.ms).scene.meshes.flatMap(m=>m.positions)})))});
    console.log(check.stdout);assert.equal(check.status,0,check.stderr);
  }
});
test("registered estimated support is local, reversible and preserves contacts",{skip:!dir},()=>{
  const c=shapeExpressionPlanes(sculptEars(shapeLowerFace(shapeAperture(JSON.parse(readFileSync(join(dir,"fitClosed.json")))))));
  assert.deepEqual(shapeSupport(c),c);
  const before=inspectContact(c);
  for(const key of ["cheekMm","templeMm","alarMm"]){
    const candidate=shapeSupport(c,{[key]:1});
    assert.ok(candidate.support.changed>0&&candidate.support.peakMm<=1);
    assert.deepEqual(inspectContact(candidate),before);
    assert.throws(()=>shapeSupport(candidate,{[key]:1}));
    assert.throws(()=>shapeSupport(c,{[key]:Infinity}));
  }
});
