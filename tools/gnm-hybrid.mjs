import {readFileSync as read,writeFileSync as write} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
import {SphereGeometry} from "three";
import {composeAnatomy,reopenAnatomy} from "../modeling/character/clay-composition.mjs";
import {validateScene,exportGLB} from "../dist/index.js";
const dir=process.argv[2],file=n=>join(dir,n),load=n=>JSON.parse(read(file(n+".json")));
const base=load("fitClosed"),donors={google:load("largeFit"),gnm:load("gnmFinal")};
const layers=[{region:"orbit",donor:"google",strength:.75},{region:"cheek",donor:"gnm",strength:.8}];
const t=performance.now(),hybrid=composeAnatomy(base,donors,layers);
console.log({ms:performance.now()-t,peakMiB:process.resourceUsage().maxRSS/1024,gain:hybrid.composition.gain});
const p=base.scene.meshes[0].positions;
for(const row of [...layers.map(l=>[l]),layers]){
  const q=composeAnatomy(base,donors,row).scene.meshes[0].positions;
  const mm=p.map((x,i)=>Math.abs(x-q[i])*1000).filter(x=>x>0);
  console.log(row.map(l=>l.region),mm.length,Math.max(...mm),Math.sqrt(mm.reduce((s,x)=>s+x*x,0)/mm.length));
}
const restored=reopenAnatomy(base,donors,JSON.parse(JSON.stringify(hybrid.composition)));
assert.equal(JSON.stringify(restored)===JSON.stringify(hybrid),true);
function glb(c){
  const meshes=[c.scene.meshes[0]];
  for(const [id,center] of Object.entries(c.landmarks)){
    const s=new SphereGeometry(.245*c.recipe.eyeSpacing,64,48).translate(...center);
    meshes.push({id,positions:Array.from(s.attributes.position.array),normals:Array.from(s.attributes.normal.array),indices:Array.from(s.index.array)});
    s.dispose();
  }
  const scene={...c.scene,version:1,meshes,nodes:meshes.map(({id})=>({id,meshId:id,parentId:null,materialId:"clay",
    transform:{translation:[0,0,0],scale:[1,1,1],rotation:[0,0,0,1],pivot:[0,0,0]}})),
    materials:[{id:"clay",baseColor:[.54,.48,.42],roughness:.86,metallic:0}]};
  validateScene(scene);
  return exportGLB(scene).bytes;
}
const bytes=glb(hybrid);
assert.deepEqual(bytes,glb(restored));
write(file("hybrid.glb"),bytes);
write(file("hybrid.json"),JSON.stringify(hybrid));
write(file("hybrid.recipe.json"),JSON.stringify(hybrid.composition,null,2));
