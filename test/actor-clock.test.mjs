import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createAssembly, openAssembly, openProduction, createProduction, compileSampler, importGLB, exportGLB,
} from "@revinous/foundry";
import { balance } from "../examples/balance.mjs";
import { Session } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";
import { createRenderer } from "../tools/workshop/render.mjs";
import { verify } from "../tools/verify.mjs";

function draft() {
  return {
    assets:[{id:"mobile", provenance:"balance fixture", source:balance()}],
    instances:[
      {id:"one", assetId:"mobile", clip:"rock", clock:{phaseMs:462, speed:1.5}},
      {id:"two", assetId:"mobile", clip:"rock", clock:{keys:[
        {timeMs:0,sourceMs:0}, {timeMs:600,sourceMs:0}, {timeMs:4000,sourceMs:6000},
      ]}, transform:{translation:[.1,0,0]},
        travel:[{timeMs:1000,translation:[.2,.1,0]}, {timeMs:5500,translation:[.1,0,0]}]},
    ],
  };
}

function compare(a,b,precision=1e-6) {
  assert.equal(a.length,b.length);
  for (const [i,x] of a.entries())
    assert.ok(Math.abs(x - b[i]) < precision, `${i}: ${x} differs from ${b[i]}`);
}

test("independent actor clocks match local source across phase, speed, holds, GLB and timeline seek",async()=>{
  const doc=draft(), work=await createAssembly(doc);
  const play=compileSampler(doc.assets[0].source,"rock");
  const reopened=await openAssembly(work.save());
  const scene=reopened.scene(), glb=importGLB(exportGLB(scene).bytes);
  const glbSample=compileSampler(glb.scene,"assembly");
  const rig=await createProduction(scene), movie=await openProduction(rig.save(rig.start("assembly",24)));
  const timeline=movie.production.compile(movie.cut);
  for (const t of [5900,0,500,600,700,1500,3999,4000,4100,6000,500]) {
    const times=[(462+1.5*t)%6000,t<600||t>=4000?0:(t-600)/3400*6000];
    const pose=work.sample(t);
    assert.deepEqual(reopened.sample(t),pose);
    for(const [i,path] of work.paths.entries()){
      const local=play(times[i]).nodes.find(n=>n.id==="hinge").local.rotation;
      const get=pose=>pose.nodes.find(n=>n.id===path.nodes.hinge).local.rotation;
      compare(get(pose),local);
      compare(get(glbSample(t)),local);
      assert.ok(Math.abs(work.actorTime(path.id,t)-times[i])<1e-8);
      if(t%500===0&&t<6000) compare(get(timeline.sample(t*24/1000).pose),local);
    }
  }
  compare(work.sample(500).nodes.find(n=>n.id===work.paths[1].root).local.translation,[.15,.05,0]);
  assert.deepEqual(work.sample(0).nodes.find(n=>n.id===work.paths[0].root).local.translation,[0,0,0]);
  await verify(scene);
});

test("unequal source periods and one-shot clips respect independent clocks and step boundaries",async()=>{
  const d=draft();
  const one=structuredClone(d.assets[0]); one.id="short";
  Object.assign(one.source.clips[0],{durationMs:1000,loop:false,tracks:[{
    nodeId:"hinge",channel:"translation",interpolation:"step",
    keys:[{timeMs:50,value:[0,0,0]},{timeMs:250,value:[1,0,0]},{timeMs:900,value:[2,0,0]}]
  }]});
  d.assets.push(one);
  Object.assign(d.instances[1],{assetId:one.id,clock:{phaseMs:-250,speed:.5}});
  const w=await createAssembly(d);
  const x=t=>w.sample(t).nodes.find(n=>n.id===w.paths[1].nodes.hinge).local.translation[0];
  assert.deepEqual([x(0),x(999),x(1000),x(2300),x(6000)],[0,0,1,2,2]);
  assert.equal(w.actorTime("two",6000),1000);
  assert.equal(w.scene().clips[0].durationMs,6000);
  const stopped=await createAssembly({...d,instances:d.instances.map(i=>({...i,clock:{speed:0}}))});
  assert.equal(stopped.actorTime("one",3000),0);
});

test("invalid timing, missing clips and nonportable key collisions are rejected atomically",async()=>{
  const d=draft(), w=await createAssembly(d);
  for (const change of [
    i=>i.clock.speed=-1,i=>i.clock.phaseMs=NaN,i=>i.clock.speed=1e100,
    i=>i.clock={keys:[{timeMs:0,sourceMs:0},{timeMs:8000,sourceMs:123}]},
    i=>i.clock={keys:[{timeMs:0,sourceMs:42},{timeMs:300,sourceMs:23}]},
    i=>i.clock={speed:1,keys:[{timeMs:0,sourceMs:0},{timeMs:300,sourceMs:23}]},
    i=>i.clock={keys:[{timeMs:0,sourceMs:0},{timeMs:2000,sourceMs:1},{timeMs:2000+1e-10,sourceMs:2}]},
    i=>delete i.clip, i=>i.travel=[{timeMs:7000,translation:[0,0,0]}],
  ]){
    const copy=w.draft(); change(copy.instances[0]);
    await assert.rejects(createAssembly(copy));
  }
  assert.deepEqual(w.draft(),d);
});

