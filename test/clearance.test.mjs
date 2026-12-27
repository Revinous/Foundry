import test from "node:test";
import assert from "node:assert/strict";
import { createProduction, inspectClearance } from "@revinous/foundry";

const base = [0,0,0, 2,0,0, 0,2,0];
const pairs = [{ a: ["plate"], b: ["blade"] }];

function fixture(blade) {
  const transform = {translation:[0,0,0], rotation:[0,0,0,1], scale:[1,1,1], pivot:[0,0,0]};
  return {
    version: 1, units: "m", up: "Y",
    meshes: [base,blade].map((positions,i) => ({
      id: i ? "moving" : "fixed", positions, indices:[0,1,2],
    })),
    materials: [{id:"metal",baseColor:[1,1,1],metallic:1,roughness:0.5}],
    nodes: [
      {id:"root",parentId:null,transform:{...transform,translation:[10,0,0]}},
      {id:"plate",parentId:"root",transform,meshId:"fixed",materialId:"metal"},
      {id:"blade",parentId:"root",transform,meshId:"moving",materialId:"metal"},
    ],
    clips: [{id:"action",durationMs:1000,loop:false,tracks:[]}],
  };
}

async function timeline(scene) {
  const studio = await createProduction(scene);
  const cut = studio.start("action",10);
  cut.shots[0].frames = 10;
  cut.shots[0].keys.at(-1).frame = 9;
  return studio.compile(cut);
}

test("clearance detects nested, crossing and touching coplanar faces but not overlapping boxes alone", async () => {
  const cases = [
    [[0.5,0.5,0, 1,0.5,0, 0.5,1,0],true],
    [[-1,1,0, 3,1,0, 3,1.2,0],true],
    [[2,0,0, 3,0,0, 2,1,0],true],
    [[1.5,1.5,0, 3,1.5,0, 1.5,3,0],false],
    [[1.5,1.5,-1, 3,1.5,1, 1.5,3,0],false],
  ];
  for (const [vertices, expected] of cases) {
    const scene = fixture(vertices);
    const report = inspectClearance(scene, await timeline(scene), pairs);
    assert.equal(report.frames,10);
    assert.equal(report.contacts.length, Number(expected));
    if (expected) assert.equal(report.contacts[0].count,10);
  }
});

test("clearance reports one witness per pair with exact contact frames and world position", async () => {
  const scene = fixture([0.5,0.5,-1, 0.5,0.5,1, 1,0.5,1]);
  scene.clips[0].tracks.push({
    nodeId:"blade",channel:"translation",interpolation:"step",
    keys:[0,300,400,800,900].map((timeMs,i)=>({timeMs,value:[i%2 ? 0 : 4,0,0]})),
  });
  const film = await timeline(scene);
  const {contacts} = inspectClearance(scene,film,[...pairs,{a:["blade"],b:["plate"]}]);
  assert.equal(contacts.length,1);
  const [{point,...hit}] = contacts;
  assert.deepEqual(hit,{a:"plate",b:"blade",first:3,last:8,count:2});
  assert.ok(point[0] >= 10.5 - 1e-10 && point[0] <= 10.75 + 1e-10);
  assert.ok(Math.abs(point[1]-0.5)<1e-10 && Math.abs(point[2])<1e-10);
});

test("refits changed vertex samples, including a hidden collision between review frames", async () => {
  const raised = base.map((v,i)=>i%3===2 ? 1 : v);
  const scene = fixture(raised);
  // More than a leaf's worth of faces, with only the final one moving.
  const moving = scene.meshes[1];
  const away = raised.map((v,i)=>i%3===0 ? v+3 : v);
  moving.positions = [...away,...away,...away,...raised];
  moving.indices = Array.from({length:12},(_,i)=>i);
  scene.clips[0].meshSamples = [{
    meshId:"moving",timesMs:[0,500,900],
    positions:[moving.positions,[...away,...away,...away,...base],moving.positions],
  }];
  scene.clips[0].tracks.push({
    nodeId:"blade",channel:"visibility",interpolation:"step",keys:[{timeMs:0,value:false}],
  });
  const film = await timeline(scene);
  assert.equal(film.sample(5).pose.nodes[2].hidden,true);
  const {contacts} = inspectClearance(scene,film,pairs);
  assert.equal(contacts.length,1);
  assert.equal(contacts[0].first,5);
  assert.equal(contacts[0].count,1);
});

test("missing scope, invalid pairs, oversized jobs and incomplete sampling cannot pass", async () => {
  const scene = fixture(base);
  const film = await timeline(scene);
  for (const a of [[],["unknown"],["plate","plate"],["root"],["blade"]]) {
    assert.throws(()=>inspectClearance(scene,film,[{a,b:["blade"]}]), /clearance/);
  }
  assert.throws(()=>inspectClearance(scene,film,[]), /clearance/);
  assert.throws(()=>inspectClearance(scene,{...film,frames:1e12},pairs), /budget/);
  assert.throws(()=>inspectClearance(scene,{...film,sample(frame) {
    if (frame===9) throw Error("interrupted");
    return film.sample(frame);
  }},pairs), /interrupted/);
  const other = structuredClone(scene);
  other.nodes.reverse();
  assert.throws(()=>inspectClearance(other,film,pairs), /mismatched pose/);
});
