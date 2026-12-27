import {test} from "node:test";
import assert from "node:assert/strict";
import {patch} from "../examples/realism/patch.mjs";
import {validateWorld,prepare} from "../tools/offline/film-plan.mjs";
import {createProduction} from "../dist/index.js";

test("deforming swatch retains independent UV data channels and rejects invalid scale and optics",async()=>{
  const {scene,world,cut}=await patch();
  world.relief.wet.tiles=[2,4];
  const film=await createProduction(scene);
  const {plan,sample}=await prepare(film.save(cut),world,{width:320,height:180,start:0,count:6,steps:1});
  const p=plan.parts[0];
  assert.deepEqual(p.maps.relief,world.relief.wet);
  assert.deepEqual(p.maps.roughnessMap,world.roughnessMap.wet);
  assert.deepEqual(p.maps.pigment,world.pigment.wet);
  assert.notDeepEqual(sample(3).samples[0].geometry[0].positions,p.positions);
  for(const tiles of [[],[1],[0,1],[2,Infinity],[null,3],"path"]){
    assert.throws(()=>validateWorld(scene,{...world,relief:{wet:{...world.relief.wet,tiles}}}),/UV-bound/);
  }
  assert.throws(()=>validateWorld(scene,{...world,water:["wet"]}),/Incompatible/);
  assert.throws(()=>validateWorld(scene,{...world,absorption:{wet:[1,1,1]}}),/absorption/);
  assert.throws(()=>validateWorld(scene,{...world,pigment:{missing:world.pigment.wet}}),/Unbound/);
  delete scene.meshes[0].uv;
  assert.throws(()=>validateWorld(scene,world),/UV-bound/);
});
