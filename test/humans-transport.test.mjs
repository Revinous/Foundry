import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {inspectTopology} from "../dist/geometry.js";
import {openProduction,createProduction} from "../dist/index.js";
import {validateWorld,prepare} from "../tools/offline/film-plan.mjs";
import {sculptCapture} from "../modeling/character/scan-relief.mjs";
import {transform} from "../modeling/character/performance.mjs";

const positions=[0,.1,0,0,-.1,0,-.1,0,0,.1,0,0,0,0,.1,0,0,-.1,0,.1,0];
const mesh={id:"neutral",positions,normals:positions.map(x=>10*x),
 indices:[0,2,4,6,4,3,0,3,5,0,5,2,1,4,2,1,3,4,1,5,3,1,2,5],uv:[.1,0,0,.9,.3,.2,.7,.2,.5,.4,.9,.2,.8,0]};
const scene={version:1,units:"m",up:"Y",clips:[],nodes:[{id:"head",transform:transform(),parentId:null,meshId:"neutral",materialId:"tissue"}],
 meshes:[mesh],materials:[{id:"tissue",metallic:0,roughness:.5,baseColor:[.4,.25,.1]}]};
const patch={centerMm:[0,0,0],radiiMm:[30,40,50],scatter:[.6,.8,.9],absorb:[.7,1.3,1.8]};
const world={skin:{tissue:1},skinOptics:{tissue:{sample:"Skin2",weight:.5,regions:[patch]}}};
test("regional optics survive an actual film save and reopen without touching legacy scenes",async()=>{
 const p=await createProduction(scene),json=p.save(p.start(null));
 const saved=await openProduction(json);
 const settings={width:320,height:180,start:0,count:1,steps:1};
 const {plan}=await prepare(saved.production.save(saved.cut),JSON.parse(JSON.stringify(world)),settings);
 assert.deepEqual(plan.parts[0].maps.skinOptics.regions,[patch]);
 const legacy=structuredClone(world);
 delete legacy.skinOptics.tissue.regions;
 const before=await prepare(json,legacy,settings);
 assert.equal(Object.hasOwn(before.plan.parts[0].maps.skinOptics,"regions"),false);
});
test("unbound, malformed, unknown and deforming volume fields fail closed",()=>{
 for(const regions of [[],[null],[{...patch,scatter:[1,-1,1]}],[{...patch,radiiMm:[0,1,1]}],
   [{...patch,centerMm:[120,0,0]}],[{...patch,file:'untrusted'}],[{...patch,absorb:[1,1,Infinity]}]]){
  const copy=structuredClone(world);
  copy.skinOptics.tissue.regions=regions;
  assert.throws(()=>validateWorld(scene,copy),/tissue/);
 }
 assert.throws(()=>validateWorld({...scene,clips:[{meshSamples:[{meshId:"neutral"}]}]},world),/rigid/);
});
test("surface relief preserves chart splits and rejects inverted or invalid geometry",()=>{
 const original=structuredClone(mesh);
 const result=sculptCapture(mesh,(_,y)=>y>80?.25:0);
 assert.equal(inspectTopology(result).boundaryEdges,0);
 assert.equal(result.positions[1],result.positions[19]);
 assert.ok(Math.abs(result.positions[1]-.10025)<1e-10);
 assert.notEqual(result.uv[0],result.uv[12]);
 assert.deepEqual(original,mesh);
 assert.deepEqual(sculptCapture(mesh,()=>0,{refine:false}),mesh);
 assert.throws(()=>sculptCapture(mesh,()=>Infinity));
 assert.throws(()=>sculptCapture({...mesh,positions:mesh.positions.map(x=>x*.002)},()=>-.45,{refine:false}),/fold/);
});
test("native RGB volumes preserve the reference coefficients, pose, and overlapping gain bounds",
 {skip:!process.env.FOUNDRY_TRACE_PYTHON},()=>{
 execFileSync(process.env.FOUNDRY_TRACE_PYTHON,["-I","-B","-c",`
import sys, tempfile, os, json, numpy as np
from xml.etree import ElementTree as ET
sys.path.insert(0, "tools/offline")
import bridge
p=json.loads(sys.argv[1])
bounds=np.array([[-.1]*3,[.1]*3])
sigma=np.array([.5,.8,1.])
albedo=np.array([.8,.65,.5])
d,a=bridge.tissue_grid(bounds,sigma,1000,albedo,[p,p],21)
assert np.allclose(d[0,0,0],sigma*1000) and np.allclose(a[0,0,0],albedo)
assert np.allclose((d*a)[10,10,10],sigma*1000*albedo*p["scatter"])
assert np.allclose((d*(1-a))[10,10,10],sigma*1000*(1-albedo)*p["absorb"])
pose=np.eye(4)
pose[:3,3]=[1,2,3]
pose[:2,:2]=[[0,-1],[1,0]]
part=dict(positions=bounds.flatten(),matrix=pose.T.flatten())
with tempfile.TemporaryDirectory() as tmp:
    here=os.getcwd()
    try:
        os.chdir(tmp)
        node=ET.Element("medium")
        bridge.regional_medium(node,1,part,[p],sigma,1000,albedo)
        assert node.get("type")=="heterogeneous"
        for field in node.findall("volume"):
            m=np.fromstring(field.find("transform/matrix").get("value"),sep=" ").reshape(4,4)
            assert np.allclose(m@[.5,.5,.5,1],[1,2,3,1])
            name=field.find("string").get("value")
            assert open(name,"rb").read(4)==bytes([86,79,76,3])
            grid=np.fromfile(name,dtype="<f4",offset=48)
            assert grid.size==96**3*3 and np.isfinite(grid).all() and np.ptp(grid)>0
    finally:
        os.chdir(here)
`,JSON.stringify(patch)]);
});


