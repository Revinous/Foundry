import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {DatabaseSync} from "node:sqlite";
import {direct} from "../tools/organic/direct.mjs";
import {registeredBuilder,registeredOptions,registeredControls,preloadRegisteredViews} from "../tools/workshop/registered.mjs";
import {PNG} from "pngjs";
import {meshDigest} from "../modeling/character/multiview.mjs";
import {sha} from "../tools/organic/evidence.mjs";
import {captureControls} from "../tools/workshop/capture.mjs";
import {preparePortrait} from "../tools/portrait-studio/document.mjs";

async function workshop(t,controls=Object.keys(registeredControls)){
  const root=await mkdtemp(join(tmpdir(),"foundry-registered-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const config={builder:"registeredPortrait",scope:"new-artist",brief:"Edit the original portrait.",
    authoring:true,registered:{master:"a".repeat(64),probe:"b".repeat(64),controls,defaults:{seed:31}}};
  const discovery=await direct(root,config,{action:"discover"});
  const call=(action,revision,input={},grant=config)=>direct(root,grant,{action,id:"subject",
    identity:discovery.identity,revision,...input});
  return {root,config,discovery,call};
}
test("registered portrait edits reopen as renderable options on the same pinned subject",async t=>{
  const {config,discovery,call}=await workshop(t);
  assert.deepEqual(Object.keys(discovery.builder.params).sort(),Object.keys(registeredControls).sort());
  assert.equal(discovery.builder.params.seed.default,31);
  const params={weathering:.4,oil:.65,freckles:.6,birthmark:.3,strength:.8,
    keyAzimuth:1,intensity:1.25,auricleDetail:true,measured:false,aging:.4,
    skullWidth:-.3,noseProjection:.2,earLength:.4,variation:.5,cornealGlare:.24,lockVariation:.83};
  const create=()=>call("author",0,{edit:"initial",params});
  const first=await create();
  assert.equal(first.status,"unreviewed");
  assert.equal(first.proof.master,config.registered.master);
  assert.equal(first.proof.probe,config.registered.probe);
  const old=await call("bake",1);
  assert.deepEqual(old.receipt.proof,first.proof);
  assert.deepEqual(old.options,{
    intrinsic:{seed:31,weathering:.4,oil:.65,freckles:.6,birthmark:.3,strength:.8},
    anatomy:{seed:31,variation:.5,aging:.4,skullWidth:-.3,noseProjection:.2,earLength:.4},
    auricleDetail:true,measured:false,probe:{keyAzimuth:1,intensity:1.25},
    expression:{cornealGlare:.24,lockVariation:.83}
  });
  const second=await call("author",1,{edit:"revise",params:{oil:.2}});
  assert.notEqual(second.proof.recipeSha256,first.proof.recipeSha256);
  assert.deepEqual(await create(),first);
  assert.deepEqual(await call("bake",1),old);
  await assert.rejects(call("inspect",1,{current:true}),/Stale/);
  const latest=await call("inspect",2,{current:true});
  assert.deepEqual(latest.params,{...params,seed:31,oil:.2,
    poreRelief:0,pigmentVariation:0,perfusion:0,tissueScatter:0,lipTransition:0,edgeRecovery:0,browBlend:0,flyawayControl:0,
    irisStructure:0,lidFold:0,fibreRoughness:0,sheenVariation:0,cartilageDetail:0,earRelief:0,lidContact:0,strandDispersion:0,jawBreadth:0,cheekVolume:0,dermalResponse:0});
  assert.deepEqual((await call("bake",2)).options,registeredOptions(latest.params));
  await assert.rejects(call("author",1,{edit:"stale",params:{oil:.3}}),/Stale/);
  await assert.rejects(call("author",2,{edit:"same",params:{oil:.2}}),/No parameter change/);
  await assert.rejects(call("author",2,{edit:"initial",params:{oil:.3}}),/different intent/);
});

test("registered discovery and edits enforce the host grant and reject scope changes",async t=>{
  const {root,config,discovery,call}=await workshop(t,["oil","keyAzimuth"]);
  assert.deepEqual(Object.keys(discovery.builder.params).sort(),["keyAzimuth","oil"]);
  assert.equal((await direct(root,config,{action:"discover",query:"roughness"})).identity,discovery.identity);
  await assert.rejects(direct(root,config,{action:"discover",query:"birthmark"}),/Unavailable/);
  const attempt=params=>call("author",0,{edit:"one",params});
  for(const params of [{oil:2},{oil:"0.2"},{seed:12},{multiview:true},{workshop:[]},{probe:"x.hdr"},{oil:NaN}])
    await assert.rejects(attempt(params),/Unknown|Invalid/);
  await attempt({oil:.4});
  const readOnly={...config,authoring:false};
  assert.deepEqual((await direct(root,readOnly,{action:"discover"})).operations,["discover","inspect","bake"]);
  const previous=await call("inspect",1,{},readOnly);
  assert.equal(previous.params.seed,31);
  await assert.rejects(call("author",1,{edit:"two",params:{oil:.5}},readOnly),/permission/);
  await assert.rejects(call("bake",1,{file:"output"}),/Unknown/);
  await assert.rejects(call("region",1,{edit:"two"}),/Unknown/);
  for(const change of [{master:"c".repeat(64)},{probe:"d".repeat(64)},{controls:["oil"]},{defaults:{seed:7}}]){
    const grant={...config,registered:{...config.registered,...change}};
    await assert.rejects(call("inspect",1,{},grant),/Rediscover/);
    const {identity}=await direct(root,grant,{action:"discover"});
    await assert.rejects(call("inspect",1,{identity},grant),/Unknown saved/);
  }
  await assert.rejects(direct(root,{...config,creativeAuthoring:true},{action:"discover"}),/Conflicting/);
  await assert.rejects(direct(root,{...config,registered:undefined},{action:"discover"}),/Missing/);
  const db=new DatabaseSync(join(root,"workshop.db"));
  db.exec("UPDATE candidates SET checksum='broken'");
  db.close();
  await assert.rejects(call("bake",1),/receipt mismatch/);
});

test("registered option types and bounds are checked before rendering",()=>{
  for(const params of [{auricleDetail:1},{measured:"no"},{variation:2},{seed:.25},{intensity:0},
    {aging:1.5},{skullWidth:-2},{keyAzimuth:Infinity},{skinTransport:1},{cornealGlare:-.001},{lockVariation:1.01}])
    assert.throws(()=>registeredOptions(params),/Invalid|Unknown/);
});

test("new grants opt in to individual expression controls and cannot affect legacy recipes",async t=>{
  const controls=["seed","weathering","freckles","birthmark","oil","strength","auricleDetail",
    "measured","keyAzimuth","intensity","variation","aging","skullWidth","earLength","noseProjection"];
  const policy={master:"a".repeat(64),probe:"b".repeat(64),controls};
  const old=registeredBuilder(policy);
  // Synthetic pre-extension hashes. Any drift also breaks stored revisions.
  assert.equal(old.lock,"de9c9ee924c4a6d82a275650e6ca2ae7ffe4d34f953409ba002b930215df4b84");
  assert.equal(sha(JSON.stringify(old.baseline)),"858a730ee41fb06bc5ee0375c4cc7a553e82d38f56f255202dc28a4ba9be3404");
  assert.equal(sha(JSON.stringify(old.params)),"721fde499e95192c301abb42129de5fb746a85ce99f135c8341571a2ff99e7e1");
  const {options,proof}=old.compile({});
  assert.equal(sha(JSON.stringify(options)),"e8de7139954f04d16ff4fde4a6448e64068c774781d1c679d67f882d8973a149");
  assert.equal(proof.recipeSha256,"f5413a53ec05cdb2d929b6d1eb277555faf36b12367809a63b1666cd2ef5419b");
  assert.equal(Object.hasOwn(options,"expression"),false);
  assert.throws(()=>old.compile({lockVariation:.5}),/Unapproved/);
  assert.throws(()=>registeredBuilder({...policy,defaults:{cornealGlare:.5}}),/Unapproved/);
  const full=registeredBuilder({...policy,controls:["cornealGlare","lockVariation"]});
  assert.deepEqual(full.compile({}).options.expression,{cornealGlare:.5,lockVariation:.5});
  const {call,discovery}=await workshop(t,["cornealGlare"]);
  assert.deepEqual(Object.keys(discovery.builder.params),["cornealGlare"]);
  await assert.rejects(call("author",0,{edit:"denied",params:{lockVariation:.75}}),/Unknown/);
  await call("author",0,{edit:"neutral",params:{}});
  assert.deepEqual((await call("bake",1)).options.expression,{cornealGlare:.5});
  await call("author",1,{edit:"dimmer",params:{cornealGlare:.2}});
  assert.deepEqual((await call("bake",2)).options.expression,{cornealGlare:.2});
});

test("capture inventory never enables unsupported controls in a later session",()=>{
  const inventory=captureControls({eyes:true,color:{references:true}});
  assert.equal(inventory.tearFilm.capability,"lidContact");
  assert.ok(inventory.balance);
  assert.equal(captureControls({color:{}}).balance,undefined);
  assert.equal(captureControls().tearFilm,undefined);
});

// Synthetic calibration and mock origin registry exercise the host boundary.
// These pixels do not qualify an actual subject or demonstrate real provenance.
function mockCalibration(){
  const mesh={positions:[0,0,0,-.02,-.02,0,.02,-.02,0,.02,.02,0,-.02,.02,0],
    normals:Array(5).fill([0,0,1]).flat(),indices:[0,1,2,0,2,3,0,3,4,0,4,1]};
  // Sparse patches for registered head bounds. None occlude the tracked vertex.
  for(const [x,y,z] of [[.074,-.03,0],[-.074,-.03,0],[0,-.032,.096],[.06,.04,.02],[-.06,.04,.02]]){
    const j=mesh.positions.length/3;
    mesh.positions.push(x,y,z,x+.003,y,z,x,y+.003,z);
    mesh.indices.push(j,j+1,j+2);
    mesh.normals.push(0,0,1,0,0,1,0,0,1);
  }
  const subject=sha("mock-identity"),approved=new Map(),images=new Map();
  const cameras=[-.09,.075,.145].map((x,i)=>{
    const bytes=PNG.sync.write({width:128,height:128,data:Buffer.alloc(128**2*4,183+i)});
    const frame=sha(bytes);
    images.set(frame,bytes);
    approved.set(frame,{subject,origin:frame,kind:"independent"});
    return {frame,width:128,height:128,cx:64,cy:64,fx:210,fy:210,eye:[x,0,.6],
      forward:[0,0,-1],right:[1,0,0],down:[0,-1,0]};
  });
  const observations=cameras.map((c,view)=>({view,pixel:[64-210*c.eye[0]/.599,64]}));
  const manifest=Buffer.from(JSON.stringify({subject,kind:"independent",units:"m",pins:[1],holdout:1,
    source:meshDigest(mesh),cameras,tracks:[{vertex:0,observations}]}));
  const masterBytes=Buffer.from(JSON.stringify({head:{scene:{meshes:[mesh]},localVisibility:[]},
    texture:"data:image/png;base64,"+images.values().next().value.toString("base64")}));
  return {master:sha(masterBytes),masterBytes,mesh,manifest,pin:sha(manifest),subject,approved,images};
}
test("a verified preload binds the derived master to inspect, bake and host reopen",async t=>{
  const {root,config,discovery}=await workshop(t);
  const mock=mockCalibration();
  const preload=preloadRegisteredViews(mock);
  const scope=p=>({...config,registered:{...config.registered,...p.registered}});
  const cfg=scope(preload);
  assert.notEqual(preload.registered.master,mock.master);
  assert.equal(sha(preload.masterBytes),preload.registered.master);
  assert.deepEqual(JSON.parse(preload.masterBytes).head.scene.meshes[0],preload.mesh);
  assert.equal(meshDigest(preload.mesh),cfg.registered.views.result);
  const {identity,status}=await direct(root,cfg,{action:"discover"});
  assert.match(status,/Verified multi-view/);
  assert.notEqual(identity,discovery.identity);
  const {proof}=await direct(root,cfg,{action:"author",id:"take",identity,edit:"create",revision:0,params:{}});
  assert.equal(proof.views.source,meshDigest(mock.mesh));
  const bake={action:"bake",id:"take",revision:1,identity};
  assert.deepEqual((await direct(root,scope(preloadRegisteredViews(mock)),bake)).receipt.proof,proof);
  await assert.rejects(direct(root,structuredClone(cfg),bake),/calibrated view binding/);
  await assert.rejects(direct(root,config,bake),/Rediscover/);
  preload.mesh.positions[2]=.008;
  await assert.rejects(direct(root,cfg,bake),/calibrated view binding/);
  assert.throws(()=>preloadRegisteredViews({...mock,fixture:true}),/Independent/);
  assert.throws(()=>preloadRegisteredViews({...mock,master:sha("wrong")}),/source mismatch/);
  assert.throws(()=>preloadRegisteredViews({...mock,pin:sha("wrong")}),/manifest/);
  assert.throws(()=>preloadRegisteredViews({...mock,approved:new Map()}),/origin/);
});
test("document preparation uses the exact fitted mesh and refreshes visibility with neutral controls",async t=>{
  const {root,config}=await workshop(t);
  const mock=mockCalibration(),preload=preloadRegisteredViews(mock);
  const probe=Buffer.alloc(16*8*4,100);
  const registered={...config.registered,...preload.registered,probe:sha(probe)};
  const cfg={...config,registered};
  const {identity}=await direct(root,cfg,{action:"discover"});
  await direct(root,cfg,{action:"author",id:"head",identity,edit:"create",revision:0,params:{}});
  const {receipt}=await direct(root,cfg,{action:"bake",id:"head",revision:1,identity});
  const initial=preparePortrait(registered,preload.masterBytes,probe,receipt);
  assert.equal(initial.evidence.changedVertices,0);
  assert.equal(meshDigest(initial.payload.head.scene.meshes[0]),receipt.proof.views.result);
  assert.equal(initial.payload.head.localVisibility.length,mock.mesh.positions.length/3);
  assert.equal(receipt.proof.views.source,meshDigest(mock.mesh));
  assert.throws(()=>preparePortrait(registered,mock.masterBytes,probe,receipt),/Source asset/);
  const tampered=structuredClone(receipt);
  tampered.proof.views.result=meshDigest(mock.mesh);
  assert.throws(()=>preparePortrait(registered,preload.masterBytes,probe,tampered),/Stale/);
});

test("regional skin and contour authoring require explicit scope and survive a new host",async t=>{
 const names=["cheekVolume","jawBreadth","dermalResponse"];
 const {root,config,discovery,call}=await workshop(t,names);
 const params={cheekVolume:-.41,jawBreadth:.36,dermalResponse:.9};
 await call("author",0,{edit:"regional",params});
 const baked=await direct(root,config,{action:"bake",revision:1,id:"subject",identity:discovery.identity});
 assert.equal(baked.options.intrinsic.dermalResponse,.9);
 assert.equal(baked.options.anatomy.cheekVolume,-.41);
 assert.equal(baked.options.anatomy.jawBreadth,.36);
 const legacy=await workshop(t,["oil"]);
 for(const name of names)await assert.rejects(legacy.call("author",0,{edit:"blocked",params:{[name]:.6}}),/Unknown or unsafe field/);
});
test("small cartilage folds and independent sheen are opt-in and persisted",async t=>{
 const fields=["cartilageDetail","sheenVariation"];
 const {root,config,discovery,call}=await workshop(t,fields);
 await call("author",0,{edit:"detail",params:{cartilageDetail:.8,sheenVariation:.45}});
 const {options}=await direct(root,config,{action:"bake",revision:1,id:"subject",identity:discovery.identity});
 assert.equal(options.intrinsic.sheenVariation,.45);
 assert.equal(options.expression.cartilageDetail,.8);
 const legacy=await workshop(t,["oil"]);
 for(const name of fields)await assert.rejects(legacy.call("author",0,{edit:"blocked",params:{[name]:.1}}),/Unknown or unsafe field/);
});
test("optical controls survive an authorized bake and stay out of existing grants",async t=>{
 const fields=["irisStructure","lidFold","fibreRoughness"];
 const {call}=await workshop(t,fields);
 const params={irisStructure:.61,lidFold:.5,fibreRoughness:.76};
 await call("author",0,{edit:"optics",params});
 assert.deepEqual((await call("bake",1)).options.expression,params);
 const legacy=await workshop(t,["oil"]);
 for(const name of fields)await assert.rejects(legacy.call("author",0,{edit:"blocked",params:{[name]:.1}}),/Unknown or unsafe field/);
});
