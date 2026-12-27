import assert from "node:assert/strict";
import test from "node:test";
import { createProduction, openProduction } from "../dist/index.js";
import { humanoid } from "../examples/realism/humanoid.mjs";
import { BufferGeometry, Float32BufferAttribute, Mesh, Raycaster, Vector3 } from "three";

test("portrait retains a closed outward scattering shell, metric scale and bound finish roles",async()=>{
  const {scene,world}=await humanoid();
  const surfaces=["face","locks"].map(id=>{
    const mesh=scene.meshes.find(m=>m.id===id);
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(mesh.positions,3));
    geometry.setIndex(mesh.indices);
    const piece=new Mesh(geometry);
    piece.name=id;
    return piece;
  });
  // Probe the two temples and forehead from the front. The initial generic
  // scalp exposed the head through the hair above the right eyebrow.
  for(const x of [-.049,-.03,0,.03,.049]){
    for(const [y,name] of [[.078,"locks"],[.028,"face"]]){
      const ray=new Raycaster(new Vector3(x,y,.25), new Vector3(0,0,-1));
      assert.equal(ray.intersectObjects(surfaces)[0]?.object.name,name,`${x},${y}`);
    }
  }
  for(const piece of surfaces){
    piece.material.dispose();
    piece.geometry.dispose();
  }
  const materials=new Set(scene.materials.map(material=>material.id));
  const roles=[...world.hair,...world.fabric,...Object.keys(world.skin)];
  assert.equal(new Set(roles).size,roles.length);
  for(const id of roles)assert(materials.has(id));
  for(const mesh of scene.meshes) {
    const {positions:p,indices,normals}=mesh;
    for(let i=0;i<normals.length;i+=3){
      assert(Math.abs(Math.hypot(normals[i],normals[i+1],normals[i+2])-1)<.0001,mesh.id);
    }
    if(!Object.hasOwn(world.skin,mesh.id))continue;
    const edges=new Set();
    let sixVolume=0;
    for(let t=0;t<indices.length;t+=3){
      const [a,b,c]=indices.slice(t,t+3);
      for(const [u,v] of [[a,b],[b,c],[c,a]]){
        const edge=u+","+v;
        assert(!edges.has(edge));
        edges.add(edge);
      }
      const [x,y,z]=p.slice(a*3,a*3+3);
      const [j,k,l]=p.slice(b*3,b*3+3);
      const [m,n,o]=p.slice(c*3,c*3+3);
      sixVolume+=x*(k*o-l*n)+y*(l*m-j*o)+z*(j*n-k*m);
    }
    for(const key of edges){
      const [a,b]=key.split(",");
      assert(edges.has(b+","+a),"unpaired shell edge "+key);
    }
    assert(sixVolume>0,"inward shell");
    const ys=p.filter((x,i)=>i%3===1);
    assert(Math.abs(Math.max(...ys)-Math.min(...ys)-.220)<1e-7);
  }
});

test("editable portrait preserves coordinated blink, head turn and breathing on reopen",async()=>{
  const {scene,cut}=await humanoid({blinkMs:1000});
  const production=await createProduction(scene);
  const archival=production.save(cut);
  const copy=await openProduction(archival);
  const timeline=copy.production.compile(copy.cut);
  assert.equal(timeline.frames,24);
  assert.equal(timeline.fps,12);
  assert.equal(copy.production.save(copy.cut),archival);
  const [first,middle,end]=[0,12,23].map(i=>timeline.sample(i).pose);
  const index=id=>scene.nodes.findIndex(node=>node.id===id);
  assert.notDeepEqual(first.nodes[index("head")].local.rotation,end.nodes[index("head")].local.rotation);
  assert(middle.nodes[index("bust")].local.translation[1]>.002);
  for(const id of ["lid","lower","lash"]){
    const samples=pose=>pose.meshSamples.find(row=>row.meshId===id).positions;
    assert.notDeepEqual(samples(first),samples(middle));
    assert.deepEqual(samples(first),samples(end));
  }
  const lid=(pose,id)=>pose.meshSamples.find(row=>row.meshId===id).positions;
  // The refined 44 × 17 lid strips start and end on the lash margin.
  const gap=pose=>lid(pose,"lid")[22*3+1]-lid(pose,"lower")[(17*45+22)*3+1];
  assert(gap(first)>.008);
  assert(gap(middle)<0 && gap(middle)>-.0002);
  await assert.rejects(humanoid({blinkMs:1999}),/controls/);
});
