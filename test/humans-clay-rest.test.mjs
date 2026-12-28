import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {clayId,compareRestShapes,refineRestShape} from "../modeling/character/clay-rest.mjs";

const dir=process.env.FOUNDRY_REST_STUDY;
function evidence(){
  const read=f=>readFileSync(join(dir,f));
  const json=f=>JSON.parse(read(f+".json"));
  const reference={png:read("../../reference.png"),observation:json("../reference")};
  const take=name=>({head:json(name),frames:["normal","contact"].map(light=>{
    const stem=name+"-"+light+"-0";
    return {hash:read("restproof/"+stem+".sha").toString(),view:0,contactShadows:light==="contact",
      png:read("restproof/"+stem+".png"),observation:json("../"+stem)};
  })});
  return {reference,take};
}

test("a stale, incomplete or mismatched capture cannot drive a tissue adjustment",{skip:!dir},()=>{
  const {reference,take}=evidence();
  const {head,frames}=take("fit");
  for(const edit of [{view:90},{hash:"other"},{png:frames[1].png},{contactShadows:true}]){
    assert.throws(()=>refineRestShape(head,[{...frames[0],...edit},frames[1]],reference),/evidence|capture/);
  }
  assert.throws(()=>refineRestShape(head,frames,{...reference,png:frames[1].png}),/evidence/);
});

test("two cheek patches replay from frozen evidence and local regressions veto aggregate improvement",{skip:!dir},()=>{
  const {reference,take}=evidence();
  const {head,frames}=take("fit"),original=clayId(head);
  const candidate=refineRestShape(head,frames,reference);
  assert.equal(clayId(head),original);
  assert.equal(candidate.restFit.patches.length,2);
  for(const patch of candidate.restFit.patches){
    assert.ok(patch.minJ>0&&patch.bound>0&&Math.abs(patch.volumeRatio-1)<.01);
  }
  assert.equal(candidate.restFit.measuredDepth,false);
  const proposal=take("rest100"),base=take("fitClosed");
  assert.equal(clayId(proposal.head),clayId(candidate));
  const report=compareRestShapes(head,base,proposal,reference);
  assert.ok(report.views.every(v=>v.after.overall<v.before.overall));
  assert.deepEqual(report.regressions,["normal/nose","normal/outline"]);
  assert.equal(report.frontalImprovement,false);
  assert.throws(()=>compareRestShapes(head,base,{...proposal,frames:base.frames},reference),/Repeated/);
  assert.throws(()=>refineRestShape(candidate,frames,reference),/fresh/);
});
