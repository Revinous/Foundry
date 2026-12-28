import {Matrix3, Vector3} from "three";
import {meshDigest} from "../../modeling/character/multiview.mjs";
import {captureDigest as hash} from "../../modeling/character/scan.mjs";
import {preloadRegisteredViews} from "../workshop/registered.mjs";
import {portraitAsset} from "./asset.mjs";

// Host registration and image approvals come from outside the capture directory.
// Do not identify people, infer scale, or project a different person's scan.
export function registeredCapture(master, probe, raw, frames, registration, dense) {
  const {subject,approved,rotation,translation,metersPerUnit,pairs,grant}=registration;
  if (hash(master)!==grant.master || hash(raw)!==registration.capture ||
      (dense ? hash(dense)!==registration.dense : registration.dense!==undefined))
    throw Error("Source binding");
  const record=JSON.parse(raw), points=dense?JSON.parse(dense):record;
  if(record.format!=="foundry-camera-set/1" || record.material!==null ||
     record.cameras.length!==3 || record.holdout!==2 || (dense && points.source!==hash(raw)))
    throw Error("Camera set");
  const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
  if(!vector(rotation,9)||!vector(translation,3)||!Number.isFinite(metersPerUnit)||metersPerUnit<=0)
    throw Error("Missing surveyed transform");
  const R=new Matrix3().set(...rotation),unit=R.clone().transpose().multiply(R);
  if(Math.abs(R.determinant()-1)>1e-6||unit.elements.some((v,i)=>Math.abs(v-Number(i%4===0))>1e-6))
    throw Error("Not a rotation");
  function rotate(v){
    if(!vector(v,3))throw Error("Invalid rig coordinates");
    return new Vector3(...v).applyMatrix3(R);
  }
  const cameras=record.cameras.map((c,i)=>{
    const auth=approved.get(c.frame),o=record.origins[i];
    if(!auth || auth.subject!==subject || auth.origin!==o.photo || auth.calibration!==o.calibration)
      throw Error("Camera authority mismatch");
    return {...c,eye:rotate(c.eye).multiplyScalar(metersPerUnit).add(new Vector3(...translation)).toArray(),
      right:rotate(c.right).toArray(),down:rotate(c.down).toArray(),forward:rotate(c.forward).toArray()};
  });
  const used=new Set();
  const tracks=pairs.map(({vertex,index})=>{
    if(!Number.isSafeInteger(index)||!points.landmarks[index]||used.has(index))throw Error("Correspondence");
    used.add(index);
    const {pixels}=points.landmarks[index];
    if(pixels.length!==3)throw Error("Incomplete track");
    return {vertex,observations:pixels.map((pixel,view)=>({view,pixel}))};
  });
  const source=meshDigest(JSON.parse(master).head.scene.meshes[0]);
  const manifest=Buffer.from(JSON.stringify({source,subject,cameras,tracks,kind:"independent",units:"m",holdout:2}));
  const fit=preloadRegisteredViews({master:grant.master,masterBytes:master,subject,
    pin:hash(manifest),manifest,images:frames,approved});
  const asset=portraitAsset(fit.masterBytes,probe,{...grant,...fit.registered});
  return {asset,receipt:{...fit.registered.views,capture:hash(raw),material:"unchanged"}};
}
