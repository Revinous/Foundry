// Trusted hosts pin the registered geometry/texture bundle and RGBE probe.
// The model receives numbers and switches only, never paths or shader code.
import {check,digest,key,sha} from "../organic/evidence.mjs";
import {fitRegisteredViews,meshDigest} from "../../modeling/character/multiview.mjs";

// Only the trusted host has the separate origin register, source mesh and
// approved PNG bytes. Reopening repeats verification from those inputs.
// A serialized receipt or model-generated "verified" flag is not authority.
const boundViews=new WeakMap();
export function preloadRegisteredViews({master,masterBytes,manifest,pin,subject,approved,images,fixture}){
  check(digest(master)&&fixture===undefined,"Independent calibrated sources required");
  check(masterBytes instanceof Uint8Array&&sha(masterBytes)===master,"Registered source mismatch");
  const payload=JSON.parse(new TextDecoder().decode(masterBytes));
  const mesh=payload.head.scene.meshes[0];
  const fitted=fitRegisteredViews(mesh,manifest,{pin,subject,approved,images});
  check(fitted.receipt.kind==="independent","Independent calibrated sources required");
  const views=Object.freeze({originalMaster:master,...fitted.receipt});
  payload.head.scene.meshes[0]=fitted.mesh;
  const bytes=Buffer.from(JSON.stringify(payload));
  const derived=sha(bytes);
  boundViews.set(views,{derived,mesh:fitted.mesh,bytes});
  return {mesh:fitted.mesh,masterBytes:bytes,registered:{master:derived,views}};
}

export function verifyRegisteredViews({master,views}){
  if(views===undefined)return;
  const binding=boundViews.get(views);
  check(binding&&binding.derived===master&&sha(binding.bytes)===master&&meshDigest(binding.mesh)===views.result,
    "Missing or stale calibrated view binding");
}

import {registeredOptions,registeredControls,defaults,optional,validate} from "./portrait-options.mjs";
export {registeredOptions,registeredControls};
export function registeredBuilder({master,probe,controls,defaults:initial={},views}){
  check(digest(master)&&digest(probe),"Missing registered portrait or HDR fingerprint");
  verifyRegisteredViews({master,views});
  check(Array.isArray(controls)&&controls.length&&new Set(controls).size===controls.length&&
    controls.every(k=>typeof k==="string"&&Object.hasOwn(registeredControls,k)),
    "Invalid registered control grant");
  validate(initial);
  const baseline={...defaults,...initial};
  for(const k of optional){
    if(controls.includes(k))baseline[k]??=registeredControls[k].default;
    else check(!Object.hasOwn(initial,k),"Unapproved registered default");
  }
  const params=Object.fromEntries([...controls].sort().map(k=>[k,{...registeredControls[k],default:baseline[k]}]));
  const lock=key({version:1,master,probe,baseline,params,...(views?{views}:{})});
  return {
    lock,params,baseline,
    description:"Editable registered portrait. Numeric edits rebuild a recipe from the original master. Inspect and render each revision before retaining it.",
    compile(values){
      verifyRegisteredViews({master,views});
      validate(values);
      for(const k of Object.keys(values))check(Object.hasOwn(params,k)||values[k]===baseline[k],"Unapproved registered edit");
      const options=registeredOptions({...baseline,...values});
      return {options,proof:{kind:"registered-portrait-v1",master,probe,...(views?{views}:{}),
        recipeSha256:key({version:1,master,probe,options})}};
    }
  };
}
