import assert from "node:assert/strict";
import test from "node:test";
import {compileSampler,inspectClearance} from "../dist/index.js";
import {measurePerformance,buildPerformance} from "../modeling/performance/index.mjs";
import {anthropometry,sampleAction} from "../modeling/performance/motion.mjs";
import {performance} from "../examples/realism/performance.mjs";

test("wrapped grip carries the vessel with connected palms, individual pads and moving supports",async t=>{
  const take=await performance({height:1.72,step:.255,lift:.12,durationMs:2400,
    drape:1,gripStyle:"wrapped",weightShift:1,view:"hands",yaw:22,shutter:48});
  const {scene,controls,cut}=take;
  const proof=measurePerformance(take,{steps:2});
  assert.deepEqual(proof.violations,[]);
  assert(proof.samples>3*cut.shots[0].frames);
  for(const [metric,d] of Object.entries(proof.mm))assert(d<(metric==="rigResidual"?1:.001),metric+" "+d);
  t.diagnostic(JSON.stringify({samples:proof.samples,mm:proof.mm}));
  const pose=compileSampler(scene,"carry");
  // Require positive surface witnesses across the cuff, wrist, hand,
  // knuckles and pads. Coincident joint origins alone miss detached fingers.
  const shafts=Array.from({length:5},(_,i)=>"shaft"+i);
  const timeline={frames:41,sample:i=>({pose:pose(controls.durationMs*i/40)})};
  const joins=inspectClearance(scene,timeline,[
    {a:["eastPalm"],b:["eastWristSkin",...shafts]},
    {a:["eastCuff"],b:["eastWristSkin"]},
    {a:["westPalm","westCuff"],b:["westWristSkin"]},
    ...shafts.map((shaft,i)=>({a:[shaft],b:["pad"+i]}))
  ]);
  assert.equal(joins.contacts.length,14);
  for(const link of joins.contacts)assert.equal(link.count,timeline.frames,link.a+" to "+link.b);
  const closed=pose(controls.durationMs/2);
  const pads=closed.meshSamples.filter(m=>m.meshId.startsWith("pad")).map(m=>{
    const pts=m.positions;
    let x=0,z=0;
    for(let i=0;i<pts.length;i+=3){x+=pts[i]+.042;z+=pts[i+2]-.088;}
    return Math.atan2(z,x);
  });
  assert.equal(pads.length,5);
  assert.equal(new Set(pads.map(v=>v.toFixed(2))).size,5);
  assert.equal(pads.filter(a=>a<0).length,1);
  // The foot that stays on the deck is closer to the pelvis after the shift.
  for(const [time,stance] of [[.37,0],[.58,1]]){
    const b=anthropometry(controls);
    const source=sampleAction({...controls,weightShift:0},b,time);
    const shifted=sampleAction(controls,b,time);
    assert.deepEqual(source.feet,shifted.feet);
    assert.deepEqual(source.prop,shifted.prop);
    const x=shifted.feet[stance].position[0];
    assert(Math.abs(shifted.pelvis[0]-x)<Math.abs(source.pelvis[0]-x));
  }
});

test("unknown hand poses and out-of-range tailoring or weight controls fail before baking",()=>{
  for(const p of [{gripStyle:"guess"},{weightShift:1.1},{weightShift:NaN},{drape:-.1}])
    assert.throws(()=>buildPerformance(p),/Invalid/);
});


test("fixed backdrop covers the camera sweep and compression preserves grip",async()=>{
  const {validateWorld}=await import("../tools/offline/film-plan.mjs");
  const take=await performance({durationMs:2600,tailoring:1,weightShift:.94,gripStyle:"wrapped",drape:.92,
    backdrop:"shielded",light:65,lift:.145,step:.235});
  validateWorld(take.scene,take.world);
  const b=take.world.backdrop;
  assert.equal(b.yaw,173);
  assert.ok(b.radius>26 && b.radius<33);
  const proof=measurePerformance(take,{steps:2});
  assert.deepEqual(proof.violations,[]);
  assert.throws(()=>validateWorld(take.scene,{...take.world,backdrop:{...b,radius:0}}),/flag/);
  assert.throws(()=>buildPerformance({tailoring:1.01}));
  await assert.rejects(performance({backdrop:"fake"}),/backdrop/);
});
