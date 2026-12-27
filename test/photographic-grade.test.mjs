import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {openOrganicWorkshop} from "../tools/workshop/organic.mjs";
import {resolveReferences,releaseReferences} from "../tools/organic/review.mjs";
import {prepare,validateWorld} from "../tools/offline/film-plan.mjs";
import {patch} from "../examples/realism/patch.mjs";
import {createProduction} from "../dist/index.js";
import {inspectTake,sha} from "../tools/organic/evidence.mjs";

test("a Workshop portrait grade changes the world alone, reopens and refuses stale or invalid changes",async t=>{
  const root=await mkdtemp(join(tmpdir(),"foundry-grade-"));
  const scope="grade", brief="Warm the portrait without changing the gaze.";
  const references=await resolveReferences({scope,brief});
  const options={scope,brief,references,database:join(root,"grade.db")};
  const host=openOrganicWorkshop({...options,allowModeling:true});
  t.after(async()=>{
    releaseReferences(references);
    await rm(root,{recursive:true,force:true});
  });
  const id="amber";
  let current;
  try{
    const spec=await host.call("discover",{query:"rolloff"});
    for(const id of ["environment","meadow","coast","humanoid","performance"])
      assert.ok(spec.builders.find(b=>b.id===id)?.params?.warmth);
    const first=await host.call("create",{builder:"humanoid",id,request:"setup",base:0,
      params:{detail:"preview",warmth:0}});
    const edit={id,base:1,params:{warmth:.23},request:"warm"};
    current=await host.call("parameters",edit);
    assert.deepEqual(await host.call("parameters",edit),current);
    assert.equal(first.proof.filmSha256,current.proof.filmSha256);
    assert.notEqual(first.proof.worldSha256,current.proof.worldSha256);
    await assert.rejects(host.call("parameters",{...edit,request:"late"}),/Stale/);
    await assert.rejects(host.call("parameters",{...edit,request:"invalid",base:2,params:{rolloff:1}}),/Invalid/);
  }finally{host.close();}
  const reader=openOrganicWorkshop(options);
  try{
    const saved=await reader.bake(id,2);
    const {world,filmSha256}=JSON.parse(saved.world);
    assert.equal(filmSha256,current.proof.filmSha256);
    assert.equal(world.grade.warmth,.23);
    assert.ok(world.relief.locks.tiles[0]>world.relief.locks.tiles[1]);
    assert.equal(saved.receipt.status,"unreviewed");
  }finally{reader.close();}
});

test("film plans reject unsafe grade, UV transforms, air and light controls",async()=>{
  const {scene,world}=await patch();
  assert.equal(world.grade,undefined);
  assert.deepEqual((await patch({warmth:.25})).world,{...world,grade:{warmth:.25}});
  const sky={sunYaw:50,sunPitch:35,turbidity:2,power:1,sky:1,haze:.02,airTint:[.2,.3,.5],sunRadius:2};
  validateWorld(scene,{...world,...sky,grade:{exposureEV:.8,saturation:.82,rolloff:.6}});
  for(const grade of [{script:"path"},{warmth:null},{saturation:4},{black:-1},{tint:NaN},{contrast:0}])
    assert.throws(()=>validateWorld(scene,{...world,grade}),/grade/);
  for(const value of [{sunRadius:0},{airTint:[1,1]},{haze:0},{sunRadius:Infinity}])
    assert.throws(()=>validateWorld(scene,{...world,...sky,...value}),/solar|air/);
  assert.throws(()=>validateWorld(scene,{...world,pigment:{wet:{...world.pigment.wet,angle:361}}}),/UV-bound/);
});

test("review checks graded source files, settings and plugin identities on a simulated trace",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"foundry-grade-evidence-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const {scene,world,cut}=await patch();
  world.grade={warmth:.21};
  const film=(await createProduction(scene)).save(cut);
  const paths={frames:dir,film:join(dir,"film.json"),world:join(dir,"world.json")};
  const filmSha256=sha(film);
  await writeFile(paths.film,film);
  await writeFile(paths.world,JSON.stringify({filmSha256,world}));
  const cfg={start:0,width:32,height:18,steps:1};
  const {plan,sample}=await prepare(film,world,{...cfg,count:1});
  const {shot,local,camera,look,timeMs,optics}=sample(0).samples[0];
  const log='Rendering using the "scalar_rgb" variant. Rendering finished.';
  const png=Buffer.alloc(24);
  Buffer.from("89504e470d0a1a0a","hex").copy(png);
  png.writeUInt32BE(32,16);png.writeUInt32BE(18,20);
  const pfm=Buffer.concat([Buffer.from("PF\n32 18\n-1\n"),Buffer.alloc(32*18*12)]);
  const files={".png":png,".neutral.png":png,".linear.pfm":pfm,".raw.pfm":pfm,"-0.log":log};
  for(const [suffix,bytes] of Object.entries(files))await writeFile(join(dir,"000000"+suffix),bytes);
  const modules=Object.fromEntries(["film.py","film-worker.py","film-plan.mjs","bridge.py","daylight.py",
    "stage.py","imaging.py","render.py","native.py","surfaces.py","checkpoint.py","grade.py"].map(k=>[k,sha(k)]));
  const grade={settings:{exposureEV:0,warmth:.21,tint:0,contrast:1.08,saturation:1,rolloff:.4,black:.002,
    vignette:.1},bloom:look.bloom,peak:0,display:"sRGB"};
  const row={frame:0,shot,png:sha(png),neutral:sha(png),linear:sha(pfm),unfiltered:sha(pfm),grade,
    layers:[{seed:0,local,timeMs,look,camera,optics,raw:sha("raw"),pose:sha("pose"),trace:sha("xml"),log:sha(log)}]};
  const record={version:1,world,filmSha256,revision:plan.revision,variant:"scalar_rgb",gpu:null,engine:sha("engine"),
    runtime:{mitsuba:"fixture"},modules,plugins:{path:sha("engine")},...cfg,stop:1,length:plan.frames,
    samples:4,bounces:2,denoise:true,fps:plan.fps,frames:[row]};
  async function verify(){
    await writeFile(join(dir,"receipt.json"),JSON.stringify(record));
    return inspectTake(paths);
  }
  const baseline=await verify();
  record.plugins.path=sha("new");
  assert.notEqual((await verify()).controls.device,baseline.controls.device);
  record.plugins.path="stale";
  await assert.rejects(verify(),/plugin identities/);
  record.plugins.path=sha("engine");
  grade.settings.warmth=.22;
  await assert.rejects(verify(),/grade settings/);
  grade.settings.warmth=.21;
  for(const suffix of [".linear.pfm",".neutral.png",".raw.pfm"]){
    const file=join(dir,"000000"+suffix);
    await writeFile(file,"bad");
    await assert.rejects(verify(),/Stale artifact/);
    await writeFile(file,files[suffix]);
  }
  delete row.unfiltered;
  await assert.rejects(verify(),/source hashes/);
});
