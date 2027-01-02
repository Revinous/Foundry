import {test} from "node:test";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {createProduction} from "../dist/index.js";
import {inspectTopology} from "../dist/geometry.js";
import {coast} from "../examples/realism/coast.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";

const original={detail:"production",fracture:.86,wetBand:.48,wrack:.85,clouds:.68,sunRadius:2.8,
  wind:.55,warmth:-.06,saturation:.93,contrast:.97,rolloff:.68};
const digest=s=>createHash("sha256").update(s).digest("hex");
const mesh=(s,id)=>s.meshes.find(m=>m.id===id);
const waves=s=>s.clips[0].meshSamples.find(m=>m.meshId==="glacial-water");

test("production coast controls reject invalid or ignored settings",async()=>{
  for(const spec of [{weathering:-.1},{weathering:NaN},{tideDetail:1.1},{tideDetail:"high"},
    {shingle:-.1},{abrasion:1.01},{shingle:.4,detail:"preview"},{abrasion:.4,detail:"preview"},
    {weathering:.5,detail:"preview"},{tideDetail:.5,detail:"preview"}])
    await assert.rejects(coast(spec),/production coast/);
});

const jointed={...original,fracture:.9,weathering:.92,tideDetail:.94,wetBand:.4,wrack:.9,wind:.42};
// Preserve the original byte-exact archive and world binding when reproduced.
// Math functions can differ at the last bits across V8/libm builds. Only
// the test projection rounds normals to the viewport's Float32 attributes.
// Keep positions, UVs, indices, pixels, timing and every other field exact.
// The portable digests were derived from the original Windows archive.
async function checkTake(scene,cut,world,archive,archiveWorld,projected,projectedWorld){
  const filmSha256=digest((await createProduction(scene)).save(cut));
  if(filmSha256===archive){
    assert.equal(digest(JSON.stringify({filmSha256,world})),archiveWorld);
    return;
  }
  const display={...scene,meshes:scene.meshes.map(m=>
    m.normals?{...m,normals:m.normals.map(Math.fround)}:m)};
  const film=await createProduction(display);
  const normalized=digest(film.save({...cut,revision:film.revision}));
  assert.equal(normalized,projected);
  assert.equal(digest(JSON.stringify({filmSha256:normalized,world})),projectedWorld);
}
async function previousJoints(){
  const {scene,cut,world}=await coast(jointed);
  // This is the cleaned, pre-abrasion builder. The separately retained
  // take 2 film (9ff36bc4…) predates the stone quantization fix and includes
  // two collapsed wet-gneiss triangles. Replay that film from its archive.
  await checkTake(scene,cut,world,
    "813720c502950afc604af39414526a0e5577148fcec08a48588ffb6ebb5f822a",
    "45c8202f3634914d5b00c87da3d3bc1e1ba5e25f201a4d4059eba147b5033f3a",
    "554ad5c6cce37f0583c0ad4ce54958b699e6d30dc9a9fab0a953cddbc30fc15d",
    "dd89d8462c39b49e20fb5c5766d7bb8a4e036c76eccd48d99b52e32e5cdacc53");
  assert.equal(inspectTopology(mesh(scene,"wet-gneiss")).degenerateFaces,0);
  return {keys:cut.shots[0].keys,kelp:mesh(scene,"kelp"),sediment:mesh(scene,"sediment").indices.length,
    cliff:mesh(scene,"uplands"),rock:mesh(scene,"basalt").positions.length};
}

