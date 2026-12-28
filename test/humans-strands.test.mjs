import {test} from "node:test";
import assert from "node:assert/strict";
import {Group, PerspectiveCamera} from "three";
import {buildCharacter} from "../modeling/character/index.mjs";
import {createStrands} from "../modeling/character/strands.mjs";

for(const variant of ["amber","cedar"])test(variant+" binds seeded GPU ribbons to the scalp and releases resources",()=>{
  const character=buildCharacter({variant,detail:"preview",fiberResponse:.85});
  const cap=character.scene.meshes.find(m=>m.id==="locks");
  const h=createStrands(character),few=createStrands(character,{count:256});
  assert.deepEqual(h.bindings.slice(0,256),few.bindings);
  const {geometry,material}=h.mesh;
  assert.equal(geometry.instanceCount,24000);
  assert.equal(material.depthTest,true);
  assert.equal(material.depthWrite,false);
  assert.equal(material.forceSinglePass,true);
  const root=geometry.getAttribute("follicle").array;
  assert.deepEqual(root.slice(0,768),few.mesh.geometry.getAttribute("follicle").array);
  const checkRoots=()=>h.bindings.forEach(({offset,b,c},i)=>{
    assert.ok(b>=0&&c>=0&&b+c<=1);
    for(let k=0;k<3;k++){
      const at=j=>cap.positions[3*cap.indices[offset+j]+k];
      const x=(1-b-c)*at(0)+b*at(1)+c*at(2);
      assert.ok(Math.abs(root[3*i+k]-x)<1e-8);
    }
  });
  checkRoots();
  const before=root[0];
  for(let i=0;i<cap.positions.length;i+=3)cap.positions[i]+=.001;
  h.rebind(character);
  checkRoots();
  assert.ok(Math.abs(root[0]-before-.001)<1e-8);
  cap.indices.reverse();
  assert.throws(()=>h.rebind(character),/topology/);
  const camera=new PerspectiveCamera();
  h.update(camera,1024,768);
  assert.deepEqual(material.uniforms.pixels.value.toArray(),[1024,768]);
  assert.throws(()=>h.update(camera,0,0));
  new Group().add(h.mesh);
  let events=0;
  for(const resource of [material,geometry])resource.addEventListener("dispose",()=>++events);
  few.dispose();h.dispose();h.dispose();
  assert.equal(events,2);assert.equal(h.mesh.parent,null);
});
