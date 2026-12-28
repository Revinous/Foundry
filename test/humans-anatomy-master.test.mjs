import {test} from "node:test";
import assert from "node:assert/strict";
import {anatomyMaster,composeAnatomy,reopenAnatomy,stamp,surfaceSites,distributable} from "../modeling/character/anatomy-master.mjs";
const m={id:"face",positions:[0,0,0,1,0,0,0,1,0],indices:[0,1,2]},master={scene:{units:"m",up:"Y",meshes:[m]}};
const asset={id:"shape",sha:stamp(master),license:"unknown",scope:"private"};
const site={id:"lid",mesh:"face",triangle:0,weights:[.25,.25,.5]};
const basis={assets:[asset],sites:[site]},a=anatomyMaster(master,basis);
const p={owner:"contact",base:a.revision,controls:{blink:.6}},q={owner:"skin",base:a.revision,controls:{roughness:.3}};
test("independent order, reopen and no duplicate replay",()=>{
 const b=composeAnatomy(a,[p,q]);assert.deepEqual(b,composeAnatomy(a,[q,p]));
 assert.deepEqual(reopenAnatomy(master,basis,JSON.parse(JSON.stringify(b)),b.revision),b);
 assert.throws(()=>composeAnatomy(b,[p]));assert.throws(()=>composeAnatomy(a,[p,p]));
 assert.throws(()=>composeAnatomy(a,[{...p,controls:{a:NaN}}]));
 assert.throws(()=>reopenAnatomy({...master,fit:1},basis,b,b.revision));
 assert.throws(()=>reopenAnatomy(master,{...basis,scale:"canonical"},b,b.revision));
 assert.throws(()=>reopenAnatomy(master,basis,{...b,edits:{}},b.revision));
});
test("attached site follows pose, rejects topology or registration drift",()=>{
 const c=structuredClone(master.scene);c.meshes[0].positions[8]=1;
 assert.deepEqual(surfaceSites(c,a.sites)[0].position,[.25,.5,.5]);
 c.meshes[0].indices.reverse();assert.throws(()=>surfaceSites(c,a.sites));
 assert.throws(()=>anatomyMaster(master,{...basis,sites:[site,site]}));
 assert.throws(()=>anatomyMaster(master,{...basis,sites:[{...site,weights:[0,2,-1]}]}));
});
test("separate trusted rights inventory required",()=>{
 assert.equal(distributable(a,new Set()),false);
 const clear={...asset,license:"CC0",scope:"redistributable",clearance:stamp("test receipt")};
 const b=anatomyMaster(master,{assets:[clear]});
 assert.equal(distributable(b,new Set()),false);
 assert.equal(distributable(b,new Set([stamp(clear)])),true);
 assert.throws(()=>anatomyMaster(master,{assets:[]}));
});

import {inspectAnatomyViews} from "../modeling/character/portrait-review.mjs";
import {proposals,specialistRanges} from "../tools/anatomy-take.mjs";
test("viewer bytes and all views bind a still decision independently of anatomy",()=>{
 const capture=i=>{
  const frames=Object.fromEntries(["front","three","side","reverse","clay","blink","lips"].map(k=>[k,stamp([i,k])]));
  frames.reset=frames.front;return {src:stamp(i),frames};
 };
 const control=capture(1),candidate=capture(2);
 const args={control,candidate,artifacts:{control:control.src,candidate:candidate.src},
  judgments:["side","front","three"].map(k=>({left:control.frames[k],right:candidate.frames[k],preferred:"right",right_photographic:true}))};
 assert.ok(inspectAnatomyViews(args).readyForMotionReview);
 args.judgments[0].right_photographic=false;
 assert.ok(inspectAnatomyViews(args).retainControl);
 args.judgments[0].right=stamp("other");
 assert.ok(inspectAnatomyViews(args).issues.includes("side unverified"));
 candidate.src=stamp("other renderer");
 assert.throws(()=>inspectAnatomyViews(args));
});
test("specialist boundaries forbid unknown, missing or nonfinite edits",()=>{
 const c=Object.fromEntries(Object.values(specialistRanges).flatMap(g=>Object.entries(g).map(([k,[v]])=>[k,v])));
 assert.equal(proposals(a,c).length,5);
 for(const bad of [{...c,extra:1},{...c,oil:null},{...c,curl:3},{}])assert.throws(()=>proposals(a,bad));
});