test("negative phase holds one-shot curves before onset and wraps looping actors",async()=>{
  const d=draft();
  const one=structuredClone(d.assets[0]);
  one.id="reach";
  Object.assign(one.source.clips[0],{loop:false,tracks:[{
    nodeId:"hinge",channel:"translation",interpolation:"linear",
    keys:[{timeMs:0,value:[0,0,0]},{timeMs:500,value:[1,0,0]}],
  }]});
  d.assets.push(one);
  d.instances[1].assetId=one.id;
  for(const actor of d.instances) actor.clock={phaseMs:-500};
  const work=await createAssembly(d);
  const x=t=>work.sample(t).nodes.find(n=>n.id===work.paths[1].nodes.hinge).local.translation[0];
  assert.deepEqual([x(0),x(499),x(500),x(750),x(1000),x(6000)],[0,0,0,.5,1,1]);
  assert.equal(work.actorTime("one",250),5750);
  assert.equal(work.actorTime("two",250),0);
});

const recipe = {
  version:1,materials:{bronze:["#CA8153",.7,.26],ink:["#203854",.1,.7]},
  parts:[
    ["body","ink",["box",[0,28,0],[30,56,20],2]],
    ["wing","bronze",["box",[25,45,0],[30,10,16],2],"wave"],
  ], joints:[["wave",[0,45,0],[0,0,1],2,65]],
};

test("Workshop discovers actor clocks, distinguishes placement from articulation and reopens",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"foundry-actors-")), db=join(dir,"test.db");
  const session=new Session(db,{allowModeling:true});
  const renderer=process.env.FOUNDRY_PREVIEW_PYTHON ? await createRenderer({python:process.env.FOUNDRY_PREVIEW_PYTHON}) : {};
  let reader;
  t.after(async()=>{
    await renderer.close?.();
    reader?.close(); session.close();
    await rm(dir,{recursive:true,force:true});
  });
  const api=workshop(session,renderer,["film","preview"],{videoPixels:640*360*48});
  assert.match((await api.call("discover",{query:"film"})).choreography,/sourceMs/);
  await api.call("create",{base:0,request:"source",recipe});
  const instances=[{id:"west"},{id:"east",transform:{translation:[.1,0,0]},
    overrides:[{id:"bronze",baseColor:[.7,.2,.1]}]}];
  await api.call("direct",{base:1,request:"first",edit:{op:"create",brief:"Echo",instances}});
  const frames=[0,6,12,18,24,36];
  const before=await api.call("storyboard",{frames});
  for(const x of before.samples) assert.equal(x.actors[0].local,x.actors[1].local);
  const edit={op:"stage",instances:[instances[0],{...instances[1],clock:{phaseMs:250,speed:1.25},
    travel:[{timeMs:1000,translation:[.1,.04,0]}]}]};
  await api.call("direct",{base:2,request:"timing",edit});
  const board=await api.call("storyboard",{frames});
  assert.notEqual(board.scene,before.scene);
  assert.deepEqual(board.cut.shots,before.cut.shots);
  assert.deepEqual(board.samples.map(x=>x.actors[0]),before.samples.map(x=>x.actors[0]));
  assert.ok(board.samples.some(x=>x.actors[0].local!==x.actors[1].local));
  assert.equal(board.samples[2].actors[1].sourceMs,875);
  assert.deepEqual(board.samples[2].actors[1].root,[.1,.02,0]);
  reader=new Session(db);
  assert.deepEqual(await workshop(reader,{},["film"]).call("storyboard",{frames}),board);
  if (renderer.dailies) {
    const {receipt}=await api.call("dailies",{frames});
    assert.deepEqual(receipt.samples,board.samples);
    const movie=await api.call("render_film",{base:3,request:"render",width:640});
    assert.equal(movie.scene,board.scene);
    assert.equal(movie.production,board.production);
  }
});

test("retimed key touching an anchor accepts roundoff but rejects actual loss", async () => {
  const d=draft();
  d.instances=[{id:"solo",assetId:"mobile",clip:"rock",clock:{
    keys:[{timeMs:0,sourceMs:0},{timeMs:4350,sourceMs:4080},{timeMs:5820,sourceMs:6000}]}}];
  const clip=d.assets[0].source.clips[0];
  const middle={timeMs:0.68*6000,value:[1,0,0]};
  clip.tracks=[{nodeId:"hinge",channel:"translation",interpolation:"linear",
    keys:[{timeMs:0,value:[0,0,0]},middle,{timeMs:6000,value:[0,0,0]}]}];
  const stage=await createAssembly(d);
  assert.equal(stage.scene().clips[0].tracks[0].keys.filter(k=>Math.abs(k.timeMs-4350)<1e-5).length,1);
  exportGLB(stage.scene());
  middle.timeMs=4080.00001;
  await assert.rejects(createAssembly(d),/collapse/);
});
