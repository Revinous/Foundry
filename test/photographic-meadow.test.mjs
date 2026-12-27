import {test} from "node:test";
import assert from "node:assert/strict";
import {meadowScene} from "../modeling/nature/meadow.mjs";
import {meadow} from "../examples/realism/meadow.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";

const base={seed:371,detail:"production",posts:3,density:.1,flowers:.25,wind:0,hedge:.06};
const revision={branching:.9,petalFold:.9,patchiness:.72,fenceSetback:.22};
const mesh=(scene,id)=>scene.meshes.find(m=>m.id===id);

test("twig fans, folded flowers, grass patches and fitted rails have independent local controls",()=>{
  const first=meadowScene(base);
  const revised=meadowScene({...base,...revision});
  assert.deepEqual(mesh(first,"loam"),mesh(revised,"loam"));
  const cases={branching:["grove","shade","bark"],fenceSetback:["oak","oxide","cracks"],
    patchiness:["hay","grain","grass","reed"],petalFold:["poppy","daisy","stems","leaves"]};
  for(const [name,ids] of Object.entries(cases)){
    const isolated=meadowScene({...base,[name]:revision[name]});
    for(const id of Object.values(cases).flat()){
      if(ids.includes(id)){
        assert.deepEqual(mesh(isolated,id),mesh(revised,id),id);
        assert.notDeepEqual(mesh(first,id),mesh(isolated,id),id);
      }else assert.deepEqual(mesh(first,id),mesh(isolated,id),name+" affects "+id);
    }
  }
  assert.ok(mesh(revised,"bark").indices.length>mesh(first,"bark").indices.length);
  assert.ok(mesh(revised,"poppy").indices.length>mesh(first,"poppy").indices.length);
  for(const [name,value] of Object.entries({branching:-.1,petalFold:1.1,patchiness:Infinity,fenceSetback:1.6})){
    assert.throws(()=>meadowScene({...base,[name]:value}),/controls/);
    assert.throws(()=>meadowScene({...base,[name]:.5,detail:"preview"}),/preview/);
  }
});

test("both ends of fitted rails sit inside corresponding post axes and the lens retains metric focus",async()=>{
  const {scene,world,cut}=await meadow({...base,...revision,wind:.75,apertureMM:3.2,focusDistance:1.96});
  validateWorld(scene,world);
  const timber=mesh(scene,"oak").positions;
  // Eight 15-interval longitudinal strips, then the two cap fans. Measure
  // the actual mesh centres in metres instead of recomputing the survey.
  let vertex=0;
  function beam(strips){
    vertex+=8*16*(strips+1);
    return [0,1].map(()=>{
      const center=timber.slice(3*vertex,3*vertex+3);
      vertex+=1+8*strips;
      return center;
    });
  }
  const posts=[beam(5)];
  for(let i=1;i<base.posts;i++){
    posts.push(beam(5));
    for(let j=0;j<2;j++){
      const rail=beam(2);
      for(const side of [0,1]){
        const [x,y,z]=rail[side], [a,b]=posts[i-1+side];
        const t=(y-a[1])/(b[1]-a[1]);
        assert.ok(t>0&&t<1);
        const dx=x-a[0]-(b[0]-a[0])*t,dz=z-a[2]-(b[2]-a[2])*t;
        assert.ok(Math.hypot(dx,dz)<.012);
      }
    }
  }
  assert.equal(vertex*3,timber.length);
  assert.equal(scene.clips[0].meshSamples.some(m=>["oak","oxide","cracks"].includes(m.meshId)),false);
  const {keys,look}=cut.shots[0];
  for(const [i,lens] of look.entries()){
    const radius=1.96/(lens.focus+keys[i].distance);
    assert.ok(Math.abs(lens.aperture*radius-.0032)<1e-8);
  }
  await assert.rejects(meadow({apertureMM:-1}),/aperture/);
});

test("fine botanical mode keeps survey geometry, varies flower directions and closes the wind loop",async()=>{
  const settings={...base,...revision,flowers:.4,wind:1.2};
  const standard=meadowScene(settings);
  const {scene,world}=await meadow({...settings,botanicalDetail:"fine"});
  validateWorld(scene,world);
  for(const name of ["loam","oak","cracks","oxide","hedgerow"])
    assert.deepEqual(mesh(scene,name),mesh(standard,name),name);
  assert.ok(mesh(scene,"hedgeTips").positions.length>150);
  assert.notEqual(world.leaf.poppy,world.leaf.vermilion);
  assert.ok(world.leaf.calyx>0&&world.leaf.hedgeTips>0);
  assert.notDeepEqual(mesh(scene,"blade").positions,mesh(standard,"blade").positions);
  const rows=scene.clips[0].meshSamples;
  let forward=0,backward=0,anchored=0,crosswind=0;
  for(const name of ["blade","stems","reed","poppy","calyx"]){
    const {positions}=rows.find(r=>r.meshId===name);
    const first=positions[0],later=positions[3];
    assert.deepEqual(first,positions.at(-1),name);
    for(let i=0;i<first.length;i+=3){
      if(name==="blade"&&first[i+1]<.001){
        if(first[i]===later[i]&&first[i+2]===later[i+2])anchored++;
      }
      if(name==="blade"&&Math.abs(later[i+2]-first[i+2]-.23*(later[i]-first[i]))>.0008)crosswind++;
    }
    if(name==="stems"){
      // Each flower adds two 5-sided neck segments after 4-sided stems.
      // The last pair of rings gives the oriented terminal stem axis.
      const rest=mesh(meadowScene({...settings,botanicalDetail:"fine",wind:0}),"stems").positions;
      for(let i=0;i<rest.length;){
        const near=rest[i+2]>-3.4;
        i+=(4+(near?Math.round(revision.petalFold*5):0))*8*3+10*3;
        let z=0;
        for(let k=0;k<5;k++)z+=rest[i+17+k*3]-rest[i+2+k*3];
        if(z>0)forward++;
        if(z<0)backward++;
        i+=10*3;
        assert.ok(i<=rest.length);
      }
    }
  }
  assert.ok(forward>0&&backward>0&&anchored>0&&crosswind>0);
  assert.throws(()=>meadowScene({...settings,botanicalDetail:"unknown"}),/controls/);
  assert.throws(()=>meadowScene({detail:"preview",botanicalDetail:"fine"}),/preview/);
});
