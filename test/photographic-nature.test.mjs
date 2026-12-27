import test from "node:test";
import assert from "node:assert/strict";
import {createProduction,openProduction,validateScene} from "../dist/index.js";
import {planStand,plantStand,siteFields,specimen} from "../modeling/nature/stand.mjs";
import {heightAt} from "../modeling/nature/motion.mjs";
import {mossTuft} from "../modeling/nature/moss.mjs";
import {stream} from "../modeling/nature/stand.mjs";
import {landscape,createGroundSampler} from "../modeling/nature/terrain.mjs";
import {meadowScene} from "../modeling/nature/meadow.mjs";
import {createMaster,openMaster} from "../modeling/organic/master.mjs";
import {prepare} from "../tools/offline/film-plan.mjs";
import {patch} from "../examples/realism/patch.mjs";
import {resolveReferences,releaseReferences} from "../tools/organic/review.mjs";
import {openOrganicWorkshop} from "../tools/workshop/organic.mjs";

const site={seed:961,wind:.37,extent:25,sample:(x,d)=>x<0?-.25:.85+.018*d,noise:(x,d)=>.26*Math.sin(x-d)};

test("world cells survive a clearing and a longer survey without crowding or submerged roots",()=>{
  const original=planStand(site);
  assert(original.plants.length>12);
  assert(original.rejections.flood>0&&original.rejections.competition>0);
  assert.deepEqual(siteFields(site.sample,site.noise,2,10).waterClearance,site.sample(2,10));
  assert(original.fields.slope.bins.some(n=>n>0));
  for(const a of original.plants){
    assert(a.y>0&&a.x>=0);
    for(const b of original.plants)if(a!==b)
      assert(Math.hypot(a.x-b.x,a.d-b.d)>=(a.spacing+b.spacing)/2);
  }
  const larger=planStand({...site,extent:35});
  assert.deepEqual(larger.plants.filter(p=>p.d<site.extent),original.plants);
  const first=original.plants[0];
  const cut=planStand({...site,clearingX:first.x,clearingDepth:first.d,clearingRadius:4});
  assert(cut.rejections.clearing>0);
  assert.deepEqual(cut.plants,original.plants.filter(p=>Math.hypot(p.x-first.x,p.d-first.d)>4));
  assert(planStand({...site,firShare:1}).plants.every(p=>p.type==="fir"));
  assert(planStand({...site,maturity:0}).plants.every(p=>!p.adult));
  assert.equal(planStand({...site,treeDensity:0}).plants.length,0);
  for(const p of [{detail:"preview",firShare:1},{detail:"ultra"},{wetBand:-1},{treeDensity:2}])
    assert.throws(()=>landscape(p),/controls/);
});

test("local repeated trees keep fixed contact, separate transforms, delayed gusts and UVs",async()=>{
  const scene={version:1,units:"m",up:"Y",meshes:[],materials:[],nodes:[],
    clips:[{id:"gust",loop:false,durationMs:2000,tracks:[]}]};
  const receipt=plantStand(scene,{...site,firShare:1});
  validateScene(scene);
  assert.equal(receipt.prototypes,2);
  assert(scene.nodes.length>scene.meshes.length*3);
  for(const m of scene.meshes){
    assert.equal(m.uv.length*3,m.positions.length*2);
    assert(m.normals.every(Number.isFinite));
  }
  const triangles=new Map(scene.meshes.map(m=>[m.id,m.indices.length/3]));
  assert([...triangles.values()].reduce((a,b)=>a+b)>60000);
  for(const n of scene.nodes){
    const [x,y,z]=n.transform.translation;
    assert.equal(y,site.sample(x,-z));
    const tr=scene.clips[0].tracks.find(t=>t.nodeId===n.id);
    assert.equal(tr.channel,"rotation");
    // sin(pi) leaves a ~1e-35 residual at the exact gust endpoint.
    assert(tr.keys[0].value.every((v,i)=>Math.abs(v-tr.keys.at(-1).value[i])<1e-14));
    assert.notDeepEqual(tr.keys[4].value,tr.keys[0].value);
  }
  const [wood,spray,light]=scene.clips[0].tracks;
  assert.notDeepEqual(wood.keys[4],spray.keys[4]);
  assert.notDeepEqual(spray.keys[4],light.keys[4]);
  const production=await createProduction(scene);
  const film=production.save(production.start("gust",12));
  const world={leaf:{"fir.light":.21,"fir.spray":.11}};
  const {plan,sample}=await prepare(film,world,{width:64,height:36,start:0,count:13,steps:1});
  assert.equal(plan.prototypes.length,scene.meshes.length);
  assert(plan.parts.every(p=>Number.isInteger(p.prototype)&&!p.positions));
  assert.equal(plan.prototypes[plan.parts[2].prototype].maps.leaf,.21);
  const frame=i=>sample(i).samples[0].geometry[0].matrix;
  assert.deepEqual(frame(0).slice(12,15),frame(12).slice(12,15));
  assert.notDeepEqual(frame(0),frame(12));
});

