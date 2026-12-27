import assert from "node:assert/strict";
import test from "node:test";
import {planStand,plantStand,siteFields,specimen} from "../modeling/nature/stand.mjs";
import {validateScene} from "../dist/index.js";
import {meadowScene} from "../modeling/nature/meadow.mjs";
import {landscape} from "../modeling/nature/terrain.mjs";

const site={seed:382,sample:(x,d)=>1.6+x*.11+Math.sin(d*.23),noise:(x,d)=>Math.cos(x*.5+d)*.34,wind:.57,succession:.97,treeDensity:1.26};
const byId=ps=>[...ps].sort((a,b)=>a.id.localeCompare(b.id));
test("succession tiles commute under border competition, disturbance and world growth",()=>{
  const tile=bounds=>planStand({...site,tile:bounds}).plants;
  const both=tile([-12,14,12,48]),east=tile([0,14,12,48]),west=tile([-12,14,0,48]);
  assert(both.length>35);
  assert.equal(both.length,east.length+west.length);
  assert.deepEqual(byId([...east,...west]),byId(both));
  assert.deepEqual(byId(tile([-24,5,24,57]).filter(p=>p.x>=-12&&p.x<12&&p.d>=14&&p.d<48)),byId(both));
  const cut=planStand({...site,tile:[-12,14,12,48],clearingRadius:7,clearingDepth:33});
  assert(cut.rejections.clearing>0);
  assert.deepEqual(cut.plants,both.filter(p=>Math.hypot(p.x,p.d-33)>7));
  assert(both.some(p=>p.adult)&&both.some(p=>!p.adult));
  for(const a of both){
    assert(a.y>0&&a.x>=-12&&a.x<12);
    for(const b of both)if(a!==b)
      assert(Math.hypot(a.x-b.x,a.d-b.d)>=(a.spacing+b.spacing)/2);
  }
  const bare={...site,treeDensity:0,tile:[-10,2,10,40]};
  assert.equal(planStand(bare).plants.length,0);
});

import {bedding,coast} from "../examples/realism/coast.mjs";
import {growthAxis,habitat} from "../modeling/nature/habitat.mjs";
import {stream} from "../modeling/nature/stand.mjs";

test("site maps and layered growth stay attached on wind reversal",()=>{
  const observation=siteFields(site.sample,site.noise,1,8);
  const fields=habitat(observation,site.noise,1,8);
  assert(fields.sunlight>0&&fields.soilDepth>0&&fields.moisture>0);
  assert.equal(habitat(observation,site.noise,1,8,observation.elevation+.1).soilDepth,0);
  const leader=growthAxis(site.seed,"fir",2,.9,stream);
  const arm=leader.branch(.57,1,7);
  assert.deepEqual(leader.core(arm.attach),arm.origin);
  assert.equal(arm.parent,"leader");
  const fire=specimen("fir",2,"middle",33,"fine",.88,1,true);
  assert.equal(fire.length,1);
  assert(fire[0].id.endsWith(".wood"));
  const build=wind=>{
    const scene={version:1,units:"m",up:"Y",meshes:[],materials:[],nodes:[],clips:[{id:"gust",loop:false,durationMs:2000,tracks:[]}]};
    const {fields}=plantStand(scene,{...site,tile:[-2,15,4,23],wind,firShare:1});
    validateScene(scene);
    assert(fields.moisture.max>0&&fields.soilDepth.max>0);
    return scene;
  };
  const east=build(1),west=build(-1);
  assert.deepEqual(east.nodes,west.nodes);
  assert(east.clips[0].tracks.length>=3);
  assert.notDeepEqual(east.clips[0].tracks,west.clips[0].tracks);
  for(const track of east.clips[0].tracks){
    const root=track.nodeId.slice(0,track.nodeId.lastIndexOf("."));
    const stem=east.clips[0].tracks.find(t=>t.nodeId===root+".wood");
    assert.deepEqual(track.keys,stem.keys);
  }
  assert.throws(()=>landscape({detail:"preview",succession:1}),/controls/);
  assert.throws(()=>planStand({...site,tile:[0,0,NaN,7]}),/tile/);
});

