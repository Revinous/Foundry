// Local, opt-in Workshop adapter. Organic sources are production builders,
// not Studio recipes. Never mix their revisions with a Studio scratch DB.
import {physicsGuide,inspectPhysics,applyPhysics} from "./creative-physics.mjs";
import {editGuide,inspectCreative,applyEdit} from "./creative-edit.mjs";
import {buildGuide,applyBuild} from "./creative-build.mjs";
import {types} from "node:util";
import {portraitPolicy,regionCatalog,regionPatch,measurePortrait,bindPortrait,checkRegion,checkDetail} from "./portrait.mjs";
import {DatabaseSync} from "node:sqlite";
import {registeredBuilder} from "./registered.mjs";
import {createProduction} from "../../dist/index.js";
import {validateWorld} from "../offline/film-plan.mjs";
import {contextFor} from "../organic/review.mjs";
import {check,key,sha,text} from "../organic/evidence.mjs";
import {environment} from "../../examples/realism/environment.mjs";
import {coast} from "../../examples/realism/coast.mjs";
import {meadow} from "../../examples/realism/meadow.mjs";
import {patch} from "../../examples/realism/patch.mjs";
import {humanoid} from "../../examples/realism/humanoid.mjs";
import {performance} from "../../examples/realism/performance.mjs";
import {timepiece} from "../../examples/realism/timepiece.mjs";

const number=(minimum,maximum,type="number")=>({type,minimum,maximum});
const pick=(...values)=>({enum:values});
const seed=number(0,4294967295,"integer");
const unit=(minimum,maximum,unit,description)=>({...number(minimum,maximum),unit,description});
const grade={exposureEV:number(-4,4),warmth:number(-1,1),tint:number(-1,1),contrast:number(.5,1.8),
  saturation:number(0,2),rolloff:number(.15,.85),black:number(0,.05),vignette:number(0,.6)};
// Direction controls are kept out of geometry builders. Preserve authored
// defaults when omitted, including animated look keys and time samples.
const lamps={
  lightKey:unit(.15,2.5,"intensity","Main softbox intensity"),
  lightFill:unit(.04,1.6,"intensity","Broad fill for shadow separation"),
  lightRim:unit(0,2,"intensity","Edge light for silhouette and metal reflections"),
  lightPitch:unit(5,85,"degrees","Key elevation"),
  lightSoftness:unit(.08,1,"fraction","Larger area source and wider highlights"),
};
const studio={...lamps,lightYaw:unit(-180,180,"degrees","Key azimuth")};
const daylight={
  sunPower:unit(.4,3,"intensity","Direct daylight independent of diffuse sky"),
  skyTurbidity:unit(2,7,"ratio","Aerosol content. Low for clear daylight"),
  waterRoughness:unit(.015,.35,"fraction","Surface microfacet roughness independent of wave geometry"),
};
const exterior={...grade,seed,cloudDepth:unit(0,1,"mix","Break flat cloud bands with irregular overlapping banks and directional shading. Requires positive clouds."),detail:{...pick("preview","production"),
    description:"Preview retains the small legacy fixture. Production enables population and terrain controls and increases native geometry."},
  sunYaw:number(-360,360),sunPitch:number(.1,90),clouds:number(0,1),sunRadius:unit(.2,10,"degrees","Solar disc radius")};
const shore={...exterior,...daylight,waterShelter:unit(0,1,"strength","Damp high-frequency capillary waves on sheltered water and retain coherent reflected shapes"),stoneGrain:unit(0,1,"strength","Production. Mineral color variation and broader wet-rock highlights"),shoreFilm:unit(0,1,"coverage","Production. Patchy darkening and wet gloss on exposed damp shoreline stone"),wind:number(0,3),view:pick("travel","wide","bank","gust"),
  wetBand:unit(.04,1,"m","Production. Height of wet soil transition and strand debris")};
const actor={roomLight:unit(0,1,"strength","Use a daylight window, frame-shaped catchlights, color bounce and a softly lit interior instead of dark studio lighting"),backdrop:{...pick("open","shielded"),description:"Shielded flags out bright softboxes in the shot across the camera move."},...grade,variant:pick("amber","cedar"),detail:pick("preview","portrait"),
  light:number(-360,360),shutter:number(0,360)};
