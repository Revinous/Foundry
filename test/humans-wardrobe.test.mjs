import {test} from "node:test";
import assert from "node:assert/strict";
import {DirectionalLight,HemisphereLight,PerspectiveCamera,Group} from "three";
import {buildCharacter} from "../modeling/character/index.mjs";
import {createStrands} from "../modeling/character/strands.mjs";
import {dressPortrait} from "../modeling/character/wardrobe.mjs";

test("strand shader follows scene lighting, parent transforms, targets, color and intensity",()=>{
  const c=buildCharacter({detail:"preview",seed:30});
  const h=createStrands(c,{count:5000});
  const low=createStrands(c,{count:130});
  const a=h.mesh.geometry.attributes;
  for(const field of ["habit","variation","follicle"]){
    const b=low.mesh.geometry.attributes[field].array;
    assert.deepEqual(a[field].array.slice(0,b.length),b);
  }
  const habits=a.habit.array;
  assert.ok(habits.some((x,i)=>i%2&&x>.25));
  assert.ok(habits.some((x,i)=>i%2&&x<.04));
  const camera=new PerspectiveCamera(),parent=new Group();
  const key=new DirectionalLight(0xff0000,Math.PI),rim=new DirectionalLight(0xffffff,.5);
  const fill=new HemisphereLight(0xff0000,0x0000ff,Math.PI);
  key.position.set(1,0,0);key.target.position.set(-1,0,0);
  parent.add(key,key.target);
  const u=h.mesh.material.uniforms;
  const update=()=>h.update(camera,720,800,key,rim,fill);
  update();
  assert.deepEqual(u.keyDir.value.toArray(),[1,0,0]);
  assert.deepEqual(u.keyColor.value.toArray(),[1,0,0]);
  assert.deepEqual(u.skyColor.value.toArray(),[1,0,0]);
  assert.deepEqual(u.groundColor.value.toArray(),[0,0,1]);
  parent.rotation.y=Math.PI/2;rim.visible=false;key.intensity=0;
  update();
  assert.ok(u.keyDir.value.z<-.999999);
  assert.equal(u.rimColor.value.length(),0);
  assert.equal(u.keyColor.value.length(),0);
  assert.throws(()=>h.update(camera,720,800,key));
  low.dispose();h.dispose();
});
for(const variant of ["amber","cedar"])test(variant+" sweater carries seams through motion with conservative neck clearance",()=>{
  const c=buildCharacter({detail:"preview",variant,seed:819,knitDepth:.84,clothEase:.46,
    knitResponse:.7,portraitAnatomy:1,jewelry:true});
  const wool=c.scene.meshes.find(m=>m.id==="wool");
  const rest=wool.positions,indices=wool.indices;
  const pose=c.scene.clips[0].meshSamples.find(t=>t.meshId==="wool");
  const frame=pose.positions[1],face=c.scene.meshes.find(m=>m.id==="face").positions;
  const clone=structuredClone(c);
  const r=dressPortrait(c);
  assert.deepEqual(r,dressPortrait(clone));
  assert.deepEqual(wool.positions,clone.scene.meshes.find(m=>m.id==="wool").positions);
  assert.equal(wool.indices,indices);
  assert.notDeepEqual(wool.positions,rest);
  assert.equal(c.scene.meshes.find(m=>m.id==="face").positions,face);
  assert.ok(r.minimumVertexClearanceMm>0);
  assert.ok(["welt","knit","brass","wool"].every(id=>r.surfaces.includes(id)));
  assert.deepEqual(wool.positions,pose.positions[0]);
  for(let i=0;i<rest.length;i++)
    assert.ok(Math.abs(wool.positions[i]-rest[i]-(pose.positions[1][i]-frame[i]))<1e-12);
  pose.positions[0][2]=NaN;
  const saved=wool.positions;
  assert.throws(()=>dressPortrait(c),/Invalid cloth pose/);
  assert.equal(wool.positions,saved);
});
