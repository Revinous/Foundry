import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {gnmSha} from "../modeling/character/gnm-head.mjs";
import {predictionDirection} from "../modeling/character/gnm-prediction.mjs";
const img=Buffer.from("test"),source=createHash("sha256").update(img).digest("hex");
const values=n=>Array(n).fill(0);
const fitted={identity:values(253),expression:values(383),rotations:values(12),translation:values(3)};
const report={version:1,provider:"google-gnm-v4",head:gnmSha,landmark:"glr_head_large",source,
  initial:{...fitted,identity:values(253).fill(.1)},fitted};
test("prediction binds the exact image and model, preserves estimated expression and separates camera pose",()=>{
  const d=predictionDirection(report,img);
  assert.deepEqual(Object.keys(d),["identity","expression"]);
  d.expression[2]=2;
  assert.equal(fitted.expression[2],0);
  assert.equal(predictionDirection({...report,landmark:"glr_head_small"},img,"initial").identity[2],.1);
  assert.throws(()=>predictionDirection(report,Buffer.from("other")));
  for(const change of [{head:""},{version:2},{landmark:"unknown"},{provider:"unknown"}])
    assert.throws(()=>predictionDirection({...report,...change},img));
});
test("no fallback to initial or neutral on partial or corrupt predictions",()=>{
  for(const change of [{identity:[]},{expression:values(383).fill(Infinity)},{translation:[0,1]},{rotations:null}])
    assert.throws(()=>predictionDirection({...report,fitted:{...fitted,...change}},img));
  assert.throws(()=>predictionDirection({...report,fitted:null},img));
  assert.throws(()=>predictionDirection(report,img,"invented"));
});