test("abrasion preserves the cleaned jointed recipe and refines scarp edges, wet stones and sediment",async()=>{
  const old=await previousJoints();
  const {scene,cut,world}=await coast({...jointed,abrasion:.87,shingle:.74,weathering:.62,tideDetail:.77});
  validateWorld(scene,world);
  assert.deepEqual(cut.shots[0].keys,old.keys);
  assert.deepEqual(mesh(scene,"kelp"),old.kelp);
  const cliff=mesh(scene,"uplands");
  assert.ok(cliff.indices.length>old.cliff.indices.length);
  const report=inspectTopology(cliff);
  assert.equal(report.degenerateFaces+report.nonManifoldEdges+report.inconsistentEdges,0);
  // A steep edge on the outer perimeter can itself be subdivided. The
  // triangulated land must remain a disk (Euler characteristic one).
  assert.equal(2*cliff.positions.length/3-cliff.indices.length/3-report.boundaryEdges,2);
  assert.ok(mesh(scene,"basalt").positions.length>old.rock);
  for(const id of ["basalt","brine","wet-gneiss","shale","granite","shell-grit","sediment"]){
    assert.equal(inspectTopology(mesh(scene,id)).degenerateFaces,0);
  }
  assert.ok(mesh(scene,"sediment").indices.length>old.sediment);
  assert.ok(mesh(scene,"shell-grit").positions.every((v,i)=>i%3!==1||v<jointed.wetBand+.03));
  assert.ok(world.relief.basalt.cycles>28 && world.roughnessMap.brine.strength>.36);
  assert.ok(world.pigment["wet-gneiss"].strength>0);
});

async function baseline(){
  const {scene,cut,world}=await coast(original);
  await checkTake(scene,cut,world,
    "228130f4262b95a4a217570596a29e4a161e4a789156d8c0c986e0e181473741",
    "a90c0ea1311849c15b9b508efd08675f7929df34c4bbadca17648aa57dd483cb",
    "9380144e8bd7bde1bba1b5ae0d1598e43118405ed971857736e4a6ec219f68d1",
    "7c042faa5f5401b86c8a7a6a35108dca241ee4b8b6e6ca299d8ec27a273a4598");
  return {waves:waves(scene),keys:cut.shots[0].keys,kelp:mesh(scene,"kelp"),
    cliff:mesh(scene,"uplands").positions,rock:mesh(scene,"basalt").positions};
}

test("coast keeps the original take and localizes joint and water edits in the locked view",async()=>{
  const old=await baseline();
  const {scene,cut,world}=await coast({...original,weathering:.86,tideDetail:.82});
  validateWorld(scene,world);
  assert.deepEqual(cut.shots[0].keys,old.keys);
  assert.deepEqual(mesh(scene,"kelp"),old.kelp);
  assert.notEqual(mesh(scene,"basalt").positions.length,old.rock.length);
  const p=mesh(scene,"uplands").positions;
  let changed=0;
  for(let i=0;i<p.length;i++)if(p[i]!==old.cliff[i]){
    assert.ok(i%3===1&&old.cliff[i]>1&&old.cliff[i+1]>-105);
    changed++;
  }
  assert.ok(changed>100);
  for(const id of ["basalt","wet-gneiss","brine","shale","granite"]){
    const stone=mesh(scene,id);
    assert.equal(inspectTopology(stone).degenerateFaces,0);
    assert.equal(stone.uv.length*3,stone.positions.length*2);
    assert.equal(stone.normals.length,stone.positions.length);
    assert.ok(stone.normals.every(Number.isFinite));
  }
  const water=mesh(scene,"glacial-water"),track=waves(scene);
  assert.deepEqual(water.positions,track.positions[0]);
  assert.deepEqual(track.timesMs,old.waves.timesMs);
  const top=inspectTopology(water);
  assert.equal(top.boundaryEdges+top.inconsistentEdges+top.degenerateFaces+top.nonManifoldEdges,0);
  for(const [index,points] of track.positions.entries()){
    let edits=0;
    for(let i=0;i<points.length;i++)if(points[i]!==old.waves.positions[index][i]){
      assert.ok(i%3===1&&points[i+1]>-37&&points[i]>-1);
      edits++;
    }
    assert.ok(edits>0);
  }
  assert.ok(world.relief["glacial-water"].scale<.001);
});
