import { test } from "node:test";
import assert from "node:assert/strict";
import { preProcessFile } from "typescript";
import { siteFile, sitePaths } from "../tools/playground-site.mjs";
import { finishReply } from "../examples/handoff.mjs";
import { groom, windAt, segments } from "../examples/hair-geometry.mjs";
import { freezeGroom, studyScene } from "../examples/study-mesh.mjs";
import { applyEdits, exportGLB, importGLB, validateScene, sceneDigest } from "../dist/index.js";
import { finishChanges } from "../examples/playground.mjs";

test("Studio workspace modules resolve only to reviewed files at the Pages subpath",async()=>{
  for (const path of sitePaths.filter(p=>p.endsWith(".mjs"))) {
    const imports = preProcessFile((await siteFile(path)).toString(), true, true).importedFiles;
    for (const {fileName} of imports) {
      const url = new URL(fileName,"https://example.org/Foundry/"+path);
      assert.equal(url.origin,"https://example.org");
      assert(url.pathname.startsWith("/Foundry/") && sitePaths.includes(url.pathname.slice(9)),path+" needs "+fileName);
    }
  }
  const html = (await siteFile("index.html",true)).toString();
  assert.match(html,/Foundry Studio/);
  for(const mode of ["scene","forms","human","hair"])assert(html.includes('data-mode="'+mode+'"'));
  assert(!sitePaths.some(path=>/canvas-engine|\.record|\.packet|PortraitStudies/.test(path)));
});

test("assistant edits are revision and part bound, inert and range checked",()=>{
  const proposal={revision:"r1",part:"part",baseColor:[.1,.5,1],metallic:.6,roughness:.3};
  const read = patch=>finishReply(JSON.stringify({...proposal,...patch}),"r1","part");
  assert.deepEqual(read({}),{baseColor:[.1,.5,1],metallic:.6,roughness:.3});
  for(const patch of [{revision:"r2"},{part:"other"},{script:"code"},{roughness:-1},{metallic:"0.5"},
    {baseColor:[1,2,3]},{baseColor:[1,1]}, {baseColor:[null,0,0]}])assert.throws(()=>read(patch));
  for(const body of ["{","null","[]","console.log(1)"," ".repeat(2049)])assert.throws(()=>finishReply(body,"r1","part"));
});

test("frozen hair preserves displaced strands in closed tubes through a GLB and finish edit",async()=>{
  const count=30, data=groom({count}), scale=.05;
  const make=wind=>freezeGroom(data,segments,wind,.64,scale);
  const still=make([0,0]), posed=make(windAt(.7,.8));
  const scene=validateScene(studyScene(posed));
  const saved=importGLB(exportGLB(scene).bytes).scene;
  assert.equal(saved.meshes.length,3);
  assert.equal(posed.reduce((n,p)=>n+p.indices.length/3,0),count*(6*segments+2));
  for(const [id,part] of posed.entries()){
    assert.deepEqual(saved.meshes.find(m=>m.id===part.id).indices,part.indices);
    for(let j=0;j<part.positions.length;j+=9*(segments+1)){
      const center=(p,k)=>[0,3,6].map(offset=>p.positions[j+offset+k]).reduce((a,b)=>a+b)/3;
      for(let k=0;k<3;k++) assert(Math.abs(center(part,k)-center(still[id],k))<1e-9);
      assert.notEqual(center(part,9*segments),center(still[id],9*segments));
    }
    const sides=new Map();
    for(let i=0;i<part.indices.length;i++){
      const a=part.indices[i], b=part.indices[i%3===2?i-2:i+1];
      const edge=[Math.min(a,b),Math.max(a,b)].join("/");
      sides.set(edge,(sides.get(edge)??0)+(a<b?1:-1));
    }
    assert([...sides.values()].every(n=>n===0));
  }
  const base=await sceneDigest(saved),part=saved.nodes[0].id;
  const reply=finishReply(JSON.stringify({revision:base,part,baseColor:[.3,.4,.5],metallic:.1,roughness:.5}),base,part);
  const edited=await applyEdits(saved,{base,edits:finishChanges(saved,part,reply)});
  assert.notEqual(await sceneDigest(edited.scene),base);
  assert.deepEqual(edited.scene.meshes,saved.meshes);
});