// Gate scalar parameters here. Builder validation still runs after merging
// overrides. No arbitrary imports, paths, object graphs or executable code.
const builders=new Map([
  ["timepiece",{build:timepiece,description:"Mechanical dial with swept hands, visible counter-rotating gear train and polished bezel",
    params:{...studio,...grade,dialRoughness:unit(.12,.75,"fraction","Enamel highlight width"),gearRoughness:unit(.1,.58,"fraction","Brass tooth and spoke finish"),dial:pick("ivory","midnight"),finish:pick("gold","steel"),
      diameterMM:unit(18,600,"mm","Case diameter. Scales the entire movement."),
      elapsed:unit(0,43200,"s","Starting time from twelve o'clock"),
      speed:unit(.1,60,"multiplier","Rate of all hands and meshed gears relative to real time"),
      polish:unit(0,1,"strength","Bezel and spoke polish, from satin to mirror"),
      oblique:unit(-60,60,"degrees","Camera yaw relative to the dial")}}],
  ["patch",{build:patch,description:"Material swatch, UV seam, bend, light and camera",
    params:{...grade,wetFilm:unit(0,1,"coverage","Spatially linked wet patches on a UV test swatch, with darker diffuse and smoother gloss"),material:pick("wet","cloth"),distance:number(.01,1000),oblique:number(-360,360)}}],
  ["environment",{build:environment,description:"Mountain forest, lake water, shore and wind",
    params:{...shore,treeLine:unit(.01,400,"m","Must be below snowLine"),snowLine:number(.01,400),
      alpineDetail:unit(0,1,"strength","Production. Refine upper ridges and break the regular water ripple field with wind shelter for sharper reflections"),
      branchDetail:unit(0,1,"strength","Production. Tapered roots and timber, needle sprays and naturally open mature crowns. Pair with fine needles."),
      succession:unit(0,1,"strength","Production. Age cohorts, asymmetric crown growth, broken leaders and shade-dependent forest floor"),
      needles:{...pick("spray","fine"),description:"Production. Fine replaces the nearest conifer fans with twig and needle clusters, keeping the same distant stand."},
      moss:unit(0,1,"coverage","Production. Cushions on damp stones, litter and fine bank undergrowth"),
      cushion:unit(0,1,"strength","Production. With positive moss, form round cushions rooted to the surveyed rock. Higher values raise the lobes."),
      canopy:unit(0,1,"strength","Production. Join sprays, vary crown shape and reduce distant stippling. Pairs with fine needles."),
      wetRoughness:unit(.1,.6,"fraction","Production. Wet gneiss roughness, lower for localized reflections"),
      sky:unit(.25,2,"multiplier","Diffuse skylight, raising this opens shadow detail"),
      haze:unit(.0001,.01,"inverse metres","Atmospheric extinction, lower for clear peaks"),
      ripple:unit(.05,1,"multiplier","Reduce short ripples for clearer reflections without removing the swell"),
      treeDensity:unit(0,1.5,"multiplier","Production. Recruitment before spacing competition"),
      maturity:unit(0,1,"fraction","Production. Probability of a mature tree"),
      firShare:unit(0,1,"fraction","Production. Fir preference versus spruce"),
      clearingX:unit(-100,100,"m","Production. Clearing centre east offset, requires clearingRadius"),
      clearingDepth:unit(0,200,"m","Production. Clearing centre along negative Z, requires clearingRadius"),
      clearingRadius:unit(0,50,"m","Production. Remove stems and bushes inside a circle")}}],
  ["coast",{build:coast,description:"Tidal water, headland, coastal erosion and wind",params:{...shore,
      seaWear:unit(0,1,"strength","Production. Seat jutting shelves on sloped shorelines, erode distant peaks and soften repeated stepped cliff profiles"),
      strata:unit(0,1,"strength","Production. Bed-aligned outcrops, mineral erosion and waterline weathering"),
      fracture:unit(0,1,"strength","Production. Intersecting basalt joints and ledge erosion"),
      weathering:unit(0,1,"fraction","Production. Cross-cut the exposed scarp, split shore slabs and reveal mineral and algal bands at the tide line"),
      abrasion:unit(0,1,"fraction","Production. Wave-rounded joints, granular broken cliff edges and softer splash-line highlights"),
      shingle:unit(0,1,"coverage","Production. Exposed grit, dark tide deposits and shell fragments on the strand"),
      tideDetail:unit(0,1,"strength","Production. Sheltered wavelets around rocks, clearer shallows and sharper reflections"),
      wrack:unit(0,2,"multiplier","Production. Stranded kelp at wet margin")}}],
  ["meadow",{build:meadow,description:"Grass, wildflowers, local wind and sun",
    params:{...exterior,density:number(.1,2),flowers:number(0,2),wind:number(0,2),
      posts:number(2,35,"integer"),focusDistance:unit(.4,25,"m","Focal plane from lens"),
      apertureMM:unit(0,16,"mm","Lens radius, smaller for sharper foreground and hedgerow. Default 8.3"),
      fenceSetback:unit(0,1.5,"m","Production. Set the fence farther back with pinned joints inside posts"),
      branching:unit(0,1,"fraction","Production. Split distant hedge crowns into leafy twig sprays"),
      patchiness:unit(0,1,"fraction","Production. Clump grass and seed heads into patches with irregular gaps"),
      petalDetail:unit(0,1,"strength","Production. Rounded translucent petal rims and finer stems, grass and background crowns"),
      phenology:unit(0,1,"strength","Production. Blade posture, poppy outline, local flowering age and gust response"),
      petalFold:unit(0,1,"fraction","Production. Asymmetric folded blooms, curved stems and attached sepals"),
      botanicalDetail:{...pick("standard","fine"),
        description:"Production. Fine adds broken leafy margins, curved windblown grass and tilted, translucent poppies with sepals and stamens. Higher geometry cost."},
      bloom:unit(0,1,"fraction","Production. Flower season from buds through seed heads"),
      hedge:unit(0,2,"multiplier","Production. Rooted hedgerow density")}}],
  ["humanoid",{build:humanoid,description:"Portrait, skin, hair, blink and expression",
    params:{...actor,seed,angle:number(-180,180),travel:number(-180,180),groom:pick("knot","crop"),
      gazeYaw:unit(-20,20,"degrees","World-space gaze toward a shared target, near the camera angle for eye contact"),
      portraitScale:unit(1,2.6,"ratio","Move in for a face inspection. Lock to 1 for the original shot."),
      facialPlanes:unit(0,1,"strength","Sculpt nasal wings and transition, cheek planes, jaw support and relaxed mouth contour. Whole v2 portrait."),
      skinResponse:unit(0,1,"strength","Regional skin and lip color, skin microrelief and surface sheen on face and neck. Whole v2 portrait."),
      windowFocus:unit(0,1,"strength","Concentrate part of existing roomLight into a small pane. Changes actual directionality, edge contrast and natural eye reflections. Zero keeps broad light."),
      ocularDetail:unit(0,1,"strength","Shape the iris relief, limbal falloff, optical dome and moving wet margin. Requires eyeResponse. No painted highlights."),
      dermalDetail:unit(0,1,"strength","Vary cheek and nose pigmentation, pore scale and regional oil response. Use with skinResponse for spatial gloss."),
      lockVariation:unit(0,1,"strength","Break up regular comb lines with uneven clumps, crossing guides, raised flyaways and fine temple wisps. Use with fiberResponse."),
      clothEase:unit(0,1,"strength","Compress the rolled collar, drape the shoulders, wrinkle the fine knit across the chest. Preserves trim."),
      poreRelief:unit(0,1,"strength","Anatomical surface height atlas with irregular pores, nasolabial transitions and periorbital fine creases. Use with skinResponse."),
      referenceFit:unit(0,1,"strength","Fit neutral canthi, jaw, nasal root and width and mouth to sparse measured proportions. Use partial fit to preserve the character. Does not import images."),
      skinSample:{...pick("off","Skin1","Skin2"),description:"Measured RGB volume. Skin1 absorbs more blue, Skin2 scatters more. Set skinTransport above zero with either sample, zero with off."},
      skinTransport:unit(0,1,"strength","Contribution of measured absorption and reduced scattering. Requires Skin1 or Skin2. At 1 their coefficients replace the grey diffusion length."),
      follicleFit:unit(0,1,"strength","Regional follicle groups, spacing and shaft calibre from trichoscopy. Requires fiberResponse or hairDynamics."),
      lidContour:unit(0,1,"strength","Taper wet edges and vary the upper tarsal fold and lower lid contact. Use continuous orbital skin."),
      nasalForm:unit(0,1,"strength","Round the nasal dome and alar wings with a recessed nostril sill, columella and philtrum. Retains tip position."),
      lipRoll:unit(0,1,"strength","Blend upper lip lobes, paired lower cushions, fine furrows and vermilion edges. Retains the contact line and double peak."),
      strandSpread:unit(0,1,"strength","Individually distribute follicles, lengths, curl and fine flyaways within the tied or cropped groom. Use with fiberResponse."),
      hairDynamics:unit(0,1,"strength","Damped gravity, inertia, gusts and approximate contact across the groom. Use fiberResponse for native hair and hairWind for a side gust."),
      hairWind:unit(-1,1,"strength","Signed gust. Negative blows left. Drives the whole dynamic groom when hairDynamics is enabled, otherwise only temple locks of a knot."),
      softTissue:unit(0,1,"strength","Contour the continuous cheek, nasal root, lip cushion and chin. Higher values soften the cheek shelf, bring the chin forward and soften the jaw angle. Preserve the eye centers and nasal tip."),
      orbitalSkin:{...pick("separate","continuous"),
        description:"Closed facial skin from cheeks and brow to moving eyelid margins. Choose continuous for a seamless eye socket, separate for legacy portraits."},
      eyeResponse:unit(0,1,"strength","Balance the iris, sclera, cornea, lid and tear edges under scene lighting. Whole v2 portrait."),
      knitResponse:unit(0,1,"strength","Relax the shoulders, vary collar compression and break up the regular sweater ribs. Whole v2 portrait."),
      fiberResponse:unit(0,1,"strength","Break up patterned locks and vary groom fibers. Adds render cost. Whole v2 portrait."),
      bowHeight:unit(0,3,"mm","Set the strength of the two peaks of the upper lip relative to the central dip"),
      lowerCushion:unit(0,2.5,"mm","Project the paired pads of the lower lip forward without opening the contact line"),
      fullness:unit(.8,1.38,"ratio","Scale lip fullness relative to the neutral mouth profile"),
      vermilion:unit(0,1,"strength","Model the upper lip bow, lower lip cushion and moist inner border"),
      complexion:unit(0,1,"strength","Regional skin warmth, reduced uncorrelated pore noise and softer cheek transitions"),
      portraitAnatomy:unit(0,1,"strength","Blend eye rims and orbital tissue, shape the nose and mouth, soften skin transitions, and graduate the hairline"),
      expression:unit(0,1,"strength","Connect squint, cheek lift, asymmetric lips and regional skin response"),
      eyeClarity:unit(0,1,"fraction","Corneal curvature, iris contrast, relaxed eyelid and tear contours"),
      facialDetail:unit(0,1,"fraction","Rounded nasal and cheek contours, softer lip edges and regional complexion"),
      looseHair:unit(0,1,"fraction","Break up the hairline, glossy locks, knot and beard with independent wisps"),
      knitDepth:unit(0,1,"fraction","Interlocking yarn, shoulder folds and raised ribs"),
      windowLight:unit(0,1,"fraction","More directional studio key and reduced fill and reflections"),
      blinkMs:number(120,1840),smile:number(-4,6),jawOpen:number(0,1.85),scatter:number(.1,4)}}],
  ["performance",{build:performance,description:"Full body carry, stepping, hand contact and camera",
    params:{...lamps,...actor,tailoring:unit(0,1,"fraction","Tailored fabric under tension, fewer regular ripples with inside folds from joint motion"),view:pick("hands","wide"),yaw:number(-180,180),height:number(1.53,1.98),
      naturalPose:unit(0,1,"strength","Bend toward the vessel, relax the free arm, load one shoulder, follow the grasp with the head and pull knit into the armholes"),
      load:unit(0,1,"strength","Kinematic shoulder, torso, finger pad pressure and clothing response. Use with wrapped grip"),
      gripStyle:{...pick("straight","wrapped"),description:"Wrapped adds articulated fingers, opposing thumb, fitted wrists and a relaxed free hand"},
      drape:unit(0,1,"strength","Asymmetric shoulder, elbow, hip and knee folds driven by joint bend"),
      weightShift:unit(0,1,"strength","Lateral pelvis transfer toward the planted foot and torso counterbalance"),
      step:number(.229,.32),lift:number(.09,.225),durationMs:number(2000,10000,"integer")}}],
]);
const validId=v=>typeof v==="string"&&/^[A-Za-z0-9_.-]{1,96}$/.test(v);

