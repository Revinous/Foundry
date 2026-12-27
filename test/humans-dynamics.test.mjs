import assert from "node:assert/strict";
import {test} from "node:test";
import {createHash} from "node:crypto";
import {buildCharacter,saveCharacter,openCharacter} from "../modeling/character/index.mjs";
import {strandSolver} from "../modeling/character/dynamics.mjs";
import {humanoid} from "../examples/realism/humanoid.mjs";
import {createProduction} from "../dist/index.js";
import {prepare,validateWorld} from "../tools/offline/film-plan.mjs";

const digest=p=>createHash("sha256").update(JSON.stringify(p)).digest("hex");
const options={detail:"preview",orbitalSkin:"continuous",portraitAnatomy:1,expression:.43,
  eyeResponse:1,lidContour:.94,nasalForm:.91,lipRoll:.82,skinResponse:1,
  hairDynamics:.87,strandSpread:.9,lockVariation:.76,hairWind:.94};
const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

test("independent guide motion resists stretching, responds to gravity, wind and inertia and replays",()=>{
  const line=Array.from({length:7},(_,i)=>[.12+i*.004,.055-i*.006,.07,.00006]);
  const chains={hairDark:[line,line.map(([x,y,z,r])=>[x+.00003,y,z,r])]};
  const moving=wind=>strandSolver(chains,{strength:1,wind,knot:false});
  const sim=moving(.84);
  const keys=sim(550), left=moving(-.84)(550),still=moving(0)(550);
  assert.deepEqual(keys.hairDark[0][0],line[0]);
  assert(keys.hairDark[0][6][0]-left.hairDark[0][6][0]>.002);
  assert(still.hairDark[0][6][1]<line[6][1]);
  assert(d(keys.hairDark[0][6],keys.hairDark[1][6])>.00003);
  for(let i=1;i<7;i++)assert(Math.abs(d(keys.hairDark[0][i],keys.hairDark[0][i-1])-d(line[i],line[i-1]))<.00035);
  const head=[{timeMs:0,value:[0,0,0,1]},{timeMs:700,value:[0,Math.sin(.37),0,Math.cos(.37)]}];
  assert.notDeepEqual(still,strandSolver(chains,{strength:1,wind:0,knot:false},head)(550));
  for(const axis of [0,1,2]){
    const rot=[0,0,0,Math.cos(.016)];rot[axis]=Math.sin(.016);
    const keyed=value=>strandSolver(chains,{strength:1,wind:0,knot:false},
      [head[0],{timeMs:10,value}])(10);
    // Gravity is identical for the first step across all three axes.
    assert.notDeepEqual(keyed(rot),moving(0)(10));
    assert.deepEqual(keyed(rot),keyed(rot.map(v=>-v)));
  }
  const between=sim(551.25);
  sim(1220);
  assert.deepEqual(sim(551.25),between);
  assert.deepEqual(sim(0),chains);
  assert.throws(()=>sim(-1));
});
test("contact keeps free samples outside the cranium while tied ends remain fixed",()=>{
  const p=Array.from({length:7},(_,i)=>[.001*i,.116,-.009,.00006]);
  const sim=strandSolver({hairFine:[p]},{strength:1,wind:0,knot:true});
  const q=sim(510).hairFine[0];
  assert.deepEqual(q[0],p[0]);assert.deepEqual(q.at(-1),p.at(-1));
  for(const [x,y,z] of q)assert(Math.hypot(x/.071,(y-.014)/.101,(z+.009)/.088)>=1);
});
test("moving portrait preserves landmarks, distinct follicles and the temple bake after reload",()=>{
  const a=buildCharacter(options),b=openCharacter(saveCharacter(a.controls));
  assert.deepEqual(b.correspondence,a.correspondence);
  assert.equal(Object.keys(a.correspondence.anchors).length,21);
  assert.equal(digest(a.world.curves),digest(b.world.curves));
  const lines=Object.values(a.world.curves).flat();
  assert(new Set(lines.map(l=>l[0].slice(0,3).join())).size>lines.length*.98);
  for(const id of ["tendril","tendrilLight"]){
    const track=v=>v.scene.clips[0].meshSamples.find(m=>m.meshId===id);
    const frames=track(a).positions;
    assert.equal(digest(track(a)),digest(track(b)));
    for(let k=0;k<frames[0].length;k+=288)for(const f of frames)
      assert.deepEqual(f.slice(k,k+12),frames[0].slice(k,k+12));
    assert.notDeepEqual(frames[0],frames[11]);
  }
  for(const name of ["lidContour","nasalForm","lipRoll","strandSpread","hairDynamics"])
    assert.throws(()=>buildCharacter({[name]:1.1}));
});
for(const groom of ["knot","crop"])test(groom+" render plan resamples both fiber groups at shutter time after a seek",async t=>{
  const {scene,cut,world}=await humanoid({...options,groom});
  validateWorld(scene,world);
  assert.throws(()=>validateWorld(scene,{...world,groomDynamics:{...world.groomDynamics,wind:2}}));
  const saved=(await createProduction(scene)).save(cut);
  const {plan,sample}=await prepare(saved,world,{width:256,height:144,start:0,count:24,steps:2});
  const before=digest(world.curves),a=sample(7).samples;
  for(const id of ["hairFine","hairDark"]){
    const index=plan.parts.findIndex(p=>scene.nodes[p.index].meshId===id);
    const lead=a[0].geometry[index].curves;
    assert.notEqual(digest(lead),digest(a[1].geometry[index].curves));
    const rest=world.curves[id];
    let moving=0;
    for(let i=0;i<rest.length;i++){
      assert.deepEqual(lead[i][0],rest[i][0]);
      if(lead[i].some((p,j)=>d(p,rest[i][j])>1e-6))moving++;
      for(let j=1;j<lead[i].length;j++){
        assert.equal(lead[i][j][3],rest[i][j][3]);
        assert(d(lead[i][j-1],lead[i][j])>Math.abs(lead[i][j][3]-lead[i][j-1][3]));
      }
    }
    t.diagnostic(JSON.stringify({groom,id,moving,total:rest.length}));
    assert(moving>rest.length*.9);
  }
  sample(1);
  assert.equal(digest(sample(7).samples),digest(a));
  assert.equal(digest(world.curves),before);
});

