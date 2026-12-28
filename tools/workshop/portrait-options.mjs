function check(ok,message){if(!ok)throw Error(message)}
const numeric=(value,min,max,unit,description)=>Object.freeze({
  type:unit==="seed"?"integer":"number",default:value,minimum:min,maximum:max,unit,description
});
const amount=description=>numeric(0,0,1,"strength",description);
const bias=description=>numeric(0,-1,1,"relative",description);
const toggle=(value,description)=>Object.freeze({
  type:"boolean",enum:Object.freeze([false,true]),default:value,description
});
export const registeredControls=Object.freeze({
  poreRelief:amount("Anatomically distributed pore pits and fine skin relief. Inspect close up."),
  pigmentVariation:amount("Local melanin-like variation, preserving the original complexion."),
  perfusion:amount("Vary blood coloration at cheeks, ears and nose. Estimated, not body temperature."),
  tissueScatter:amount("Soften hard cheek planes and underlying tissue transitions without changing the skull."),
  lipTransition:amount("Blend the vermilion border and mouth corners into neighboring skin, preserving the oral seam."),
  edgeRecovery:amount("Reconcile side skin with the frontal color and reduce duplicated shading."),
  browBlend:amount("Soften overly defined brow margins while retaining individual hairs."),
  flyawayControl:amount("Reduce the prominence of long loose hairs over the face, retaining the hairstyle."),
  seed:numeric(1,0,4294967295,"seed","Stable identity. Changing this redistributes additional markings and procedural anatomy."),
  weathering:amount("Local skin weathering, relief and pigmentation. Preserve the seed to age the same subject."),
  freckles:amount("Density of additional freckles. Zero preserves the original painted marks."),
  birthmark:amount("Strength of a seeded birthmark on the cheek."),
  oil:amount("Skin oil sheen. Lower for a matte finish, raise to reduce local roughness."),
  strength:numeric(1,0,1,"strength","Intrinsic skin correction. Estimate and remove baked illumination from one frontal reference. Not a measured map."),
  auricleDetail:toggle(false,"Subdivide ear contours locally while preserving original pose controls."),
  measured:toggle(true,"Adapt population skin optical coefficients for diffusion. Not a measurement of this person."),
  keyAzimuth:numeric(.623,-Math.PI,Math.PI,"radians","Direction of the main source in the approved HDR environment probe."),
  intensity:numeric(.34,.001,8,"relative","Shared HDR illumination on skin, corneas and hair. Does not replace the direct key."),
  variation:amount("Seeded individual anatomical variation from the registered resting head."),
  aging:amount("Authored adult aging of the same identity. Normalized progression, not biological years."),
  skullWidth:bias("Narrow or broaden the cranium."),
  earLength:bias("Shorten or elongate the pinna."),
  noseProjection:bias("Retract or project the nose."),
  cornealGlare:numeric(.5,0,1,"strength","Control the reflected highlight on the cornea. Lower for less glassy eyes, raise for more sheen. Neutral at 0.5."),
  sheenVariation:amount("Break up broad waxy reflections using varying cheek and forehead microfacet roughness. Preserve pigmentation and oil elsewhere."),
  dermalResponse:amount("Regional skin response. Raise to couple outdoor weathering to localized pigmentation and folds, and skin oil to forehead, nose and cheek sheen. Zero keeps the legacy surface."),
  cheekVolume:bias("Facial soft tissue. Negative hollows the lower cheeks, positive fills them. Excludes mouth and eyelids."),
  jawBreadth:bias("Narrow or widen the mandibular angles independently of the upper skull. Preserve the central chin."),
  irisStructure:amount("Vary stromal crypts, broken pigment arcs, and the transition into the limbus independently of eye reflections. Preserve gaze and pupil size."),
  lidFold:amount("Add a shallow tapered upper eyelid crease and soft tissue roll following the registered lid, preserving contact at the rim."),
  fibreRoughness:amount("Vary strand highlight width across hair locks and soften bright synthetic streaks. Keeps the existing shape and follicle positions."),
  cartilageDetail:amount("Shape smaller ear folds, inner fork, tragus, notch and concha shadows after subdivision. Distinct from sharpening existing relief."),
  earRelief:amount("Restore local ridges, creases and concha depth from the registered ear curvature. Includes additional contour subdivision."),
  lidContact:amount("Soft shadow from the posed upper eyelid on iris and sclera. Reduce exposed glassy highlights without changing gaze."),
  strandDispersion:amount("Vary the shape, tone, grouping and loose fibres of swept hair and tied locks, preserving roots and endpoints."),
  lockVariation:numeric(.5,0,1,"strength","Vary the flow of neighboring hair locks. Lower for orderly strands, raise to break up repeated sweeps. Neutral at 0.5.")
});

function validate(input) {
  check(input&&Object.getPrototypeOf(input)===Object.prototype,"Invalid registered controls");
  for(const k of Reflect.ownKeys(input)){
    const descriptor=Object.getOwnPropertyDescriptor(input,k);
    check(Object.hasOwn(registeredControls,k)&&descriptor.enumerable&&Object.hasOwn(descriptor,"value"),
      "Unknown registered control");
    const rule=registeredControls[k],v=descriptor.value;
    check(rule.enum?rule.enum.includes(v):Number.isFinite(v)&&v>=rule.minimum&&v<=rule.maximum&&
      (rule.type!=="integer"||Number.isSafeInteger(v)),"Invalid "+k);
  }
}
// Do not add material fields to existing recipes. Only newly authorized
// controls have a baseline or become part of the rendering contract.
const expressionKeys=["cornealGlare","lockVariation"];
const detailKeys=["irisStructure","lidFold","fibreRoughness","cartilageDetail","earRelief","lidContact","strandDispersion"];
const surfaceKeys=["poreRelief","pigmentVariation","perfusion","tissueScatter","lipTransition","edgeRecovery","browBlend","flyawayControl"];
const optional=[...surfaceKeys,...expressionKeys,...detailKeys,"sheenVariation","dermalResponse","cheekVolume","jawBreadth"];
const defaults=Object.fromEntries(Object.entries(registeredControls)
  .filter(([k])=>!optional.includes(k)).map(([k,v])=>[k,v.default]));

export function registeredOptions(params){
  validate(params);
  const {seed,weathering,freckles,birthmark,oil,strength,auricleDetail,measured,keyAzimuth,intensity,
    variation,aging,skullWidth,earLength,noseProjection}={...defaults,...params};
  const enabled=expressionKeys.filter(k=>Object.hasOwn(params,k)).concat(detailKeys.filter(k=>params[k]));
  const surface=Object.fromEntries(surfaceKeys.filter(k=>params[k]).map(k=>[k,params[k]]));
  return {intrinsic:{...surface,seed,weathering,freckles,birthmark,oil,strength,...(params.sheenVariation?{sheenVariation:params.sheenVariation}:{}),...(params.dermalResponse?{dermalResponse:params.dermalResponse}:{})},auricleDetail,measured,
    probe:{keyAzimuth,intensity},anatomy:{seed,variation,aging,skullWidth,earLength,noseProjection,...(params.cheekVolume?{cheekVolume:params.cheekVolume}:{}),...(params.jawBreadth?{jawBreadth:params.jawBreadth}:{})},
    ...(enabled.length?{expression:Object.fromEntries(enabled.map(k=>[k,params[k]]))}:{})};
}


export {defaults,optional,validate};