test("flowering cohorts change stalks, petal outlines and blade posture without touching the fence",()=>{
  const controls={botanicalDetail:"fine",seed:371,detail:"production",posts:2,density:.1,flowers:.55,hedge:.06,wind:0};
  const source=meadowScene(controls),revised=meadowScene({...controls,phenology:.98});
  const mesh=(s,id)=>s.meshes.find(m=>m.id===id);
  validateScene(revised);
  for(const id of ["oak","loam","hedgerow"])assert.deepEqual(mesh(source,id),mesh(revised,id));
  for(const id of ["poppy","blade","stems"]){
    assert(mesh(revised,id));
    assert.notDeepEqual(mesh(source,id),mesh(revised,id));
  }
  assert.throws(()=>meadowScene({phenology:1.01}),/controls/);
});

test("tilted mineral beds vary coherently with position and enforce production-only inputs",async()=>{
  const evalAt=x=>bedding(x,.47,-9,1);
  const a=evalAt(7),b=evalAt(7.001),c=evalAt(18);
  assert(Math.abs(a.depth-b.depth)<.001&&Math.abs(a.strike-b.strike)<.001);
  assert(Math.abs(a.depth-c.depth)>1);
  assert.notEqual(a.offset,c.offset);
  await assert.rejects(coast({detail:"preview",strata:.89}),/controls/);
  await assert.rejects(coast({strata:-1}),/controls/);
});


test("detailed conifer has continuous fluted roots, individually thin sprays and bounded prototype size",()=>{
  for(const type of ["fir","spruce"]){
    const build=detail=>specimen(type,1,"near",7163,"fine",.96,.92,false,detail);
    const old=build(0),tree=build(.95);
    const [wood]=tree;
    const ringCount=32,collar=wood.indices.slice(0,ringCount*6*5);
    assert.equal(new Set(collar).size,ringCount*6);
    const peak=Math.max(...collar);
    assert.equal(peak+1,ringCount*6);
    for(const i of collar){
      const [x,y,z]=wood.positions.slice(i*3,i*3+3);
      assert(Math.hypot(x,z)<.049&&y<=.032);
    }
    const measure=([wood,...leaves])=>{
      const faces=[];
      let area=0;
      for(const {positions:p,indices:t} of leaves)for(let i=0;i<t.length;i+=3){
        const [a,b,c]=t.slice(i,i+3).map(k=>p.slice(k*3,k*3+3));
        const [u,v,w]=b.map((n,k)=>n-a[k]),[x,y,z]=c.map((n,k)=>n-a[k]);
        const measure=Math.hypot(v*z-w*y,w*x-u*z,u*y-v*x)/2;
        assert(measure>0);
        faces.push(measure);
        area+=Math.abs(u*y-v*x)/2;
      }
      return {area,q99:faces.sort((a,b)=>a-b)[Math.floor(.99*faces.length)]};
    };
    const before=measure(old),after=measure(tree);
    assert(after.q99<before.q99*.45);
    assert(after.area>before.area*.31&&after.area<before.area*.81);
    assert(tree.reduce((sum,m)=>sum+(m.positions.length+m.indices.length)/3,0)<180000);
  }
  assert.throws(()=>landscape({branchDetail:1.2}),/controls/);
});


test("detailed canopy uses cheaper middle and distant tiers while retaining all stems",()=>{
  const controls={...site,tile:[-4,29,4,106],canopy:.9,needles:"fine"};
  function build(branchDetail){
    const scene={nodes:[],meshes:[],materials:[],clips:[{tracks:[]}]};
    plantStand(scene,{...controls,branchDetail});
    return scene;
  }
  const reference=build(0),optimized=build(1);
  assert.deepEqual(optimized.nodes,reference.nodes);
  const total=(scene,level)=>scene.meshes.filter(m=>m.id.split(".")[2]===level)
    .reduce((sum,m)=>sum+m.indices.length/3,0);
  for(const band of ["middle","far"]){
    assert(total(optimized,band)>0);
    assert(total(optimized,band)<total(reference,band)*.72);
  }
});
