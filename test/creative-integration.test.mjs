import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {samplePose} from "../dist/index.js";
import {resolveReferences,releaseReferences} from "../tools/organic/review.mjs";
import {openOrganicWorkshop} from "../tools/workshop/organic.mjs";
import {buildGuide} from "../tools/workshop/creative-build.mjs";

test("independent authoring grant, atomic rejection, animated addition and exact replay",async t=>{
  const root=await mkdtemp(join(tmpdir(),"foundry-creative-"));
  const scope="dial",brief="Show a mechanical clock.";
  const references=await resolveReferences({scope,brief});
  const options={scope,brief,references,database:join(root,"dial.db"),allowModeling:true};
  t.after(async()=>{releaseReferences(references);await rm(root,{recursive:true,force:true});});
  const params={workshop:[{op:"material",id:"brass",roughness:.4},{...buildGuide.example,parent:"second"}]};
  const request={id:"dial",request:"start",base:0,builder:"timepiece",params};
  assert.throws(()=>openOrganicWorkshop({...options,creativeAuthoring:true,allowModeling:false}),/grant/);
  const legacy=openOrganicWorkshop(options);
  try{await assert.rejects(legacy.call("create",request));}finally{legacy.close();}
  const reopen=()=>openOrganicWorkshop({...options,creativeAuthoring:true});
  const host=reopen();
  let original;
  try{
    await assert.rejects(host.call("create",{...request,params:{workshop:[...params.workshop,
      {op:"material",id:"absent",roughness:.5}]}}),/Invalid Workshop operation/);
    await host.call("create",request);
    original=await host.bake("dial",1);
  }finally{host.close();}
  const reader=reopen();
  try{
    await reader.call("create",request);
    assert.equal((await reader.bake("dial",1)).film,original.film);
  }finally{reader.close();}
  const {scene}=JSON.parse(original.film);
  assert.equal(scene.materials.find(m=>m.id==="brass").roughness,.4);
  assert.equal(scene.nodes.filter(n=>n.id==="stud-2").length,1);
  const matrix=t=>samplePose(scene,"movement",t).nodes.at(-1).worldMatrix;
  assert.notDeepEqual(matrix(0),matrix(1000));
});
