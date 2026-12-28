import test from "node:test";
import assert from "node:assert/strict";
import {skinRGB,relief,reliefNormal} from "../modeling/character/bio.mjs";

test("31-band D65 response matches Nobody 6d7ed03 deriRengi, in linear space",()=>{
  for(const [inputs,reference] of [
    [[.045,.035,.8],[.30859280108087256,.1442448924450586,.0942812176051972]],
    [[.005,.001,.3],[.5060518846857327,.44089631348725833,.3511781617199736]],
    [[.15,.15,.95],[.13511800306529143,.03879410601081589,.0246840797827687]]
  ]){
    const rgb=skinRGB(...inputs);
    assert.equal(rgb.length,3);
    rgb.forEach((v,i)=>assert.ok(Math.abs(v-reference[i])<1e-12));
  }
});

test("flush, oxygenation, pressure blanching and release remain distinct",()=>{
  const colour=(blood,oxygen=.8,pressure=0)=>skinRGB(.045,blood,oxygen,pressure);
  const base=colour(.035),flush=colour(.07),pressed=colour(.035,.8,1);
  assert.ok(flush[0]/flush[1]>base[0]/base[1]);
  assert.ok(colour(.035,.3)[0]<colour(.035,.95)[0]);
  assert.deepEqual(pressed,colour(.001));
  assert.ok(pressed[1]>colour(.035,.8,.5)[1]&&colour(.035,.8,.5)[1]>base[1]);
  assert.deepEqual(colour(.035,.8,0),base);
  for(const m of [.005,.05,.15])for(const b of [.001,.075,.15])
    for(const o of [.3,.7,.95])for(const p of [0,1])
      assert.ok(skinRGB(m,b,o,p).every(v=>v>=0&&v<=1));
});

test("invalid optical fractions, seeds, coordinates and normals rejected",()=>{
  for(const args of [[NaN,.03,.8],[.04,.16,.3],[.03,.01,.951],[.01,.1,.3,-.1],[".03",.01,.8]])
    assert.throws(()=>skinRGB(...args),RangeError);
  for(const args of [[Infinity,1,1,0,1],[1,2,3,-1,1],[1,2,3,0,3.1]])
    assert.throws(()=>relief(...args),RangeError);
  assert.throws(()=>reliefNormal(1,1,1,.01,7,[0,0,0]),RangeError);
});

test("seeded rest-space detail fades with footprint and remains attached when posed",()=>{
  const patch=Array.from({length:4096},(_,i)=>({rest:[i%64*.048-3,Math.floor(i/64)*.048,72]}));
  const heights=(fp,seed)=>patch.map(v=>relief(...v.rest,fp,seed));
  const near=heights(.01,857),mid=heights(.25,857);
  const contrast=a=>Math.max(...a)-Math.min(...a);
  assert.ok(Math.min(...near)<-.02&&Math.max(...near)>.002);
  assert.ok(contrast(mid)<contrast(near)/2);
  assert.equal(contrast(heights(.5,857)),0);
  assert.notDeepEqual(heights(.01,856),near);
  patch.forEach(({rest},i)=>{patch[i].posed=[rest[0]*1.2,rest[1]+1,rest[2]];});
  assert.notDeepEqual(patch.map(v=>relief(...v.posed,.01,857)),near);
  assert.deepEqual(heights(.01,857),near);
});

test("cell boundaries have no height jump and resolved normals stay unit length",()=>{
  for(const pitch of [.43,1.8])for(let i=-12;i<=12;i++){
    const f=x=>relief(x,1.45,1.3,.01,28);
    const x=pitch===.43?(3*pitch*i+1.45-2*1.3)/2:i*pitch;
    assert.ok(Math.abs(f(x-1e-7)-f(x+1e-7))<1e-6);
    const n=reliefNormal(x,1.45,1.3,.01,28,[0,0,2]);
    assert.ok(Math.abs(Math.hypot(...n)-1)<1e-12&&n[2]>0);
  }
  assert.deepEqual(reliefNormal(1,2,3,1,28,[0,0,1]),[0,0,1]);
});
