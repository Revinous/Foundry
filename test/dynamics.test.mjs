import assert from "node:assert/strict";
import test from "node:test";
import { createDynamics, openDynamics } from "../dist/dynamics.js";
import { compileSampler, exportGLB, importGLB, createProduction, openProduction } from "../dist/index.js";

const make = (id, translation, meshId="orb") => ({
  id,transform:{translation,scale:[1,1,1],rotation:[0,0,0,1],pivot:[0,0,0]},
  parentId:null,meshId,materialId:"brass",
});
const orb = {
  id:"orb",positions:[0.1,0,0, 0,0,0.1, -0.1,0,0, 0,0,-0.1, 0,0.1,0, 0,-0.1,0],
  indices:[0,4,1,1,4,2,2,4,3,3,4,0,1,5,0,2,5,1,3,5,2,0,5,3],
};
const fabric = id => ({
  id,positions:[-.04,0,0,.04,0,0,-.04,-.1,0,.04,-.1,0,-.04,-.2,0,.04,-.2,0],
  indices:[0,2,1,1,2,3,2,4,3,3,4,5],
});
const scene = (nodes, meshes=[orb], clips=[]) => ({
  version:1,units:"m",up:"Y",nodes,meshes,clips,
  materials:[{id:"brass",baseColor:[.9,.3,.1],metallic:.95,roughness:.35}],
});
const settings = {
  durationMs:500,stepMs:20,substeps:4,seed:7,
  bodies:[{kind:"rigid",nodeId:"a",radius:.1,bounce:1}],
};
const idle = [0,0,0];
const moving = (nodeId, from, to) => ({
  id:"sweep",durationMs:500,loop:false,
  tracks:[{nodeId,channel:"translation",interpolation:"linear",
    keys:[{timeMs:0,value:from},{timeMs:500,value:to}]}],
});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6, `${a} ≠ ${b}`);

test("rigid impacts transfer velocity and bake to independently seekable GLB tracks",async()=>{
  const doc=scene([make("a",[-.5,1,0]),make("b",[.5,1,0])]);
  const cache=await createDynamics(doc,{...settings,gravity:idle,bodies:[
    {...settings.bodies[0],velocity:[4,0,0]},
    {...settings.bodies[0],nodeId:"b"},
  ]});
  const [a,b]=cache.sample(500).nodes;
  near(a.local.translation[0],.3);
  near(b.local.translation[0],1.7);
  assert.ok(cache.measurements.every(m=>m.contacts===1 && m.maxPenetrationM<1e-6));
  const {scene:baked,losses}=cache.bake("motion");
  assert.ok(losses.some(s=>s.includes("substeps")));
  const imported=importGLB(exportGLB(baked).bytes).scene;
  for (const t of [500,0,200,111,370]) {
    const sample=compileSampler(imported,"motion")(t);
    near(sample.nodes[1].local.translation[0],cache.sample(t).nodes[1].local.translation[0]);
  }
  assert.equal(doc.clips.length,0);
});

test("moving sphere sweeps a particle between distant endpoints and preserves collider playback",async()=>{
  const doc=scene([make("a",[0,1,0]),make("prop",[-2,1,0])],[orb],[moving("prop",[-2,1,0],[2,1,0])]);
  const cache=await createDynamics(doc,{...settings,stepMs:500,substeps:1,gravity:idle,
    bodies:[{kind:"particle",nodeId:"a",radius:.1,bounce:0}],
    clip:"sweep",colliders:[{nodeId:"prop",radius:.1}]});
  near(cache.sample(200).nodes[0].local.translation[0],0);
  near(cache.sample(250).nodes[0].local.translation[0],.2);
  near(cache.sample(500).nodes[0].local.translation[0],2.2);
  near(cache.sample(500).nodes[1].local.translation[0],2);
  assert.equal(cache.measurements[0].contacts,1);
});

test("rolling contact reduces measured slip, preserves spin and settles on floor",async()=>{
  const doc=scene([make("a",[0,.1,0])]);
  const run=friction=>createDynamics(doc,{...settings,bodies:[{
    ...settings.bodies[0],velocity:[.1,0,0],friction,bounce:0,
  }]});
  const rough=await run(.8), smooth=await run(0);
  assert.ok(rough.measurements[0].maxSlipMps<smooth.measurements[0].maxSlipMps);
  near(rough.sample(500).nodes[0].local.translation[1],.1);
  assert.ok(Math.abs(rough.sample(500).nodes[0].local.rotation[2])>.1);
  assert.ok(rough.measurements[0].contacts>50);
});

