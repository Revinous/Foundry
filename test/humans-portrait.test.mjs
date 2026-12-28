import test from "node:test";
import assert from "node:assert/strict";
import {extractFront,portraitRecipe,openPortrait,bakeRelief,portraitRanges} from "../modeling/character/portrait.mjs";
const points={pupils:[[48,60],[112,60]],cheeks:[[48,81],[112,81]],mouth:[[56,111],[104,111]],nose:[[63,97],[97,97]],jaw:[[28,114],[132,114]]};
const input={width:160,height:160,rgba:new Uint8Array(160*160*4).fill(255),points,scale:{basis:"assumed",ipd:64},source:"synthetic"};
const reference=extractFront(input);
const params=Object.fromEntries(Object.entries(portraitRanges).map(([k,[a,b]])=>[k,(a+b)/2]));
test("landmark fit keeps depth unknown, binds measured pixels and rejects occluded, skewed and missing marks",()=>{
  assert.equal(reference.depth,null);
  assert.equal(reference.ratios.mouthWidth,48);
  const rgba=input.rgba.slice();
  rgba[(160*81+48)*4]=0;
  const next=extractFront({...input,rgba});
  assert.notEqual(reference.sha,next.sha);
  assert.notDeepEqual(reference.swatches,next.swatches);
  rgba[(160*81+48)*4+3]=0;
  assert.throws(()=>extractFront({...input,rgba}));
  for(const pupils of [null,[[48,60],[112,80]],[[48,60],[80,60]],[[112,60],[48,60]]])
    assert.throws(()=>extractFront({...input,points:{...points,pupils}}));
});
test("a new portrait reopens without refitting and retains topology after age and expression edits",()=>{
  const style={seed:65431,detail:"preview"};
  const master=portraitRecipe(params,reference,style);
  const original=openPortrait(master,reference);
  const again=openPortrait(JSON.parse(JSON.stringify(master)),reference);
  const updated=openPortrait(portraitRecipe({...params,age:1.52,smile:3},reference,style),reference);
  const mesh=c=>c.scene.meshes.find(m=>m.id==="face");
  assert.deepEqual(mesh(original),mesh(again));
  assert.deepEqual(mesh(original).indices,mesh(updated).indices);
  assert.notDeepEqual(mesh(original).positions,mesh(updated).positions);
  assert.throws(()=>openPortrait(master));
  assert.throws(()=>openPortrait({...master,params:{...params,age:1.3}},reference));
  assert.throws(()=>portraitRecipe({...params,command:"no"},reference,style));
  assert.throws(()=>portraitRecipe({...params,strandCount:1e8},reference,style));
  const baked=bakeRelief(mesh(original),65431,768);
  assert.ok(baked.pixels.some(x=>x!==128));
  assert.equal(baked.pixels.length,baked.width*baked.height);
});
