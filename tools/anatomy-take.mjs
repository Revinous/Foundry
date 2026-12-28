import {readFileSync as read,writeFileSync,mkdirSync} from "node:fs";
import {resolve,join} from "node:path";
import {createHash} from "node:crypto";
import {anatomyMaster,composeAnatomy,reopenAnatomy,surfaceSites,stamp} from "../modeling/character/anatomy-master.mjs";
import {shapeTissue,shapeSupport} from "../modeling/character/clay-aperture.mjs";
import {localVisibility} from "../modeling/character/local-visibility.mjs";
import {knitSurface} from "../viewer/portrait-sweater.mjs";
import {tissueResponse} from "../modeling/character/cheek-response.mjs";
import {jawAttachments,oralLining,lipShelter,lidAttachments} from "../modeling/character/clay-contact.mjs";

export const specialistRanges={
 structure:{cheekMm:[-2,2],templeMm:[-2,2],alarMm:[-2,2]},
 skin:{relief:[0,1.5],oil:[0,1.5],folds:[0,1.5],delight:[0,1.5]},
 groom:{density:[.5,1.5],diameter:[30,120],curl:[0,2],cluster:[0,1],weathering:[0,1],gray:[0,1]}
};
export const refinementDefaults={ear:1,nose:1,cheek:1,wetness:1,reflectance:1,irisContrast:1,knitLoft:1,compression:1};
Object.assign(specialistRanges.structure,{ear:[0,1.5],nose:[0,1.5],cheek:[0,1.5]});
specialistRanges.contact={wetness:[.5,1.5],reflectance:[.5,1.5],irisContrast:[.6,1.3]};
specialistRanges.body={knitLoft:[.2,1.4],compression:[.2,1.4]};
export function proposals(record,controls){
 controls={...refinementDefaults,...controls};
 const used=new Set();
 const result=Object.entries(specialistRanges).map(([owner,ranges])=>{
  const edit={};
  for(const [key,[lo,hi]] of Object.entries(ranges)){
   const value=controls[key];
   if(!Number.isFinite(value)||value<lo||value>hi)throw Error("Unsupported "+key);
   edit[key]=value;used.add(key);
  }
  return {owner,base:record.revision,controls:edit};
 });
 if(Object.keys(controls).some(k=>!used.has(k)))throw Error("Unowned parameter");
 return result;
}
const sha=buf=>createHash("sha256").update(buf).digest("hex");
export function prepare(source,decision,destination){
 const load=file=>JSON.parse(read(join(source,file)));
 const original=load("aperture.json"),manifest=load("manifest.json");
 for(const [k,file] of [["head","aperture.json"],["lids","lids.json"]])
  if(manifest[k]!==sha(read(join(source,file))))throw Error("Changed "+k);
 const face=original.scene.meshes.find(m=>m.id==="face");
 const sites=[];
 for(let i=0;i<face.indices.length/3;i+=17)sites.push({id:"face."+i,mesh:"face",triangle:i,weights:[1/3,1/3,1/3]});
 const basis={assets:Object.entries(manifest).map(([id,sha])=>({id,sha,license:"unknown",scope:"private"})),sites,scale:"canonical"};
 const root=anatomyMaster(original,basis),edits=proposals(root,decision);
 const record=composeAnatomy(root,edits);
 const {localVisibility:priorVisibility,...unshaded}=original;
 const {ear,nose,cheek,...support}=record.edits.structure;
 const next=shapeTissue(shapeSupport(unshaded,support),{ear,nose,cheek});
 next.jaw=jawAttachments(next);
 if(next.tissue){const muscle=tissueResponse(next).step(.25,{jaw:1});
 next.jaw.response=muscle.positions.map((v,i)=>v-next.scene.meshes[0].positions[i]);
 next.jaw.volumes=muscle.volumes;}
 {
  next.oralLining=oralLining(next);
  next.shelter=lipShelter(next.scene.meshes[0],next.oralLining);
  next.localVisibility=localVisibility(next.scene.meshes[0],{occluder:knitSurface(104,40,{loft:0,fold:record.edits.body.compression}),reach:(x,y)=>.019+.043*Math.min(1,Math.max(0,(-y-.078)/.039))});
 }
 const witness=stamp(surfaceSites(next.scene,record.sites));
 next.anatomy={...record.edits,revision:record.revision};
 mkdirSync(destination,{recursive:false});
 const save=(file,bytes)=>writeFileSync(join(destination,file),bytes,{flag:"wx"});
 save("record.json",JSON.stringify(record));
 const reopened=reopenAnatomy(load("aperture.json"),basis,JSON.parse(read(join(destination,"record.json"))),record.revision);
 if(stamp(surfaceSites(next.scene,reopened.sites))!==witness)throw Error("Registration changed");
 for(const [key,file,v] of [["head","aperture.json",next],["lids","lids.json",lidAttachments(next)]]){
  const bytes=JSON.stringify(v);save(file,bytes);manifest[key]=sha(bytes);
 }
 for(const file of ["portrait-groom","portrait-sweater","registered-portrait"]){
  const bytes=read(new URL("../viewer/"+file+".mjs",import.meta.url));save(file+".mjs",bytes);manifest[file==="registered-portrait"?"viewer":file]=sha(bytes);
 }
 save("manifest.json",JSON.stringify({...manifest,revision:record.revision,witness},null,2));
 console.log(record.revision,sites.length,"registered probes",witness);
}
if(process.argv[1]===import.meta.filename){
 const [source,decision,out]=process.argv.slice(2).map(x=>resolve(x));
 prepare(source,JSON.parse(read(decision)),out);
}
