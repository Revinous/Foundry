import test from "node:test";
import assert from "node:assert/strict";
import {Matrix4} from "three";
import {projectedChange} from "../modeling/performance/projected.mjs";

test("matched sensor projection measures subpixel motion and separates clipped geometry",()=>{
  const sample=x=>({
    timeMs:120,camera:{eye:[0,0,2],center:[0,0,0],width:100,height:60,halfWidth:1},
    scene:{nodes:[{id:"hand",meshId:"pad"}],meshes:[{id:"pad",indices:[0,1,2],positions:[0,0,0,.05,0,0,0,.05,0]}]},
    pose:{nodes:[{id:"hand",worldMatrix:new Matrix4().makeTranslation(x,0,0).toArray()}]},
  });
  const a=sample(0),b=sample(.01),probe=()=>projectedChange(a,b,["hand"]);
  assert.ok(Math.abs(probe().hand.maxPixels-.5)<1e-9);
  assert.equal(projectedChange(a,sample(2),["hand"]).hand.maxPixels,null);
  b.pose.meshSamples=[{meshId:"pad",positions:[.09,0,0,.05,0,0,0,.05,0]}];
  assert.ok(Math.abs(probe().hand.maxPixels-5)<1e-9);
  b.timeMs=121;
  assert.throws(probe,/matched/);
  b.timeMs=120;b.camera.eye[0]=.1;
  assert.throws(probe,/matched/);
  b.camera.eye[0]=0;b.scene.meshes[0].indices.reverse();
  assert.throws(probe,/topology/);
});
