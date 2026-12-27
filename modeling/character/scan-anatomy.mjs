import {repairSkin} from "./scan-repair.mjs";
import {chartContinuity} from "./scan-continuity.mjs";
import {reconstructRegions} from "./scan-regions.mjs";
import {stromaRelief} from "./scan-stroma.mjs";
import {fitRegisteredScalp} from "./scan-fit.mjs";
import {fitVault} from "./scan-vault.mjs";
import {separateScalp} from "./scan-scalp.mjs";
import {capturePortrait} from "./scan.mjs";
import {inspectTopology} from "../../dist/geometry.js";
import {fairBoundary} from "./scan-boundary.mjs";
import {reconstructHair} from "./scan-groom.mjs";
import {reconstructEyes} from "./scan-eyes.mjs";
import {refineOrbits,lidContact} from "./scan-orbit.mjs";

// Do not apply head measurements
// to another registration, even if it has the same number of vertices.
export function reconstructAnatomy(bytes,approvedDigest,registration,controls={}){
  const {scene,world}=capturePortrait(bytes,approvedDigest,controls.skin);
  if(registration?.digest!==approvedDigest)
    throw Error("Expected original registered portrait");
  const {eyes,scalp,boundary}=registration;
  const parts=[],next={...world};
  let head=scene.meshes[0],scalpFit;
  if(controls.vault&&!scalp?.coverage)throw Error("Vault requires registered scalp coverage");
  function apply(part){
    head=part.head??head;
    parts.push(part);
    Object.assign(next,part.world);
  }
  if(scalp){
    if(boundary)head=fairBoundary(head,boundary,controls.boundary);
    if(scalp.coverage){
      const skin=next.skinOptics?.[scene.nodes.find(n=>n.meshId===head.id)?.materialId];
      if(!skin)throw Error("Separate scalp requires registered skin optics");
      const result=separateScalp(head,scalp.coverage,controls.scalp);
      head=result.head;
      if(controls.vault){
        const mask=scalp.fitMask??scalp.coverage;
        if(mask.some((w,i)=>w>scalp.coverage[i]))throw Error("Fit outside registered scalp");
        if(Object.hasOwn(controls.vault,"maxMm")){
          const fit=fitRegisteredScalp(head,mask,controls.vault);
          head=fit.head;
          scalpFit=fit.attempts;
        }else head=fitVault(head,mask,controls.vault);
      }
      skin.scalp=result.scalp;
    }
    apply(reconstructHair(head,scalp,controls.hair));
  }
  let junctions;
  if(controls.contact?.tearFilm!==undefined&&(!eyes||!controls.eyes?.refract))throw Error("Tear film requires refracting eyes");
  if(eyes){
    const split=refineOrbits(head,eyes,controls.passes);
    const globes=reconstructEyes(split,eyes,{...controls.eyes,lashes:0});
    if(controls.eyes?.refract&&controls.stroma){
      globes.meshes=globes.meshes.map(m=>{
        if(!/(Iris|Pupil)$/.test(m.id))return m;
        const i=m.id.startsWith("left")?0:1;
        return stromaRelief(m,eyes[i].apex,i*1.74);
      });
    }
    apply(globes);
    next.opticalSampling=true;
  }
  let regional;
  if(registration.surface){
    const fit=reconstructRegions(head,approvedDigest,registration.surface,controls.surface);
    head=fit.head;
    regional=fit.report;
  }
  if(eyes){
    const contact=lidContact(eyes,controls.contact,head);
    junctions=contact.junctions;
    apply(contact);
  }
  let color;
  if(controls.color){
    if(!registration.color)throw Error("Unregistered skin repair");
    const repair=repairSkin(head,scene.materials[0],registration.color,controls.color);
    scene.materials[0]=repair.material;
    color=repair.report;
  }
  if(regional)regional.continuity=chartContinuity(head,scene.materials[0],registration.surface.regions);
  if(!parts.length&&!regional&&!color)throw Error("No registered anatomy");
  const topology=inspectTopology(head);
  if(topology.nonManifoldEdges||topology.boundaryEdges||topology.degenerateFaces||topology.inconsistentEdges)
    throw Error("Rejected capture topology");
  const assembled={...scene,meshes:[head,...parts.flatMap(r=>r.meshes)],
    materials:[...scene.materials,...parts.flatMap(r=>r.materials)],
    nodes:[...scene.nodes,...parts.flatMap(r=>r.nodes)]};
  return {sourceDigest:approvedDigest,scene:assembled,world:next,topology,...(junctions?{junctions}:{}),...(color?{color}:{}),...(regional?{regional}:{}),...(scalpFit?{scalpFit}:{})};
}