test("facial landmarks, shoulder drape and relief stay bound to the correct geometry",()=>{
  const base={...options,hairDynamics:0,hairWind:0,lipRoll:0,lidContour:0,nasalForm:0};
  const a=buildCharacter(base);
  const b=buildCharacter({...base,lidContour:1,nasalForm:1,lipRoll:1,clothEase:1,poreRelief:1});
  const mesh=(v,id)=>v.scene.meshes.find(m=>m.id===id);
  for(const id of ["face","lid","lower","lip","blush","wool","welt","knit","brass"])
    assert.notEqual(digest(mesh(a,id).positions),digest(mesh(b,id).positions),id);
  for(const id of ["leftGlobe","rightGlobe","nasalTip","neckPivot"])assert.deepEqual(a.landmarks[id],b.landmarks[id]);
  for(const id of ["leftIris","rightIris","leftPupil","rightPupil","seal"])
    assert.deepEqual(mesh(a,id).positions,mesh(b,id).positions,id);
  validateWorld(b.scene,b.world);
  const map=b.world.relief.face.response;
  assert.equal(map.values.length,448*512);
  assert(new Set(map.values).size>75);
  map.values[0]=-1;
  assert.throws(()=>validateWorld(b.scene,b.world),/relief response/);
});

test("a horizontal glance redistributes both lid apertures but leaves the blink seal unchanged",async()=>{
  const {anatomy}=await import("../modeling/character/anatomy.mjs");
  const {eyelids}=await import("../modeling/character/eyes.mjs");
  const {Surface}=await import("../modeling/character/surface.mjs");
  const c=JSON.parse(saveCharacter(options)),model=anatomy(c);
  function rims(x,closed){
    const parts=new Map();
    eyelids(id=>{
      if(!parts.has(id))parts.set(id,new Surface());
      return parts.get(id);
    },c,model,closed,0,0,()=>x);
    return ["lid","lower"].map(id=>parts.get(id).xyz);
  }
  const left=rims(-.32,0),right=rims(.32,0);
  for(let k=0;k<2;k++)for(const side of [0,1]){
    const i=3*(side*45*18+(k?17*45:0));
    const y=(r,u)=>r[k][i+3*u+1];
    assert.equal(y(left,0),y(right,0));
    assert.equal(y(left,44),y(right,44));
    const sign=k?-1:1;
    assert(sign*(y(left,13)-y(right,13))>0);
    assert(sign*(y(right,31)-y(left,31))>0);
  }
  assert.deepEqual(rims(-.32,1),rims(.32,1));
});
