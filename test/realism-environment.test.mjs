import {test} from "node:test";
import assert from "node:assert/strict";
import {createProduction,openProduction} from "../dist/index.js";
import {inspectTopology} from "../dist/geometry.js";
import {gust,heightAt} from "../modeling/nature/motion.mjs";
import {coast} from "../examples/realism/coast.mjs";
import {landscape} from "../examples/realism/landscape.mjs";
import {environment} from "../examples/realism/environment.mjs";

test("an alpine basin reopens with a travelling camera and moving water above fixed terrain",async()=>{
  const {scene,cut,world}=await environment();
  assert.equal(scene.nodes.length,scene.materials.length);
  assert.ok(scene.meshes.reduce((sum,m)=>sum+m.indices.length/3,0)<400000);
  for(const id of ["wet-gneiss","granite","uplands","shale"]) {
    const mesh=scene.meshes.find(m=>m.id===id);
    assert.equal(mesh.normals.length,mesh.positions.length);
    assert.ok(mesh.normals.every(Number.isFinite));
    assert.equal(mesh.uv.length,mesh.positions.length/3*2);
    if(id!=="uplands"){
      for(let i=0;i<mesh.indices.length;i+=3){
        const [a,b,c]=mesh.indices.slice(i,i+3).map(x=>2*x),uv=mesh.uv;
        const area=(uv[b]-uv[a])*(uv[c+1]-uv[a+1])-(uv[c]-uv[a])*(uv[b+1]-uv[a+1]);
        assert.notEqual(Math.abs(area),0,"Collapsed stone chart "+id+" face "+i/3);
      }
    }
    assert.ok(scene.materials.find(m=>m.id===id).baseColorPng.length>4096);
  }
  const water=scene.meshes.find(m=>m.id==="glacial-water");
  const top=inspectTopology(water);
  assert.equal(top.boundaryEdges+top.nonManifoldEdges+top.inconsistentEdges+top.degenerateFaces,0);
  assert.ok(water.normals.some((v,i)=>i%3===1&&v<.99999&&v>.98));
  for(let i=0;i<water.normals.length;i+=3) {
    assert.ok(Math.abs(Math.hypot(...water.normals.slice(i,i+3))-1)<1e-6);
  }
  assert.ok(scene.materials.find(m=>m.id==="wet-gneiss").roughness <
    scene.materials.find(m=>m.id==="granite").roughness);
  assert.ok(world.haze>0 && world.sunPitch>0);
  const source=await createProduction(scene);
  const reopened=await openProduction(source.save(cut));
  const film=reopened.production.compile(reopened.cut);
  assert.equal(film.frames,24);
  assert.deepEqual(film.sample(9).pose,source.compile(cut).sample(9).pose);
  const start=film.sample(0),end=film.sample(film.frames-1);
  assert.notDeepEqual(start.camera,end.camera);
  for(const [i,node] of scene.nodes.entries()){
    const a=start.pose.nodes[i].worldMatrix,b=end.pose.nodes[i].worldMatrix;
    assert.deepEqual(a,b);
  }
  assert.equal(scene.materials.find(m=>m.id==="glacial-water").transmission,1);
  assert.ok(world.absorption["glacial-water"][0]>world.absorption["glacial-water"][1]);
  const caches=scene.clips[0].meshSamples;
  for(const {meshId,positions} of caches){
    const rest=positions[0],moving=positions[positions.length>>1];
    assert.notDeepEqual(rest,moving);
    if(meshId==="glacial-water"){
      assert.ok(rest.every((v,k)=>k%3===1||v===moving[k]));
    } else {
      assert.deepEqual(rest,positions.at(-1));
      if(meshId==="sedge")assert.ok(rest.every((v,k)=>k%9>=6||v===moving[k]));
    }
  }
});

test("wind harmonics recover in still air and die at the contact line",()=>{
  for(const t of [.17,.64,1.7]){
    assert.equal(heightAt(8,12,t,0,1),0);
    assert.equal(heightAt(8,12,t,1,0),0);
    assert.notEqual(heightAt(8,12,t,1,1),heightAt(8,12,t+.1,1,1));
    assert.equal(heightAt(8,12,t,1,1),heightAt(8,12,t,1,1));
    assert.notEqual(gust(8,12,t),gust(8.1,12,t));
  }
  for(const invalid of [{wind:-1},{snowLine:5},{seed:Infinity},{peaks:[[1,2,3,4,0]]}])
    assert.throws(()=>landscape(invalid),/Invalid landscape/);
});

test("a second basin uses rocky bluffs, a fixed-camera gust and no conifer populations",async()=>{
  const {scene,cut}=await coast({view:"gust"});
  assert.ok(!scene.nodes.some(n=>["bark","spruce","larch","windward"].includes(n.id)));
  const [a,b]=cut.shots[0].keys;
  assert.deepEqual(a.aim,b.aim);
  assert.deepEqual(a.distance,b.distance);
  assert.equal(scene.clips[0].tracks.length,0);
  assert.ok(scene.clips[0].meshSamples.length>=2);
});
