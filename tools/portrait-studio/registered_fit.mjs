import {readFileSync as read,writeFileSync as write} from "node:fs";
import {areasSafe,withNormals} from "../../modeling/character/dense-fit.mjs";
import {oralLining,lipShelter,jawAttachments,lidAttachments,inspectContact} from "../../modeling/character/clay-contact.mjs";
import {localVisibility} from "../../modeling/character/local-visibility.mjs";
import {captureDigest as hash} from "../../modeling/character/scan.mjs";
import {portraitAsset} from "./asset.mjs";
import {PNG} from "pngjs";

const [parent,registration,chart,light,permission,output]=process.argv.slice(2);
const raw=read(parent),solution=read(registration),fit=JSON.parse(solution),png=read(chart);
const link=JSON.parse(read(chart+".json"));
if(link.solution!==hash(solution)||link.chart!==hash(png))throw Error("Mismatched projection");
const {base,control}=JSON.parse(raw),grant=JSON.parse(read(permission));
const face=base.scene.meshes[0];
if(!output.endsWith(".fportrait")||grant.master!==hash(raw)||fit.source!==grant.master||
   grant.scan!==fit.stats.scan||
   !(fit.stats.after.unseenMedianPx<fit.stats.before.unseenMedianPx)||
   fit.positions.length!==face.positions.length||!fit.positions.every(Number.isFinite)||
   !areasSafe(face.positions,fit.positions,face.indices))throw Error("Registration failed");
if(png.length>16000000||png.readUInt32BE(16)!==1440||png.readUInt32BE(20)!==1600)throw Error("Texture dimensions");
PNG.sync.read(png);
const head=structuredClone(base);
head.lashProfile="tapered-v1";
const mesh=withNormals(face,fit.positions);
head.scene.meshes=[mesh];
head.anatomy={skin:{},groom:{},body:{},contact:{}};
head.jaw=jawAttachments(head);
head.oralLining=oralLining(head);
head.shelter=lipShelter(mesh,head.oralLining);
const lids=lidAttachments(head);
head.localVisibility=[...localVisibility(mesh,{rays:96})];
const target={...control,image:hash(png),width:1440,height:1600};
const model={base,control,target,head,lids,texture:"data:image/png;base64,"+png.toString("base64"),
  registration:{capture:fit.capture,source:fit.source,chart:hash(png),material:"projected RGB",credit:grant.credit}};
const bytes=Buffer.from(JSON.stringify(model)),probe=read(light);
const asset=portraitAsset(bytes,probe,{...grant,master:hash(bytes)});
write(output,JSON.stringify(asset),{flag:"wx"});
console.log(asset.subject,JSON.stringify(inspectContact(head)).slice(0,160));
