import test from "node:test";
import assert from "node:assert/strict";
import {buildCharacter} from "../modeling/character/index.mjs";
import {fitPortrait} from "../modeling/character/dense-fit.mjs";
import {faceBindings} from "../modeling/character/lips.mjs";

// A synthetic frontal detector fixture in the viewer's coordinate system.
// No extracted subject data or inference engine is needed.
function pair(){
  const points=Array.from({length:478},(_,i)=>[285+9*(i%18),290+8*Math.floor(i/18)]);
  for(const [id,x,y] of [[468,278,336],[473,442,336],[234,206,382],[454,516,382],
    [61,302,490],[291,419,490],[1,360,423],[33,248,337],[263,471,337],[10,360,218],[152,359,590]]){
    points[id]=[x,y];
  }
  const source={width:720,height:800,landmarks:points.map(([x,y])=>[x/720,y/800,0])};
  const target={width:1000,height:1000,landmarks:points.map(([x,y])=>{
    const mouth=Math.exp(-(((y-485)/72)**2));
    return [(x+140+(x-360)*.048*mouth)/1000,(y+100+11*mouth)/1000,-.9];
  })};
  return {source,target};
}

test("dense fitting improves held-out XY while protecting eyes, depth, topology and attachment on each key",()=>{
  const c=buildCharacter({detail:"preview",version:2,orbitalSkin:"continuous",seed:93243});
  const original=c.scene,originalMarks=c.landmarks,oldBindings=c.correspondence;
  const stats=fitPortrait(c,pair());
  assert.equal(stats.heldOut+stats.uncovered,94);
  assert.equal(stats.training,374);
  assert.equal(stats.depth,null);
  assert.ok(stats.afterPx<stats.beforePx*.65);
  assert.ok(stats.maxDisplacementMm>1&&stats.maxDisplacementMm<=11.00001);
  assert.deepEqual(c.landmarks.leftGlobe,originalMarks.leftGlobe);
  assert.notDeepEqual(c.landmarks.chin,originalMarks.chin);
  assert.deepEqual(c.correspondence,faceBindings(c.scene,"preview"));
  assert.notDeepEqual(c.correspondence.anchors.tubercle,oldBindings.anchors.tubercle);
  for(const [i,m] of c.scene.meshes.entries()){
    const old=original.meshes[i];
    assert.equal(m.id,old.id);
    assert.equal(m.indices,old.indices);
    assert.equal(m.uv,old.uv);
    if(/^(left|right)/.test(m.id))assert.equal(m,old);
    if(m.id==="face")assert.notDeepEqual(m.normals,old.normals);
    assert.ok(m.positions.every((v,k)=>k%3===2?v===old.positions[k]:Number.isFinite(v)));
  }
  assert.equal(c.scene.clips[0].tracks,original.clips[0].tracks);
  assert.throws(()=>fitPortrait(c,pair()),/repeated/);
});

test("stale, mirrored, sparse and outlier references cannot partially update the retained mesh",()=>{
  const c=buildCharacter({detail:"preview"});
  const initial=c.scene;
  for(const change of [
    p=>p.target.landmarks.pop(),
    p=>p.source.landmarks.forEach(x=>x[0]+=.05),
    p=>p.target.landmarks.forEach(x=>x[0]=1-x[0]),
    p=>p.target.landmarks[42][0]=.97,
    p=>p.target.landmarks.fill([.5,.5,0]),
    p=>p.weight=1.2,
    p=>p.target.landmarks[73][0]=NaN
  ]){
    const p=pair();change(p);
    assert.throws(()=>fitPortrait(c,p),/Dense portrait/);
    assert.equal(c.scene,initial);
  }
  const p=pair();
  assert.equal(fitPortrait(c,{...p,weight:0}).maxDisplacementMm,0);
  assert.equal(fitPortrait(c,{source:p.source,target:p.source}).weight,0);
  assert.equal(c.scene,initial);
  // A proposed solution fitting the training points but moving the held-out
  // points away from their reference is rejected even at reduced weight.
  for(let i=2;i<468;i+=5)p.target.landmarks[i][1]-=.021;
  assert.throws(()=>fitPortrait(c,p),/no safe improving fit/);
  assert.equal(c.scene,initial);
});
import {inspectTake} from "../modeling/character/portrait-review.mjs";
test("retention requires a re-detection, unique frames and both photographic judgements",()=>{
 const {source,target}=pair(),hash=n=>n.toString(16).padStart(64,"0");
 Object.assign(source,{image:hash(100),detector:hash(200)});
 Object.assign(target,{image:hash(101),detector:source.detector});
 const control={front:source.image,side:hash(102)};
 const receipt={src:hash(300),metrics:{report:{sha:hash(301)},skin:{roughness:{regional:true},unsupported:[]}}};
 for(const [i,k] of "front side other blink glance hair unlit reverse clay pressed".split(" ").entries())receipt[k]=hash(i+1);
 receipt.released=receipt.neutral=receipt.front;
 const render={...source,image:receipt.front,landmarks:target.landmarks.map(([x,y])=>[(1000*x-140)/720,(1000*y-100)/800])};
 const args={source,target,control,receipt,render,master:hash(301),artifact:receipt.src};
 const missing=inspectTake(args);
 assert.equal(missing.observed.count,94);
 assert.equal(missing.eligibleForIndependentSignoff,false);
 assert.ok(missing.observed.after<missing.observed.before);
 args.judgments=["side","front"].map(k=>({left:control[k],right:receipt[k],preferred:"right",right_photographic:true}));
 assert.ok(inspectTake(args).eligibleForIndependentSignoff);
 args.judgments[0].right_photographic=false;
 assert.deepEqual(inspectTake(args).issues,["side photographic rejection"]);
 assert.throws(()=>inspectTake({...args,master:hash(302)}));
 assert.throws(()=>inspectTake({...args,render:source}));
});
