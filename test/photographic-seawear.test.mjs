import test from "node:test";
import assert from "node:assert/strict";
import {createProduction} from "../dist/index.js";
import {inspectTopology} from "../dist/geometry.js";
import {coast} from "../examples/realism/coast.mjs";
import {surveyedBed} from "../modeling/nature/shore-check.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";

// Recorded controls only. No frame bytes or artist-specific rules.
const source={"detail":"production","fracture":0.86,"weathering":0.94,"abrasion":0.81,"shingle":0.74,"tideDetail":0.84,"wetBand":0.39,"wrack":0.76,"clouds":0.73,"sunRadius":3.7,"wind":0.36,"warmth":-0.06,"saturation":0.93,"contrast":0.97,"rolloff":0.68,"strata":0.84,"shoreFilm":0.78,"cloudDepth":0.91};

async function inspect(seaWear){
  const {scene,cut,world}=await coast({...source,seaWear});
  validateWorld(scene,world);
  const mesh=id=>scene.meshes.find(m=>m.id===id);
  const terrain=mesh("uplands"),bed=surveyedBed(terrain);
  const {positions:p,indices}=terrain;
  let energy=0,edges=0;
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3;
    if(p[a+2]<-153&&p[a+1]>3&&p[b+1]>3){
      energy+=(p[a+1]-p[b+1])**2;
      edges++;
    }
  }
  assert(edges>0);
  const q=mesh("basalt").positions;
  let detached=0,seen=0;
  for(let i=0;i<q.length;i+=3){
    if(q[i+1]<2)continue;
    const gap=q[i+1]-bed(q[i],q[i+2]);
    if(!Number.isFinite(gap))continue;
    seen++;
    if(gap>1)detached++;
  }
  assert(seen>0);
  for(const id of ["uplands","basalt","brine","wet-gneiss","granite","shale"]){
    assert.equal(inspectTopology(mesh(id)).degenerateFaces,0,id);
    assert(mesh(id).normals.every(Number.isFinite));
  }
  const film=(await createProduction(scene)).save(cut);
  return {edges,seen,detached,overhang:detached/seen,roughness:energy/edges,bytes:Buffer.byteLength(film),
    triangles:scene.meshes.reduce((sum,m)=>sum+m.indices.length/3,0),
    kelp:mesh("kelp").positions.length,timing:scene.clips[0].meshSamples.find(m=>m.meshId==="glacial-water").timesMs};
}

test("wave wear reduces projecting high shelves and ridge chatter without expanding the retained film",async t=>{
  for(const options of [{seaWear:NaN},{seaWear:1.1},{seaWear:1,detail:"preview"}])
    await assert.rejects(coast(options),/production coast/);
  const before=await inspect(0),after=await inspect(1);
  t.diagnostic(JSON.stringify({before,after}));
  assert(after.overhang<before.overhang*.5);
  assert(after.roughness<before.roughness*.5);
  assert(after.triangles<before.triangles);
  assert(after.bytes<before.bytes);
  assert.equal(after.kelp,before.kelp);
  assert.deepEqual(after.timing,before.timing);
});