test("fine sprays break up the nearest foliage without rerolling distant trees or erasing the swell",()=>{
  const coarse=specimen("fir",0,"near",7163);
  const fine=specimen("fir",0,"near",7163,"fine");
  const largest=m=>{
    let maximum=0;
    for(let i=0;i<m.indices.length;i+=3){
      const [a,b,c]=m.indices.slice(i,i+3).map(k=>m.positions.slice(3*k,3*k+3));
      const [u,v,w]=b.map((x,j)=>x-a[j]),[x,y,z]=c.map((x,j)=>x-a[j]);
      maximum=Math.max(maximum,Math.hypot(v*z-w*y,w*x-u*z,u*y-v*x));
    }
    return maximum;
  };
  assert(largest(fine[1])<largest(coarse[1])*.4);
  for(const band of ["middle","far"])
    assert.deepEqual(specimen("spruce",1,band,16,"fine"),specimen("spruce",1,band,16));
  assert.equal(heightAt(2,6,.6,1,0,.27),0);
  assert.notEqual(heightAt(2,6,.6,1,1,.27),heightAt(2,6,.6,1,1));
  assert.notEqual(heightAt(2,6,.6,1,1,.27),0);
  for(const p of [{detail:"preview",needles:"fine"},{needles:"fake"},{moss:2},{wetRoughness:0}])
    assert.throws(()=>landscape(p),/controls/);
});

test("moss crowns emerge from the uppermost stone, bury every rim vertex and reject abrupt drops",()=>{
  const bed=createGroundSampler(.25);
  bed.add([-1,.03,1],[1,.04,1],[0,.09,-1]);
  bed.add([-1,.32,1],[1,.49,1],[0,.24,-1]);
  const survey=(x,z)=>bed.sample(x,-z,true);
  assert.equal(survey(0,0),.3225);
  const tuft=mossTuft(survey,[0,.3225,0],.12,.87,stream(71,"site"));
  assert.equal(tuft.faces.length,50);
  assert.equal(tuft.buds.length,10);
  assert(tuft.rim.every(([x,y,z])=>y<survey(x,z)));
  assert(tuft.faces[0][0][1]>.35);
  assert.equal(mossTuft((x,z)=>x>0?0:survey(x,z),[0,.3225,0],.12,.9,stream(71,"site")),undefined);
  assert.throws(()=>landscape({cushion:1,moss:0}),/controls/);
});

test("canopy edits preserve stem locations while varying the middle and distant architecture",()=>{
  const stand=canopy=>{
    const scene={meshes:[],nodes:[],materials:[],clips:[{tracks:[]}]};
    const proof=plantStand(scene,{...site,extent:108,canopy,needles:"fine"});
    return {proof,stems:scene.nodes.map(n=>[n.id,n.transform])};
  };
  const a=stand(0),b=stand(.9);
  assert.deepEqual(a.stems,b.stems);
  assert.deepEqual(a.proof.counts,b.proof.counts);
  assert(b.proof.prototypes>a.proof.prototypes);
});