function fields(input,names) {
  check(input&&typeof input==="object"&&!types.isProxy(input)&&
    Object.getPrototypeOf(input)===Object.prototype,"Expected a plain object");
  const out={};
  for(const k of Reflect.ownKeys(input)){
    const field=Object.getOwnPropertyDescriptor(input,k);
    check(typeof k==="string"&&names.includes(k)&&field.enumerable&&
      Object.hasOwn(field,"value"),"Unknown or unsafe field");
    out[k]=field.value;
  }
  return out;
}
function parameters(builder,input,stage,available){
  const spec=available.get(builder);
  check(spec,"Unknown organic builder");
  const rules={...spec.params,...stage?.controls};
  const values=fields(input,Object.keys(rules));
  for(const [k,v] of Object.entries(values)){
    const rule=rules[k];
    if(k==="workshop"&&rule.type==="operations"){
      check(Array.isArray(v)&&v.length>0&&v.every(item=>item&&typeof item.op==="string"),
        "Expected ordered Workshop operations");
      continue;
    }
    check(rule.enum?rule.enum.includes(v):
      Number.isFinite(v)&&v>=rule.minimum&&v<=rule.maximum&&
      (rule.type!=="integer"||Number.isSafeInteger(v)),"Invalid "+k);
  }
  return values;
}
async function compile(builder,params,stage,portraitVersion=2,available=builders) {
  if(builder==="registeredPortrait"){
    const source=available.get(builder);
    check(source,"No registered portrait grant");
    return source.compile(params);
  }
  const options=parameters(builder,params,stage,available);
  if(stage?.resolve)stage=await stage.resolve(options);
  // Lighting belongs to the shot. The identity and pose builders reject non-anatomical keys.
  const {workshop,roomLight,lightKey,lightFill,lightRim,lightPitch,lightSoftness,lightYaw,
    sunPower,skyTurbidity,waterRoughness,...builderOptions}=options;
  if(builder==="humanoid")builderOptions.version=portraitVersion;
  const {scene:base,cut,world,ecology,landmarks,controls,capture}=await available.get(builder).build(builderOptions);
  for(const [field,value] of Object.entries({key:lightKey,fill:lightFill,rim:lightRim,
    keyPitch:lightPitch,softness:lightSoftness,keyYaw:lightYaw})){
    if(value===undefined)continue;
    for(const shot of cut.shots){
      check(shot.look?.length,"No editable lighting rig");
      for(const look of shot.look)look[field]=value;
    }
  }
  if(sunPower!==undefined)world.power=sunPower;
  if(skyTurbidity!==undefined)world.turbidity=skyTurbidity;
  if(waterRoughness!==undefined){
    const surfaces=base.materials.filter(m=>world.water?.includes(m.id));
    check(surfaces.length,"Missing water surface");
    for(const surface of surfaces)surface.roughness=waterRoughness;
    // The source cut references the unedited scene. Rebind after the material edit.
    cut.revision=(await createProduction(base)).revision;
  }
  if(roomLight)world.roomLight=roomLight;
  if(params.cloudDepth){
    check(world.clouds>0,"Cloud depth requires cloud cover");
    world.cloudDepth=params.cloudDepth;
  }
  if(params.waterShelter){
    const id=world.water?.[0], waves=world.relief?.[id];
    check(waves,"Missing water microrelief");
    const coverage=params.waterShelter;
    waves.cycles=Math.max(1,Math.round(waves.cycles*(1-.55*coverage)));
    waves.scale*=1-.72*coverage;
    waves.angle=18*coverage;
  }
  if(params.stoneGrain){
    check(params.detail==="production","Mineral controls require production");
    (await createProduction(base)).compile(cut);
    world.pigment??={};
    for(const m of base.materials.filter(m=>["shale","granite","wet-gneiss","basalt","brine"].includes(m.id))){
      world.pigment[m.id]={strength:.55*params.stoneGrain,cycles:22,seed:382};
      m.roughness+=Math.max(0,.32-m.roughness)*params.stoneGrain;
    }
    // The cut was authored against the old revision. Validate and rebind below.
    cut.revision=(await createProduction(base)).revision;
  }
  if(params.shoreFilm){
    const ids=base.materials.map(m=>m.id).filter(id=>["wet-gneiss","brine"].includes(id));
    check(ids.length>0&&params.detail==="production","Expected a damp production substrate");
    world.wetFilm=Object.fromEntries(ids.map(id=>[id,{strength:params.shoreFilm,cycles:6,seed:319}]));
  }
  const creative=available.get(builder).params.workshop?.type==="operations";
  if(workshop){
    check(creative&&!stage,"No Workshop operation grant");
    (await createProduction(base)).compile(cut);
    const registered=capture?new Set(base.meshes.map(m=>m.id)):null;
    for(const [index,command] of workshop.entries()){
      try{
        if(index>0&&workshop[index-1].op==="fit"&&command.op!=="fit")
          throw Error("Apply all fitted parts last");
        if(registered?.has(command.id)&&["sculpt","reshape","contact","ripples","waves"].includes(command.op))
          throw Error("Registered scan mesh is locked. Add separate fitted detail or edit materials.");
        if(command.op==="build")await applyBuild(base,world,command);
        else if(command.op==="contact"||command.op==="ripples")await applyPhysics(base,world,command);
        else await applyEdit(base,world,command);
      }catch(error){
        const rejected=Error("Invalid Workshop operation");
        const reason=String(error.message).replace(/^Workshop: /,"").split("\n")[0].slice(0,180);
        rejected.diagnostic={index,reason:/[\\/]|[a-z]:/i.test(reason)?"Invalid command arguments":reason};
        throw rejected;
      }
    }
    cut.revision=(await createProduction(base)).revision;
  }
  const scene=stage?stage.attach(base):base;
  const production=await createProduction(scene);
  if(stage){
    (await createProduction(base)).compile(cut); // verify before rebinding to this composite
    cut.revision=production.revision;
  }
  validateWorld(scene,world);
  const film=production.save(cut);
  const filmSha256=sha(film);
  const sidecar=JSON.stringify({filmSha256,world});
  const measured=builder==="humanoid"?measurePortrait(scene,cut,world,landmarks,controls):undefined;
  return {film,world:sidecar,measured,proof:{
    ...(creative?{workshop:{...inspectCreative(scene,world),physics:inspectPhysics(scene,world)}}:{}),
    ...(stage?{catalog:stage.manifest,placement:stage.lock}:{}),
    ...(capture?{capture}:{}),...(ecology?{ecology}:{}),scene:production.revision,filmSha256,worldSha256:sha(sidecar),
    components:scene.nodes.map(n=>n.id),materials:scene.materials.map(m=>m.id),
    frames:production.compile(cut).frames,fps:cut.fps,
    triangles:scene.meshes.reduce((sum,m)=>sum+m.indices.length/3,0),
  }};
}