test("seeded particles keep their node identity across reorder, seek and revision-bound reopen",async()=>{
  const doc=scene([make("one",[0,2,0]),make("two",[1,2,0])]);
  const spec={...settings,bodies:["one","two"].map(nodeId=>({kind:"particle",nodeId,radius:.1,jitter:.9}))};
  const cache=await createDynamics(doc,spec);
  assert.equal((await createDynamics(doc,spec)).save(),cache.save());
  const reversed=await createDynamics(doc,{...spec,bodies:spec.bodies.slice().reverse()});
  const reopened=await openDynamics(doc,cache.save(),cache.digest);
  for (const t of [499,1,235,0,499]) {
    assert.deepEqual(cache.sample(t),reopened.sample(t));
    assert.deepEqual(cache.sample(t),reversed.sample(t));
  }
  const other=await createDynamics(doc,{...spec,seed:9});
  assert.notDeepEqual(other.sample(320),cache.sample(320));
  await assert.rejects(openDynamics(doc,cache.save(),other.digest),/wrong cache/);
  const data=JSON.parse(cache.save());
  data.cache.frames.clip.tracks[0].keys[0].value[1]=5;
  await assert.rejects(openDynamics(doc,JSON.stringify(data)),/altered frames/);
  doc.materials[0].roughness=.75;
  await assert.rejects(openDynamics(doc,cache.save()),/stale simulation/);
});

test("cloth and rooted hair retain pins, react to animated contact and survive editable film seeks",async()=>{
  const doc=scene([make("cloth",[0,1,0],"cloth"),make("hair",[.5,1,0],"hair"),
      make("prop",[0,.8,-.3])],[orb,fabric("cloth"),fabric("hair")],
      [moving("prop",[0,.8,-.3],[0,.8,.02])]);
  const spec={...settings,clip:"sweep",colliders:[{nodeId:"prop",radius:.1}],
    bodies:[{kind:"cloth",radius:.002,nodeId:"cloth",pins:[0,1],selfContact:true},
      {kind:"hair",radius:.002,nodeId:"hair",wind:[1,0,7]}]};
  const cache=await createDynamics(doc,spec);
  assert.ok(cache.measurements[0].contacts>0);
  for (const m of cache.measurements) {
    assert.ok(m.maxStretchM<.01);
    assert.ok(m.maxPenetrationM<1e-6);
  }
  const reopened=await openDynamics(doc,cache.save());
  const {scene:baked}=reopened.bake("result");
  const prod=await createProduction(baked);
  const {cut,production}=await openProduction(prod.save(prod.start("result",24)));
  const timeline=production.compile(cut);
  for (const frame of [11,0,1,8,11]) {
    const {pose}=timeline.sample(frame);
    assert.deepEqual(pose.meshSamples,cache.sample(pose.timeMs).meshSamples);
    for (const row of pose.meshSamples) {
      row.positions.slice(0,6).forEach((v,i)=>near(v,fabric("").positions[i]));
      if (frame===11) assert.ok(row.positions[14]>.05);
    }
  }
  assert.deepEqual(doc.meshes[1],fabric("cloth"));
});

test("invalid actor bindings, cache overflow, conflicting tracks and initial overlap are rejected",async()=>{
  const doc=scene([make("a",[0,1,0]),make("prop",[0,1,0])]);
  await assert.rejects(createDynamics(doc,{...settings,colliders:[{nodeId:"prop",radius:.1}]}),/overlap/);
  await assert.rejects(createDynamics(doc,{...settings,bodies:[{nodeId:"a",kind:"cloth",radius:.01}]}),/unshared/);
  await assert.rejects(createDynamics(doc,{...settings,substeps:99999999}),/budget/);
  await assert.rejects(createDynamics(doc,{...settings,bodies:[...settings.bodies,...settings.bodies]}),/unique/);
  doc.clips.push(moving("a",[0,1,0],[0,2,0]));
  await assert.rejects(createDynamics(doc,{...settings,clip:"sweep"}),/already animated/);
});
