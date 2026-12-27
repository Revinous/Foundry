import {test} from "node:test";
import assert from "node:assert/strict";
import {createProduction, openProduction, validateScene} from "../dist/index.js";
import {meadowGround,meadowScene,meadowSurvey} from "../modeling/nature/meadow.mjs";
import {meadow} from "../examples/realism/meadow.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";
import {BufferGeometry,Float32BufferAttribute,Mesh,Raycaster,Vector3} from "three";

test("meadow bakes a continuous wind cycle above fixed roots, with stationary weathered fence",async()=>{
  const {scene,cut,world}=await meadow({density:.22,flowers:.35,seed:27});
  validateWorld(scene,world);
  verifyRootContacts(scene);
  assert(!world.water);
  assert(scene.materials.find(m=>m.id==="oak").baseColorPng.length>500);
  const rows=scene.clips[0].meshSamples;
  assert(rows.every(r=>!["loam","oak","cracks","oxide","grove","shade"].includes(r.meshId)));
  let anchors=0;
  for(const id of ["blade","stems","ear","poppy","daisy"]){
    const {positions:p}=rows.find(r=>r.meshId===id);
    assert.deepEqual(p[0],p.at(-1),"loop "+id);
    let dx=0;
    for(let i=0;i<p[0].length;i+=3){
      const [x,y,z]=p[0].slice(i,i+3);
      dx=Math.max(dx,Math.abs(p[3][i]-x));
      if(y<=meadowGround(x,z,27)){
        ++anchors;
        for(const sample of p)assert.deepEqual(sample.slice(i,i+3),[x,y,z]);
      }
    }
    assert(dx>.003,"expected moving "+id);
  }
  assert(anchors>1000);
  const production=await createProduction(scene);
  const copy=await openProduction(production.save(cut));
  const film=copy.production.compile(copy.cut);
  assert.equal(film.frames,24);
  assert.equal(film.fps,12);
  assert.notDeepEqual(film.sample(0).camera,film.sample(23).camera);
  assert.deepEqual(film.sample(9).pose.meshSamples,production.compile(cut).sample(9).pose.meshSamples);
});

// Check against the actual tessellated bank. The analytical terrain field
// alone would miss interpolation errors on sparse distant triangles.
function verifyRootContacts(scene){
  const loam=scene.meshes.find(m=>m.id==="loam");
  const bark=scene.meshes.find(m=>m.id==="bark");
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(loam.positions,3));
  geometry.setIndex(loam.indices);
  const field=new Mesh(geometry);
  let trunks=0;
  // Each five-sided bark spindle has two connected rings of five vertices.
  for(let i=0;i<bark.positions.length;i+=30){
    const centroid=offset=>{
      const p=new Vector3();
      for(let k=0;k<5;k++)p.add(new Vector3().fromArray(bark.positions,i+offset+k*3));
      return p.multiplyScalar(.2);
    };
    const a=centroid(0),b=centroid(15),delta=b.clone().sub(a);
    if(delta.y<=2)continue;
    const ray=new Raycaster(b,delta.clone().negate().normalize(),0,delta.length());
    assert(ray.intersectObject(field).length>0,"unsupported tree near "+a.toArray().join(","));
    trunks++;
  }
  assert.equal(trunks,9);
  field.material.dispose();
  geometry.dispose();
}

test("calm air, bloom count and seed are independent controls",()=>{
  const control={seed:914,density:.14,flowers:0,wind:0,posts:4};
  const first=validateScene(meadowScene(control)), second=meadowScene(control);
  assert(!first.clips[0].meshSamples);
  assert(!first.meshes.some(m=>m.id==="poppy"));
  assert.deepEqual(first,second);
  const changed=meadowScene({...control,seed:915});
  assert.notDeepEqual(first.meshes[0].positions,changed.meshes[0].positions);
  assert.throws(()=>meadowScene({...control,wind:NaN}),/controls/);
});

test("rails stay above the ground and inside every post along the rising grade",()=>{
  verifyRootContacts(meadowScene({density:.1,flowers:0,wind:0}));
  for(const seed of [27,371,833]){
    const ground=(x,z)=>meadowGround(x,z,seed);
    for(let i=0;i<35;i++){
      const base=ground(-1.19+i*.36+.073*Math.sin(i*.7),-2.35-i*2.31);
      const low=meadowSurvey(i,ground)+.374,high=low+.401*1.32;
      assert(low-.068>base);
      assert(high+.068<base+1.16);
    }
  }
});
