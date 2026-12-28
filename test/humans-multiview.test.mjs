import {test} from "node:test";
import assert from "node:assert/strict";
import {PNG} from "pngjs";
import {captureDigest} from "../modeling/character/scan.mjs";
import {fitRegisteredViews,meshDigest} from "../modeling/character/multiview.mjs";

const mesh={positions:[0,0,0,-.02,-.02,0,.02,-.02,0,.02,.02,0,-.02,.02,0],
 normals:Array(5).fill([0,0,1]).flat(),indices:[0,1,2,0,2,3,0,3,4,0,4,1]};
const hash=x=>captureDigest(Buffer.from(x));
function setup(){
 const subject=hash("synthetic"),approved=new Map(),images=new Map();
 const cameras=[-.09,.075,.145].map((x,i)=>{
  const bytes=PNG.sync.write({width:128,height:128,data:Buffer.alloc(128**2*4,183+i)});
  const frame=hash(bytes);
  images.set(frame,bytes);
  approved.set(frame,{subject,origin:frame,kind:"fixture"});
  return {frame,width:128,height:128,cx:64,cy:64,fx:210,fy:210,eye:[x,0,.6],
   forward:[0,0,-1],right:[1,0,0],down:[0,-1,0]};
 });
 const observations=cameras.map((c,view)=>({view,pixel:[64-210*c.eye[0]/.599,64]}));
 const packet={subject,kind:"fixture",units:"m",pins:[1],holdout:1,source:meshDigest(mesh),cameras,tracks:[{vertex:0,observations}]};
 const args={fixture:true,images,approved,subject};
 const solve=()=>{const bytes=Buffer.from(JSON.stringify(packet));return fitRegisteredViews(mesh,bytes,{pin:hash(bytes),...args})};
 return {packet,observations,solve,args};
}
test("correct depth, preserve pins and topology, measure the delivered surface and replay exactly",()=>{
 const {solve}=setup(),a=solve();
 assert.ok(Math.abs(a.mesh.positions[2]-.001)<1e-10);
 assert.ok(a.receipt.afterRmsPx<1e-8&&a.receipt.beforeRmsPx>.03);
 assert.ok(a.mesh.positions[8]>0&&a.mesh.positions[8]<.001);
 assert.equal(a.mesh.positions[5],0);assert.equal(mesh.positions[2],0);
 assert.deepEqual(a.mesh.indices,mesh.indices);
 assert.deepEqual(a,solve());
});
test("holdout is global even when it is the middle observation",()=>{
 const {observations,solve}=setup(),original=solve();
 observations[1].pixel[0]-=.018;
 const a=solve();
 assert.deepEqual(original.mesh,a.mesh);
 assert.ok(Math.abs(a.receipt.afterRmsPx-.018)<1e-8);
 observations[1].pixel[0]+=.05;
 assert.throws(solve,/held-out improvement/);
});
test("missing, derived, duplicated, stale or misregistered evidence cannot promote a mesh",()=>{
 for(const change of [
  x=>x.packet.kind="projected", x=>x.args.fixture=false, x=>x.packet.source=hash("other"),
  x=>x.args.subject=hash("other"), x=>x.packet.cameras[2].eye=x.packet.cameras[1].eye,
  x=>x.args.images.clear(),x=>x.args.approved.clear(),
  x=>x.args.approved.get(x.packet.cameras[2].frame).origin=x.packet.cameras[0].frame,
  x=>x.packet.cameras[0].width=127,x=>x.packet.pins=[0],x=>x.observations.splice(1,1),
  x=>x.observations[0].pixel[1]+=11,x=>x.args.pin=hash("other")
 ]){const x=setup();change(x);assert.throws(x.solve)}
});

import {registeredCapture} from "../tools/portrait-studio/registered-capture.mjs";
import {portraitAsset} from "../tools/portrait-studio/asset.mjs";
test("camera import with a mocked trusted register delivers a bound editable copy and rejects replays",()=>{
 const {packet,args}=setup();
 const master=Buffer.from(JSON.stringify({head:{scene:{meshes:[mesh]}}})),probe=Buffer.from("test light");
 const cameras=packet.cameras;
 const origins=cameras.map(c=>({photo:c.frame,calibration:hash("lens"+c.frame)}));
 const raw=Buffer.from(JSON.stringify({format:"foundry-camera-set/1",cameras,origins,material:null,
   holdout:2,landmarks:[{pixels:packet.tracks[0].observations.map(o=>o.pixel)}]}));
 const grant={master:hash(master),probe:hash(probe),controls:["oil"]};
 const reg={subject:packet.subject,capture:hash(raw),rotation:[1,0,0,0,1,0,0,0,1],translation:[0,0,0],
   metersPerUnit:1,pairs:[{vertex:0,index:0}],grant,
   approved:new Map(cameras.map((c,i)=>[c.frame,{subject:packet.subject,origin:c.frame,kind:"independent",calibration:origins[i].calibration}]))};
 const build=()=>registeredCapture(master,probe,raw,args.images,reg);
 const {asset,receipt}=build();
 assert.ok(receipt.afterRmsPx<receipt.beforeRmsPx);
 assert.equal(receipt.material,"unchanged");
 assert.equal(asset.subject,hash(asset.master));
 assert.notEqual(asset.subject,hash(master));
 assert.throws(()=>portraitAsset(Buffer.from(asset.master),probe,{...grant,master:asset.subject,views:receipt}),/binding/);
 assert.throws(()=>registeredCapture(master,probe,raw,args.images,{...reg,metersPerUnit:undefined}),/surveyed/);
 assert.throws(()=>registeredCapture(master,probe,raw,args.images,{...reg,rotation:[-1,0,0,0,1,0,0,0,1]}),/rotation/);
 reg.approved.get(cameras[0].frame).calibration=hash("wrong");
 assert.throws(build,/authority/);
});