test("entry mask is local to a registered skin volume and has bounded fractions",async()=>{
 const copy=structuredClone(world),spec=copy.skinOptics.tissue;
 spec.entry={width:2,height:2,values:[10,84,100,26]};
 const p=await createProduction(scene);
 const {plan}=await prepare(p.save(p.start(null)),copy,{width:320,height:180,start:0,count:1,steps:1});
 assert.deepEqual(plan.parts[0].maps.skinOptics.entry,spec.entry);
 for(const values of [[0,0,0,256],[10.2,10,10,10],[45,65]]){
   spec.entry.values=values;
   assert.throws(()=>validateWorld(scene,copy),/tissue entry/);
 }
 spec.entry.values=[0,1,2,3];
 delete spec.regions;
 assert.throws(()=>validateWorld(scene,copy),/tissue entry/);
});
test("local detail resists amplification near very narrow triangles",()=>{
 const thin=structuredClone(mesh);
 for(const i of [0,6]){
  thin.positions[i*3]=-.099999;
  thin.positions[i*3+1]=.000001;
 }
 const guarded=sculptCapture(thin,(_,y)=>y>0?1:0,{refine:false,guardSlivers:true});
 assert.ok(Math.abs(guarded.positions[1]-thin.positions[1])<1e-8);
 assert.deepEqual(guarded.positions.slice(0,3),guarded.positions.slice(-3));
});


import {registerFibers} from "../modeling/character/scan-fibers.mjs";
import {shortGrowth} from "../modeling/character/scan-growth.mjs";
function capture(){return structuredClone({scene,world})}
test("closed-lid clusters grow below the fold without moving roots or changing default guides",()=>{
 const camera={width:800,height:640,halfWidth:.13,center:[0,0,0],eye:[0,0,.65]};
 const guides=[{kind:"lash",points:[[290,208],[335,191],[365,182]]}];
 const fibers=options=>registerFibers(capture(),camera,guides,options).world.curves.facialFibers;
 const legacy=fibers(),closed=fibers({closedLid:true,clustering:.91});
 assert.deepEqual(legacy,fibers({closedLid:false,clustering:0}));
 assert.ok(legacy.some(s=>s.at(-1)[1]>s[0][1]));
 assert.deepEqual(legacy.map(s=>s[0]),closed.map(s=>s[0]));
 assert.ok(closed.length>30&&closed.every(s=>s.at(-1)[1]<s[0][1]));
 assert.throws(()=>fibers({closedLid:1}),/guides/);
});
test("fine vellus and terminal growth coexist with separate seeded roots and materials",()=>{
 const a=capture(),b=capture();
 const field=()=>.04,options={density:.08,seed:3};
 shortGrowth(a,field,options);
 shortGrowth(b,field,{...options,layer:"stubble"});
 for(const [item,seed] of [[a,9],[b,10]]){
  shortGrowth(item,field,{...options,layer:"vellus",seed});
  assert.deepEqual(item.world.hair,["stubble","vellus"]);
  assert.ok(item.vellusStrands[0][0][3]<.00002);
  assert.throws(()=>shortGrowth(item,field,{layer:"vellus"}),/growth/);
  validateWorld(item.scene,item.world);
 }
 assert.deepEqual(a.shortStrands,b.shortStrands);
 assert.notDeepEqual(a.vellusStrands,b.vellusStrands);
});

import {foldProfile} from "../modeling/character/scan-fold.mjs";
test("landmark folds interpolate in physical 3D, bind to the near surface and survive chart splits",()=>{
 const points=[[-4,100,0],[0,100,0],[4,98,2]];
 const line=foldProfile(points,{widthMm:2});
 points[0][0]=50;
 assert.equal(line(2,99,1),1);
 assert.equal(line(-2,100,2),Math.exp(-1));
 assert.equal(line(-2,100,-40),0);
 const raised=sculptCapture(mesh,(...p)=>line(...p)*.1,{refine:false});
 assert.ok(raised.positions[1]>mesh.positions[1]);
 assert.equal(raised.positions[19],raised.positions[1]);
 assert.throws(()=>foldProfile([[1,2,3],[1,2,3]]),/segment/);
 assert.throws(()=>foldProfile(points,{widthMm:0}),/profile/);
 assert.throws(()=>line(0,Infinity,3),/sample/);
});

import {displaceScan} from "../modeling/character/scan-band.mjs";
test("registered height moves matching vertices once and leaves only residual shading detail",()=>{
 const chart={width:16,height:16,values:Array(256).fill(155)};
 const source=structuredClone(mesh);
 const {mesh:out,residual}=displaceScan(mesh,chart,{rangeMm:.51,neutral:130});
 assert.ok(Math.abs(out.positions[1]-.10005)<1e-10);
 assert.equal(out.positions[1],out.positions[19]);
 assert.equal(residual.values[5*16+5],130);
 assert.ok(residual.values.includes(155));
 assert.equal(chart.values[85],155);
 assert.deepEqual(source,mesh);
 const split=structuredClone(chart);
 for(let i=0;i<16;i++)split.values.fill(105,i*16+8,i*16+16);
 const changed=displaceScan(mesh,split,{rangeMm:.51,neutral:130});
 assert.equal(changed.mesh.positions[1],changed.mesh.positions[19]);
 assert.ok(changed.mesh.positions[9]<out.positions[9]);
 assert.throws(()=>displaceScan(mesh,chart,{rangeMm:1}),/displacement/);
 assert.throws(()=>displaceScan(mesh,{...chart,values:[NaN]},{rangeMm:1,neutral:128}),/displacement/);
});
