import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {validateBytes} from "gltf-validator";
import {AnimationMixer,LoopOnce,Vector3} from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {samplePose,parseScene,serializeScene} from "../dist/index.js";
import {openGNM,gnmSha} from "../modeling/character/gnm-head.mjs";

const dir=process.env.FOUNDRY_GNM_STUDY;
const start={ms:0,expression:[],rotations:Array(12).fill(0),translation:[0,0,0]};
const end={ms:500,expression:Array(383).fill(0),rotations:[.02,.1,0,.08,.13,.002,0,.12,.03,.02,-.1,0],translation:[.01,-.03,.03]};
for(const i of [44,145,256,355,382])end.expression[i]=.25;
const track={frame:"canonical",sha256:gnmSha,identity:[.1,.3],keys:[start,end]};

test("GNM split seams, editable regional PBR and standard morphs replay in Three and Foundry",{skip:!dir},async()=>{
 const provider=openGNM(readFileSync(join(dir,"gnm_head.npz")));
 const input={...track,identity:JSON.parse(readFileSync(join(dir,"gnmFinal.recipe.json"))).identity};
 const opts={materials:{iris:{baseColor:[.024,.07,.1]}},timesMs:[125,250,375]};
 const clip=provider.exportPerformance(input,opts);
 const {scene,glb,revision,groups}=clip;
 const validation=await validateBytes(glb);
 assert.equal(validation.issues.numErrors,0);
 assert.equal(validation.issues.numWarnings,0);
 assert.equal(scene.materials.length,11);
 assert.equal(scene.meshes.length,17);
 assert.equal(scene.meshes.reduce((n,m)=>n+m.indices.length/3,0),35324);
 const regions=provider.performance(input,0).regions;
 for(const id of ["upperLip","lowerLip","mouth"]){
  const full=new Set(regions[id].face);
  assert.ok(groups.find(g=>g.material===id).vertices.every(v=>full.has(v)));
 }
 assert.equal(clip.scaleBasis,"canonical-63mm");
 const same=provider.reopenPerformance(new Uint8Array(glb),revision);
 assert.deepEqual(same.glb,glb);
 const playback=parseScene(serializeScene(same.scene));
 const external=await new GLTFLoader().parseAsync(glb.buffer,"");
 const mixer=new AnimationMixer(external.scene);
 const action=mixer.clipAction(external.animations[0]);
 action.clampWhenFinished=true;action.setLoop(LoopOnce,1).play();
 let error=0;
 for(const ms of [0,125,250,375,500]){
  const exact=provider.performance(input,ms),replay=samplePose(playback,"head",ms);
  mixer.setTime(ms/1000);
  const point=new Vector3();
  for(const [i,g] of groups.entries()){
   const mesh=external.scene.children[i],attribute=mesh.geometry.attributes.uv;
   assert.equal(mesh.material.name,g.material);
   if(g.material==="iris")assert.deepEqual(mesh.material.color.toArray(),opts.materials.iris.baseColor);
   if(g.material==="eyeShell")assert.equal(mesh.material.transmission,1);
   assert.equal(attribute.count,g.vertices.length);
   const source=exact.scene.meshes.find(m=>m.id===g.source);
   const baked=replay.meshSamples.find(row=>row.meshId===g.id).positions;
   for(let j=0;j<g.vertices.length;j++){
    mesh.getVertexPosition(j,point);
    for(let k=0;k<3;k++){
     const value=source.positions[3*g.vertices[j]+k];
     error=Math.max(error,Math.abs(point.getComponent(k)-value),Math.abs(baked[j*3+k]-value));
    }
   }
  }
 }
 assert.ok(error<1e-6);
 console.log({revision,bytes:glb.length,error});
 same.recipe.track.keys[1].translation[0]+=.007;
 const changed=provider.exportPerformance(same.recipe.track,opts);
 assert.notEqual(changed.revision,revision);
 assert.deepEqual(changed.scene.materials,scene.materials);
 assert.deepEqual(changed.groups,groups);
 const copy=glb.slice();copy[copy.length-1]^=1;
 assert.throws(()=>provider.reopenPerformance(copy,revision),/Stale/);
 assert.throws(()=>provider.exportPerformance(input,{timesMs:[900]}));
 assert.throws(()=>provider.exportPerformance(input,{materials:{gums:{baseColor:[1,2,3]}}}));
 assert.throws(()=>provider.exportPerformance(input,{materials:{iris:{id:"pupil"}}}));
 assert.throws(()=>provider.exportPerformance(input,{materials:{freckles:{}}}));
});
test("registration travels with the underlying identity and survives a private editable round trip",{skip:!dir},()=>{
 const provider=openGNM(readFileSync(join(dir,"gnm_head.npz")));
 const read=name=>JSON.parse(readFileSync(join(dir,name+".json")));
 const {recipe,scene}=read("gnmFinal"),pair={source:read("../gnmIdentity"),target:read("../reference")};
 const actor=provider.registerPerformance(recipe,pair);
 const input={...track,identity:recipe.identity};
 const neutral=actor.performance(input,0);
 let error=0;
 for(const [i,m] of scene.meshes.entries())for(const [j,x] of m.positions.entries()){
  error=Math.max(error,Math.abs(x-neutral.scene.meshes[i].positions[j]));
 }
 assert.ok(error<1e-6);
 const clip=actor.exportPerformance(input);
 assert.equal(clip.recipe.registration,neutral.registration);
 assert.equal(clip.recipe.track.frame,"canonical");
 assert.throws(()=>actor.performance(track,0));
 assert.throws(()=>actor.performance({...input,frame:"provider"},0));
 assert.throws(()=>provider.registerPerformance(recipe,{source:pair.target,target:pair.source}));
 assert.throws(()=>provider.reopenPerformance(clip.glb,clip.revision));
 assert.equal(provider.registerPerformance(recipe,pair).reopenPerformance(clip.glb,clip.revision).revision,clip.revision);
 console.log("Fitted pose drift m",error);
});