test("prototype edits and copy-on-write preserve texture charts and every animated neighbour pose",async()=>{
  const asset=await patch();
  const {scene}=asset;
  const copy=structuredClone(scene.nodes[0]);
  copy.id="other";
  copy.transform.translation=[.63,0,0];
  scene.nodes.push(copy);
  asset.cut.revision=(await createProduction(scene)).revision;
  const binding={node:"sample",origin:{type:"procedural",name:"pair",restrictions:"test"},
    landmarks:[{id:"center",at:[0,0,0],copies:2,locked:false}]};
  const op={kind:"reshape",id:"center",delta:[0,0,.002],radius:.041};
  await assert.rejects(createMaster(asset,binding),/explicit/);
  for(const scope of ["prototype","placement"]){
    const initial=await createMaster(asset,{...binding,scope});
    const edit=await initial.edit(initial.revision,op);
    const reopened=await openMaster(await edit.save());
    const {film,manifest}=await reopened.bake();
    assert.equal(film,(await edit.bake()).film);
    assert.deepEqual(manifest.inheritors,scope==="placement"?["sample"]:["sample","other"]);
    const after=(await openProduction(film)).production.scene();
    const target=after.meshes.find(m=>m.id===manifest.mesh);
    assert.deepEqual(target.uv,scene.meshes[0].uv);
    assert.notDeepEqual(target.positions,scene.meshes[0].positions);
    if(scope==="placement"){
      assert.deepEqual(after.meshes[0],scene.meshes[0]);
      assert.deepEqual(after.clips[0].meshSamples[0],scene.clips[0].meshSamples[0]);
      assert.deepEqual(after.nodes[1],copy);
      assert.equal(after.clips[0].meshSamples.length,2);
    }
    const undone=await reopened.undo(reopened.revision);
    assert.equal((await undone.bake()).film,(await initial.bake()).film);
    assert.equal((await (await undone.redo(undone.revision)).bake()).film,film);
  }
});

test("flower season changes buds to seed heads while the rail, grass and hedge remain fixed",()=>{
  const field={seed:11,wind:0,detail:"production",density:.1,flowers:.18,posts:3,hedge:.1};
  const early=meadowScene({...field,bloom:0}),late=meadowScene({...field,bloom:1});
  assert(early.meshes.some(m=>m.id==="calyx"));
  assert(late.meshes.some(m=>m.id==="capsule"));
  for(const id of ["oak","hedgerow","blade","loam"]){
    const a=early.meshes.find(m=>m.id===id);
    assert(a);assert.deepEqual(a,late.meshes.find(m=>m.id===id));
  }
  assert.throws(()=>meadowScene({...field,bloom:1.01}),/controls/);
});

test("Workshop advertises environment units and refuses unsupported cross-biome edits before evaluation",async t=>{
  const scope="ecology",brief="A sheltered alpine lake.";
  const references=await resolveReferences({scope,brief});
  const host=openOrganicWorkshop({database:":memory:",scope,brief,references,allowModeling:true});
  t.after(()=>{host.close();releaseReferences(references);});
  for(const [query,name,unit] of [["clearingRadius","environment","m"],["fracture","coast","strength"],["bloom","meadow","fraction"]]){
    const discovery=await host.call("discover",{query});
    const builder=discovery.builders.find(b=>b.id===name);
    assert.equal(builder.params[query].unit,unit);
    assert.deepEqual(builder.params.detail.enum,["preview","production"]);
  }
  const [env]=(await host.call("discover",{query:"wetRoughness"})).builders;
  for(const id of ["moss","needles","haze","sky","ripple","wetRoughness","canopy","cushion"])assert(env.params[id]);
  const operation={id:"trees",builder:"environment",base:0,request:"first"};
  await assert.rejects(host.call("create",{...operation,params:{fracture:.7}}),/Unknown/);
  await assert.rejects(host.call("create",{...operation,params:{treeDensity:4}}),/Invalid/);
  await assert.rejects(host.call("create",{...operation,params:{detail:"preview",firShare:.3}}),/controls/);
  const meadow={id:"hedge",builder:"meadow",base:0,request:"field",
    params:{detail:"production",wind:0,density:.1,flowers:.18,posts:2,hedge:.15,bloom:0}};
  const initial=await host.call("create",meadow);
  assert(initial.proof.components.includes("calyx"));
  const edit={id:meadow.id,base:1,request:"autumn",params:{bloom:1,warmth:.2}};
  const next=await host.call("parameters",edit);
  assert(next.proof.components.includes("capsule"));
  assert.notEqual(initial.proof.filmSha256,next.proof.filmSha256);
  assert.deepEqual(await host.call("parameters",edit),next);
  const bake=await host.bake(meadow.id,2);
  assert.equal(JSON.parse(bake.world).world.grade.warmth,.2);
  assert.deepEqual(bake.receipt,next);
});