export function openOrganicWorkshop({database,scope,brief,references,stage,allowModeling=false,creativeAuthoring=false,portraitGrant,capture,registered}){
  check(!capture||(!portraitGrant&&!stage),"Conflicting capture scopes");
  const portrait=registered===undefined?null:registeredBuilder(registered);
  check(!portrait||(!capture&&!stage&&!portraitGrant&&!creativeAuthoring),"Conflicting registered portrait scopes");
  const sources=portrait?new Map([["registeredPortrait",portrait]]):
    capture?new Map([["capture",{...capture,params:{...capture.params,...studio}}]]):builders;
  check(typeof creativeAuthoring==="boolean"&&(!creativeAuthoring||
    (allowModeling===true&&!stage&&!portraitGrant)),"Creative Workshop requires an independent authoring grant");
  const available=creativeAuthoring?new Map([...sources].map(([id,b])=>[id,
    {...b,params:{...b.params,workshop:{type:"operations",assessment:"absolute-v1",editGuide,buildGuide,physicsGuide,...(capture?{identity:"Original scan meshes are locked. Add fitted detail as separate parts; do not displace the registered scan."}:{})}}}])):sources;
  const grant=portraitPolicy(portraitGrant);
  check(text(database)&&text(scope)&&text(brief),"Missing host-owned authoring context");
  const writable=allowModeling===true;
  const context=()=>{stage?.current();return contextFor(references,scope,brief);};
  context();
  const lock=key({scope,brief,refs:references.lock,...(portrait?{registered:portrait.lock}:{}),...(creativeAuthoring?{workshop:1}:{}),...(capture?{capture:capture.lock}:{}),...(stage?{placement:stage.lock}:{})});
  const db=new DatabaseSync(database,{readOnly:!writable});
  const appId=0x4f524731;
  try{
    const current=db.prepare("PRAGMA application_id").get().application_id;
    check(current===appId||(writable&&current===0&&!db.prepare("SELECT name FROM sqlite_master LIMIT 1").get()),
      "Expected dedicated organic database");
    if(writable&&current===0)db.exec(`PRAGMA application_id=${appId}`);
    if(writable)db.exec(`
      PRAGMA busy_timeout=1500;
      CREATE TABLE IF NOT EXISTS candidates(
        scope TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL,request TEXT NOT NULL,
        intent TEXT NOT NULL,record TEXT NOT NULL,checksum TEXT NOT NULL,
        PRIMARY KEY(scope,id,revision),UNIQUE(scope,request));
    `);
  }catch(error){db.close();throw error;}

  function read(row){
    check(row,"Unknown saved organic revision");
    const record=JSON.parse(row.record);
    check(key(record)===row.checksum&&record.context===lock&&record.intent===row.intent&&
      record.revision===row.revision&&record.id===row.id&&record.request===row.request,
      "Organic receipt mismatch");
    if(portrait)check(record.status==="unreviewed"&&record.builder==="registeredPortrait"&&
      key(portrait.compile(record.params).proof)===key(record.proof),"Registered recipe mismatch");
    return record;
  }
  function revision(id,n){
    check(validId(id)&&Number.isSafeInteger(n)&&n>0,"Invalid id or revision");
    return read(db.prepare("SELECT * FROM candidates WHERE scope=? AND id=? AND revision=?").get(lock,id,n));
  }
  function previous(id,base,request,intent){
    const row=db.prepare("SELECT * FROM candidates WHERE scope=? AND request=?").get(lock,request);
    if(row){
      const saved=read(row);
      check(saved.intent===intent,"Request already used for a different intent");
      return saved;
    }
    const head=db.prepare("SELECT max(revision) AS n FROM candidates WHERE scope=? AND id=?").get(lock,id);
    check((head.n??0)===base,"Stale organic revision");
  }
  function permitted(receipt){
    if(grant)check(receipt.id===grant.id&&receipt.portrait?.master===grant.master,"Portrait access not granted");
    return receipt;
  }
  async function bake(id,n){
    context();
    const receipt=revision(id,n);
    if(grant){
      check(id===grant.id&&receipt.builder==="humanoid","Portrait access not granted");
      if(receipt.portrait)permitted(receipt);
    }
    const {film,world,proof,measured,options}=await compile(receipt.builder,receipt.params,stage,receipt.portrait?.version??1,available);
    context();
    check(key(proof)===key(receipt.proof),"Builder drift, cannot reproduce saved organic revision");
    if(portrait)return {receipt,options};
    if(measured){
      // Legacy rows remain byte-for-byte unchanged. Derive the same lineage on
      // every read only after the original bake has passed its proof check.
      const master=receipt.portrait?.master??key(revision(id,1));
      const actual=bindPortrait(measured,receipt,master);
      check(!receipt.portrait||key(actual)===key(receipt.portrait),"Portrait evidence mismatch");
      receipt.portrait=actual;
    }
    return {film,world,receipt:permitted(receipt)};
  }
  async function call(name,args={}){
    context();
    if(name==="discover"){
      const {query=""}=fields(args,["query"]);
      check(typeof query==="string","Expected search text");
      const regions=regionCatalog(grant);
      const options=[...available].filter(([id])=>!grant||id==="humanoid")
        .map(([id,b])=>({
          id,description:grant?"Scoped portrait edit":b.description,
          params:grant?Object.fromEntries(grant.controls.map(c=>[c,b.params[c]])):{...b.params,...stage?.controls}
        }))
        .filter(({id,description,params})=>{
          const terms=[id,description,...Object.keys(params)];
          if(portrait)terms.push(...Object.values(params).map(p=>p.description));
          if(id==="humanoid"&&writable)terms.push(...Object.keys(regions),
            ...Object.values(regions).flatMap(r=>r.controls.map(c=>params[c].description)));
          return terms.join(" ").toLowerCase().includes(query.toLowerCase());
        });
      const regional=writable&&options.some(b=>b.id==="humanoid");
      return structuredClone({
        operations:writable?["discover","inspect",...(grant?[]:["create","parameters"]),
          ...(regional?["region"]:[])]:["discover","inspect"],
        ...(regional?{regions}:{}),
        builders:options,
        references:{ready:references.ready,missing:references.missing},
        backend:"Source authoring only. No rendering, reviewer, provider calls or acceptance.",
        status:"Candidate only. A changed parameter rebuilds the recipe. Inspect the new revision before review.",
        estimate:"One local build per fresh request. Bake verifies the exact build again.",
        example:writable&&!grant&&options.length?{id:"take",builder:options[0].id,base:0,request:"first",params:{}}:null,
      });
    }
    if(name==="inspect"){
      const {id,revision:n,current=false}=fields(args,["id","revision","current"]);
      const saved=revision(id,n);
      check(typeof current==="boolean","Invalid inspection mode");
      if(current)check(db.prepare("SELECT max(revision) AS n FROM candidates WHERE scope=? AND id=?").get(lock,id).n===n,
        "Stale organic revision");
      if(saved.builder==="humanoid"&&!saved.portrait)return (await bake(id,n)).receipt;
      return permitted(saved);
    }
    const scoped=name==="region",creating=name==="create";
    check(writable&&((scoped&&!portrait)||(!grant&&(creating||name==="parameters"))),"Operation not granted");
    const input=fields(args,["id","request","base",...(scoped?
      ["target","region","control","unit","expected","value"]:["params",...(creating?["builder"]:[])])]);
    const {id,base,request}=input;
    check(validId(id)&&validId(request)&&Number.isSafeInteger(base)&&(creating?base===0:base>0),
      "Expected id, saved base and request");
    const baseline=creating?null:await call("inspect",{id,revision:base});
    const builder=creating?input.builder:baseline.builder;
    const values=scoped?regionPatch(input,baseline.portrait,grant,builders.get(builder).params):
      creating&&!Object.hasOwn(input,"params")?{}:input.params;
    const patch=parameters(builder,values,stage,available);
    const params={...portrait?.baseline,...baseline?.params,...patch};
    const intent=key({name,id,base,builder,patch,...(scoped?{target:input.target}: {})});
    const old=previous(id,base,request,intent);
    if(old)return old;
    if(baseline)check(key(params)!==key(baseline.params),"No parameter change");
    const {proof,measured}=await compile(builder,params,stage,baseline?.portrait?.version,available);
    context();
    if(baseline)check((portrait&&proof.recipeSha256!==baseline.proof.recipeSha256)||proof.filmSha256!==baseline.proof.filmSha256||
      proof.worldSha256!==baseline.proof.worldSha256,"No production change");
    const record={id,revision:base+1,base,request,intent,context:lock,builder,params,proof,
      status:"unreviewed",referencesReady:references.ready};
    if(measured)record.portrait=bindPortrait(measured,record,baseline?.portrait?.master);
    if(baseline?.portrait?.version===2&&Object.keys(patch).length===1&&Object.hasOwn(patch,"detail"))
      checkDetail(baseline.portrait,record.portrait);
    if(scoped)checkRegion(baseline.portrait,record.portrait,input);
    // Never hold a write lock across a build. Recheck both the request and
    // the head under the same transaction to handle concurrent submissions.
    db.exec("BEGIN IMMEDIATE");
    try{
      const replay=previous(id,base,request,intent);
      if(!replay)db.prepare("INSERT INTO candidates VALUES (?,?,?,?,?,?,?)")
        .run(lock,id,base+1,request,intent,JSON.stringify(record),key(record));
      db.exec("COMMIT");
      return replay??record;
    }catch(error){db.exec("ROLLBACK");throw error;}
  }
  return Object.freeze({call,bake,close:()=>db.close()});
}
