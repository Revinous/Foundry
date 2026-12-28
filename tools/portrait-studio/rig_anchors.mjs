import {readFileSync as read,writeFileSync as write} from "node:fs";
import {intersections} from "../../modeling/character/dense-fit.mjs";
import {captureDigest} from "../../modeling/character/scan.mjs";
const [path,out]=process.argv.slice(2);
const data=read(path),{base,control}=JSON.parse(data),face=base.scene.meshes[0];
if(control.width!==720||control.height!==800||control.landmarks.length!==478)throw Error("Rig control required");
const hits=intersections(face,control.landmarks.slice(0,468).map(([x,y],id)=>({id,x:x*720,y:y*800})),360,400,400/Math.tan(19*Math.PI/360));
write(out,JSON.stringify({source:captureDigest(data),detector:control.detector,hits,positions:face.positions,indices:face.indices,xy:control.landmarks.map(([x,y])=>[x*720,y*800])}),{flag:"wx"});
console.log(hits.length);
