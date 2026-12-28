import test from "node:test";
import assert from "node:assert/strict";
import {forearmOptics,skinTransport,installMeasuredSkin} from "../viewer/measured-skin.mjs";
import {MeshStandardMaterial} from "three";

test("aggregate skin coefficients remain in mm and preserve chromatic ordering",()=>{
  const v=skinTransport();
  assert.ok(Math.abs(v.upper[0]-Math.sqrt(3*.016*1.876))<1e-12);
  assert.ok(Math.abs(v.lower[1]-Math.sqrt(3*.088*2.408))<1e-12);
  assert.ok(Math.abs(v.reach[1]-Math.exp(-1))<1e-10);
  for(let i=0;i<3;i++){
    assert.ok(v.upper[i]>v.lower[i]);
    assert.ok(v.retention[i]>0&&v.retention[i]<1);
    assert.ok(v.reach[i]>0&&v.reach[i]<1);
  }
  assert.ok(v.retention[0]>v.retention[1]&&v.retention[1]>v.retention[2]);
  assert.ok(v.lower[0]<v.lower[1]&&v.lower[0]<v.lower[2]);
});
test("reject invalid sample bands, coefficient units and thickness",()=>{
  for(const invalid of [{wavelengthNm:[475,550,625]},{upperAbsPerMM:[0,.1,.2]},
    {lowerAbsPerMM:[1,NaN,2]},{reducedScatterPerMM:[1,2]},{upperDepthMM:Infinity},{upperDepthMM:-1}]){
    assert.throws(()=>skinTransport({...forearmOptics,...invalid}),/Invalid/);
  }
});
test("renderer rejects duplicate and incompatible shader hooks",()=>{
  const m=new MeshStandardMaterial();
  let previous=0;
  m.onBeforeCompile=()=>{previous++};
  const prior=m.customProgramCacheKey();
  installMeasuredSkin(m);
  assert.notEqual(m.customProgramCacheKey(),prior);
  assert.throws(()=>installMeasuredSkin(m),/Duplicate/);
  assert.throws(()=>m.onBeforeCompile({fragmentShader:"void main(){}"}),/Incompatible/);
  assert.equal(previous,1);
  assert.equal(m.userData.measurementSource,"10.1117/1.JBO.28.11.115001");
});
