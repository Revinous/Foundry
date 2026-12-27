// Only compiled numeric geometry crosses the private worker boundary.
import {readFile, writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {Box3, Matrix4, Vector3} from "three";
import {openProduction, createFilmPasses, filmLookChannels} from "../../dist/index.js";
import {skinSamples} from "../../modeling/character/measurements.mjs";
import {strandSolver} from "../../modeling/character/dynamics.mjs";
import {inspectTopology} from "../../dist/geometry.js";

const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const write = (file, data) => writeFile(file,JSON.stringify(data),{flag:"wx"});
const defaults = Object.fromEntries(Object.entries(filmLookChannels).map(([k,v])=>[k,v[2]]));
function check(ok,msg){ if(!ok) throw Error(msg); }
const record = x=>!!x && typeof x==="object" && !Array.isArray(x);
const within = (x,min,max)=>Number.isFinite(x) && x>=min && x<=max;
const gradeRanges = {exposureEV:[-4,4],warmth:[-1,1],tint:[-1,1],contrast:[.5,1.8],
  saturation:[0,2],rolloff:[.15,.85],black:[0,.05],vignette:[0,.6]};
function closedSkin(mesh) {
  const top=inspectTopology(mesh);
  const p=mesh.positions, t=mesh.indices;
  let volume=0;
  for(let i=0;i<t.length;i+=3){
    const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
    volume+=p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])+
      p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]);
  }
  check(volume>0 && !top.boundaryEdges && !top.nonManifoldEdges && !top.inconsistentEdges && !top.degenerateFaces,
    "Volume needs a closed outward surface");
}

export function validateWorld(scene,world) {
  const ranges = {sunYaw:[-360,360],sunPitch:[.1,90],power:[0,100],turbidity:[1,10],sky:[0,100],haze:[0,1]};
  const outdoor = Object.hasOwn(world??{},"sunYaw");
  const allowed = ["skin","skinOptics","cornealFilm","cornea","aqueous","innerOptics","thinOptics","opticalSampling","fabric","hair","water","leaf","cutout","grade","curves","groomDynamics","absorption","relief","pigment","roughnessMap","wetFilm",
    ...(outdoor ? [...Object.keys(ranges),"clouds","cloudDepth","airVolume","airTint","sunRadius"] : ["backdrop","roomLight","windowFocus"])];
  check(record(world) && Object.keys(world).every(k=>allowed.includes(k)),"Unknown world property");
  const refractive="cornea" in world||"aqueous" in world;
  if(refractive)check(Array.isArray(world.cornea)&&Array.isArray(world.aqueous)&&
    world.cornea.length>0&&world.cornea.length===world.aqueous.length,"Expected paired ocular interfaces");
  if("cornealFilm" in world){
    const film=world.cornealFilm;
    check(refractive&&record(film)&&Object.keys(film).length>0&&
      Object.entries(film).every(([id,alpha])=>world.cornea.includes(id)&&
        Number.isFinite(alpha)&&within(alpha,.001,.05)),"Invalid corneal film");
  }
  if("opticalSampling" in world)check(world.opticalSampling===true&&(refractive||world.thinOptics?.length),"Optical sampling requires a clear shell");
  if("windowFocus" in world)check(within(world.windowFocus,0,1),"Invalid window focus");
  if("roomLight" in world)check(within(world.roomLight,0,1),"Invalid room illumination");
  if("backdrop" in world){
    const b=world.backdrop;
    check(record(b)&&Object.keys(b).length===3&&within(b.yaw,-720,720)&&
      within(b.pitch,-90,90)&&within(b.radius,1,80),"Invalid studio flag");
  }
  if("grade" in world)check(record(world.grade) && Object.keys(world.grade).length &&
    Object.entries(world.grade).every(([k,v])=>Object.hasOwn(gradeRanges,k) && within(v,...gradeRanges[k])),"Invalid grade");
  if("sunRadius" in world)check(within(world.sunRadius,.2,10),"Invalid solar radius");
  if("airTint" in world)check(world.haze>0 && Array.isArray(world.airTint) &&
      world.airTint.length===3 && world.airTint.every(x=>within(x,0,1)),"Invalid air tint");
  if ("cloudDepth" in world)check(world.clouds>0&&within(world.cloudDepth,0,1),"Cloud depth requires cover");
  if (Object.hasOwn(world,"clouds")) check(Number.isFinite(world.clouds) &&
      world.clouds>=0 && world.clouds<=1,"Invalid cloud cover");
  if(outdoor) for (const [k,[a,b]] of Object.entries(ranges))
    check(Number.isFinite(world[k]) && world[k]>=a && world[k]<=b,"Invalid daylight "+k);
  const roles = new Map();
  if("airVolume" in world)check(typeof world.airVolume==="boolean" && world.haze>0,"Expected nonzero atmospheric extinction");
  for (const role of ["skin","cornea","aqueous","innerOptics","thinOptics","fabric","hair","water","leaf"]) {
    const keyed = role==="skin" || role==="leaf";
    const values = world[role] ?? (keyed?{}:[]);
    check(world[role]!==null && (keyed?record(values):Array.isArray(values)), "Invalid surface list");
    for (const id of keyed?Object.keys(values):values) {
      const m=scene.materials.find(m=>m.id===id);
      check(m && scene.nodes.some(n=>n.materialId===id) && !roles.has(id),"Missing or ambiguous surface");
      check(!m.metallic && (["water","thinOptics","cornea","aqueous"].includes(role)?m.transmission===1:!m.transmission) && !m.emission?.some(Boolean),"Incompatible surface");
      if(role==="innerOptics")check((refractive||world.thinOptics?.length>0)&&!m.clearcoat&&!m.anisotropy,"Eye interior requires an optical shell");
      if(role==="cornea"||role==="aqueous"){
        for(const n of scene.nodes.filter(n=>n.materialId===id))closedSkin(scene.meshes.find(mesh=>mesh.id===n.meshId));
      }
      if(["thinOptics","cornea","aqueous"].includes(role))check(!m.baseColorPng&&!m.anisotropy&&!m.clearcoat&&m.roughness<=.12&&
        m.baseColor.every(k=>k>.98),"Expected an uncolored optical shell");
      if(role==="leaf")check(within(values[id],0,1) && !m.anisotropy && !m.clearcoat,
        "Expected a thin leaf with diffuse transmission in [0,1]");
      if(role==="skin"){
        const length=values[id];
        check(Number.isFinite(length) && length>=.01 && length<=100 && !m.clearcoat && !m.anisotropy,
          "Expected diffusion length in mm on a skin surface");
        for(const n of scene.nodes.filter(n=>n.materialId===id)){
          const mesh=scene.meshes.find(m=>m.id===n.meshId);
          closedSkin(mesh);
        }
      }
      roles.set(id,role);
    }
  }
  for(const field of ["absorption","relief","pigment","roughnessMap","wetFilm","cutout"]) {
    if(!Object.hasOwn(world,field))continue;
    check(record(world[field]),"Expected a material map");
    for(const [id,settings] of Object.entries(world[field])){
      const nodes=scene.nodes.filter(n=>n.materialId===id);
      check(nodes.length>0 && scene.materials.some(m=>m.id===id),"Unbound material map");
      check(!["cornea","aqueous","thinOptics"].includes(roles.get(id)),"Maps are unsupported on a clear optical shell");
      const meshes=nodes.map(n=>scene.meshes.find(m=>m.id===n.meshId));
      if(field==="wetFilm"){
        const m=scene.materials.find(m=>m.id===id);
        check(!roles.has(id)&&!m.metallic&&!m.transmission&&!m.clearcoat,
          "Wet film needs a dry dielectric substrate");
      }
      if(field==="cutout"){
        check(record(settings) && Object.keys(settings).every(k=>["width","height","values"].includes(k)) &&
          [settings.width,settings.height].every(n=>Number.isInteger(n) && within(n,1,1024)) &&
          Array.isArray(settings.values) && settings.values.length===settings.width*settings.height &&
          settings.values.every(x=>within(x,0,1)) && meshes.every(m=>m?.uv),"Invalid UV-bound cutout");
        const m=scene.materials.find(m=>m.id===id);
        check(!m.emission?.some(Boolean) && !m.transmission && roles.get(id)!=="skin","Cutout requires a non-emissive sheet");
        check(!world.water?.length && !(world.haze && !world.airVolume),
          "Cutouts cannot use opaque raster depth or water masks");
        continue;
      }
      if(field==="absorption"){
        check(roles.get(id)==="water" && Array.isArray(settings) && settings.length===3 &&
          settings.every(x=>Number.isFinite(x)&&x>=0&&x<=1000)&&settings.some(x=>x>0),"Invalid water absorption");
        for(const mesh of meshes) closedSkin(mesh);
        continue;
      }
      if((field==="roughnessMap"||field==="relief")&&settings?.response!==undefined){
        const mask=settings.response;
        // Only closed, texture-mapped skin may retain a full-resolution
        // capture. Keep the procedural and other material budgets intact.
        const side=roles.get(id)==="skin"&&
          scene.materials.find(m=>m.id===id).baseColorPng?1024:512;
        check(record(mask)&&Object.keys(mask).length===3&&
          [mask.width,mask.height].every(n=>Number.isInteger(n)&&n>1&&n<=side)&&
          Array.isArray(mask.values)&&mask.values.length===mask.width*mask.height&&
          mask.values.every(x=>Number.isInteger(x)&&x>=0&&x<=255)&&!world.wetFilm?.[id]&&
          settings.tiles===undefined&&settings.angle===undefined,field==="roughnessMap"?"Invalid UV roughness response":"Invalid UV relief response");
      }
      const key=field==="relief"?"scale":"strength";
      check(meshes.every(m=>m?.uv) && record(settings) &&
        Object.keys(settings).every(k=>[key,"cycles","seed","tiles","angle"].includes(k)||((field==="roughnessMap"||field==="relief")&&k==="response")) &&
        (!Object.hasOwn(settings,"angle") || within(settings.angle,-360,360)) &&
        (!Object.hasOwn(settings,"tiles") || (Array.isArray(settings.tiles) &&
          settings.tiles.length===2 && settings.tiles.every(n=>Number.isFinite(n)&&n>0))) &&
        Number.isFinite(settings[key]) && settings[key]>0 && settings[key]<=1 &&
        Number.isInteger(settings.cycles) && settings.cycles>=1 && settings.cycles<=256 &&
        Number.isSafeInteger(settings.seed) && settings.seed>=0 && settings.seed<=0xffffffff &&
        (roles.get(id)!=="water"||field==="relief"),"Invalid UV-bound "+field);
    }
  }
  if("skinOptics" in world){
    check(record(world.skinOptics)&&Object.keys(world.skinOptics).length>0,"Expected measured skin");
    for(const [id,spec] of Object.entries(world.skinOptics)){
      check(roles.get(id)==="skin"&&record(spec)&&Object.keys(spec).every(k=>["sample","weight","regions","entry","reflection","scalp"].includes(k))&&
        typeof spec.sample==="string"&&Object.hasOwn(skinSamples,spec.sample)&&
        within(spec.weight,0,1)&&spec.weight>0,"Invalid measured skin");
      if(Object.hasOwn(spec,"scalp")){
        const a=spec.scalp;
        check(record(a)&&Object.keys(a).length===4&&
          [a.width,a.height].every(n=>Number.isInteger(n)&&within(n,2,1024))&&
          Array.isArray(a.values)&&a.values.length===a.width*a.height&&a.values.every(x=>Number.isInteger(x)&&within(x,0,255))&&
          Array.isArray(a.albedo)&&a.albedo.length===3&&a.albedo.every(x=>within(x,0,1))&&
          scene.materials.find(m=>m.id===id).baseColorPng&&scene.nodes.filter(n=>n.materialId===id)
            .every(n=>scene.meshes.find(m=>m.id===n.meshId)?.uv),"Unbound scalp replacement");
      }
      if(Object.hasOwn(spec,"reflection")){
        const m=spec.reflection;
        check(record(m)&&Object.keys(m).length===3&&
          [m.width,m.height].every(n=>Number.isInteger(n)&&within(n,2,1024))&&
          Array.isArray(m.values)&&m.values.length===m.width*m.height&&
          m.values.every(v=>Number.isInteger(v)&&within(v,0,255))&&
          scene.materials.find(a=>a.id===id).baseColorPng&&
          scene.nodes.filter(n=>n.materialId===id).every(n=>scene.meshes.find(s=>s.id===n.meshId)?.uv),
          "Unbound skin reflection");
      }
      if(Object.hasOwn(spec,"entry")){
        const a=spec.entry;
        check(spec.regions&&record(a)&&Object.keys(a).length===3&&
          [a.width,a.height].every(k=>Number.isInteger(k)&&within(k,2,512))&&
          Array.isArray(a.values)&&a.values.length===a.width*a.height&&
          a.values.every(v=>Number.isInteger(v)&&within(v,0,255))&&
          scene.nodes.filter(n=>n.materialId===id).every(n=>scene.meshes.find(m=>m.id===n.meshId)?.uv),
          "Unbound tissue entry response");
      }
      if(Object.hasOwn(spec,"regions")){
        const triple=(v,min,max)=>Array.isArray(v)&&v.length===3&&v.every(x=>within(x,min,max));
        check(Array.isArray(spec.regions)&&spec.regions.length>0&&spec.regions.length<=64,
          "Expected bounded tissue regions");
        for(const r of spec.regions)check(record(r)&&Object.keys(r).length===4&&
          triple(r.centerMm,-10000,10000)&&triple(r.radiiMm,1,1000)&&
          triple(r.scatter,.1,3)&&triple(r.absorb,.1,5),"Invalid tissue response");
        for(const node of scene.nodes.filter(n=>n.materialId===id)){
          const m=scene.meshes.find(m=>m.id===node.meshId);
          check(!scene.clips.some(c=>c.meshSamples?.some(s=>s.meshId===m.id)),
            "Tissue regions require a rigid registered surface");
          const box=new Box3().setFromArray(m.positions);
          check(spec.regions.every(r=>box.containsPoint(new Vector3(...r.centerMm).multiplyScalar(.001))),
            "Unregistered tissue region");
        }
      }
    }
  }
  if("groomDynamics" in world){
    const d=world.groomDynamics;
    check(record(d)&&Object.keys(d).length===3&&within(d.strength,0,1)&&d.strength>0&&
      within(d.wind,-1,1)&&typeof d.knot==="boolean"&&record(world.curves)&&
      Object.keys(world.curves).every(id=>["hairFine","hairDark"].includes(id)&&
        scene.nodes.filter(n=>n.meshId===id&&n.parentId==="head").length===1)&&
      scene.clips?.length===1&&scene.clips[0].durationMs<=62000&&
      scene.clips[0].tracks.some(t=>t.nodeId==="head"&&t.channel==="rotation"),"Invalid dynamic groom");
  }
  if("curves" in world){
    check(record(world.curves) && Object.keys(world.curves).length &&
      !world.water?.length && !(world.haze && !world.airVolume),"Native curves require unmasked transport");
    let total=0;
    for(const [id,strands] of Object.entries(world.curves)){
      const nodes=scene.nodes.filter(n=>n.meshId===id), mesh=scene.meshes.find(m=>m.id===id);
      check(nodes.length && mesh && Array.isArray(strands) && strands.length &&
        !scene.clips?.some(c=>c.meshSamples?.some(s=>s.meshId===id)),"Expected an undeformed curve proxy");
      for(const {materialId} of nodes){
        const mat=scene.materials.find(m=>m.id===materialId);
        check(mat && !mat.baseColorPng && !mat.emission?.some(Boolean) && !mat.transmission &&
          [undefined,"hair","fabric"].includes(roles.get(materialId)) &&
          !["pigment","roughnessMap","relief","cutout"].some(k=>Object.hasOwn(world[k]??{},materialId)),
          "Unsupported curve finish");
      }
      const box=new Box3().setFromArray(mesh.positions);
      for(const strand of strands){
        check(Array.isArray(strand) && strand.length>=2 && (total+=strand.length)<=250000,"Invalid strand length");
        for(const [i,p] of strand.entries()){
          check(Array.isArray(p) && p.length===4 && p.every(Number.isFinite) && p[3]>0 &&
            box.containsPoint(new Vector3(...p)),"Expected local curve points inside proxy bounds with positive radii");
          if(i){
            const prev=strand[i-1], d=new Vector3(...p).sub(new Vector3(...prev));
            check(d.length()>Math.abs(p[3]-prev[3]),"Degenerate curve or taper");
            if(i>=2)check(d.normalize().dot(new Vector3(...prev).sub(new Vector3(...strand[i-2])).normalize())>-.999,
              "Reversing curve");
          }
        }
        check(2*strand[0][3]>strand[1][3] && 2*strand.at(-1)[3]>strand.at(-2)[3],"Invalid endpoint taper");
      }
    }
  }
  return roles;
}

export async function prepare(text,world,{width,height,start,count,steps}){
  const {production,cut}=await openProduction(text), scene=production.scene(), film=production.compile(cut);
  const roles=validateWorld(scene,world);
  check([width,height,start,count,steps].every(Number.isSafeInteger) && width*9===height*16 &&
    width<=3840 && height>=18 && height%2===0 && start>=0 && start<film.frames && count>=0 &&
    start+count<=film.frames && steps>=1,"Invalid film range or dimensions");
  const stop=count?start+count:film.frames, rest=production.rest();
  const bounds=new Box3(), parts=[], prototypes=[], localBounds=new Map(), keys=new Map();
  const meshes=new Map(scene.meshes.map(m=>[m.id,m])), materials=new Map(scene.materials.map(m=>[m.id,m]));
  const identity=n=>JSON.stringify([n.meshId,n.materialId]);
  for(const node of scene.nodes) if(node.meshId){
    const key=identity(node);
    if(keys.has(key)) keys.set(key,null);
    else keys.set(key,false);
  }
  for (const [index,node] of scene.nodes.entries()){
    if (!node.meshId) continue;
    const mesh=meshes.get(node.meshId), mat=materials.get(node.materialId);
    check((mat.opacity??1)===1,"Use an optical surface instead of alpha blending");
    const {positions,indices,normals,uv}=mesh;
    if(!localBounds.has(mesh)) localBounds.set(mesh,new Box3().setFromArray(Float32Array.from(positions)));
    bounds.union(localBounds.get(mesh).clone().applyMatrix4(
      new Matrix4().fromArray(rest.nodes[index].worldMatrix)));
    const key=identity(node), role=roles.get(mat.id), mm=role==="skin"?world.skin[mat.id]:0;
    const source=()=>({...(Object.hasOwn(world.curves??{},mesh.id)?{curves:world.curves[mesh.id]}:
      {positions,indices,normals,uv}),baseColor:mat.baseColor,metallic:mat.metallic,
      roughness:mat.roughness,baseColorPng:mat.baseColorPng,clearcoat:mat.clearcoat??0,
      clearcoatRoughness:mat.clearcoatRoughness??0,anisotropy:mat.anisotropy??0,transmission:mat.transmission??0,
      emission:mat.emission?.map(v=>v*(mat.emissionStrength??1))??[0,0,0],
      maps:Object.fromEntries(["absorption","relief","pigment","roughnessMap","wetFilm","leaf","cutout","skinOptics","cornealFilm"]
        .filter(k=>Object.hasOwn(world[k]??{},mat.id)).map(k=>[k,k==="skinOptics"?{coefficients:skinSamples[world[k][mat.id].sample],weight:world[k][mat.id].weight,
          ...(world[k][mat.id].scalp?{scalp:world[k][mat.id].scalp}:{}),
          ...(world[k][mat.id].reflection?{reflection:world[k][mat.id].reflection}:{}),
          ...(world[k][mat.id].entry?{entry:world[k][mat.id].entry}:{}),
          ...(world[k][mat.id].regions?{regions:world[k][mat.id].regions}:{})}:world[k][mat.id]]))});
    // A prototype keeps one immutable local mesh and appearance. Animated
    // transforms and visibility remain independent at every shutter sample.
    if(keys.get(key)===null) keys.set(key,prototypes.push(source())-1);
    const prototype=keys.get(key);
    parts.push({index,role,mm,...(prototype===false?source():{prototype})});
  }
  const radius=bounds.getSize(new Vector3()).length()/2,center=bounds.getCenter(new Vector3());
  check(radius>0 && Number.isFinite(radius),"Empty geometry");
  const water=scene.nodes.map(node=>roles.get(node.materialId)==="water");
  const separate=water.includes(true);
  const passes=separate||(world.haze&&!world.airVolume)?await createFilmPasses(scene,film,width,height):null;
  const plan={revision:production.revision,frames:film.frames,fps:film.fps,start,stop,width,height,parts,prototypes};
  const simulate=world.groomDynamics?strandSolver(world.curves,world.groomDynamics,
    scene.clips[0].tracks.find(t=>t.nodeId==="head"&&t.channel==="rotation").keys):null;
  function sample(n){
    const base=film.sample(n), times=base.look?.shutter ? steps : 1;
    const samples=Array.from({length:times},(_,i)=>{
      const delta=times===1?0:((i+.5)/times-.5)*base.look.shutter/360;
      const f=delta?base.subframe(delta):base;
      const {yaw,pitch,aim,lens,distance}=f.camera,look=f.look??defaults;
      const target=new Vector3(...aim).multiplyScalar(radius).add(center);
      const eye=new Vector3().setFromSphericalCoords(radius*distance,(90-pitch)*Math.PI/180,yaw*Math.PI/180).add(target);
      const camera={width,height,center:target.toArray(),eye:eye.toArray(),radius,halfWidth:radius*distance*12/lens*width/height,
        floor:bounds.min.y,far:radius*(distance+Math.hypot(...aim)+100)};
      const deform=new Map(f.pose.meshSamples?.map(s=>[s.meshId,s.positions]));
      const moving=simulate?.(f.pose.timeMs);
      const geometry=parts.map(({index,role})=>{
        const item=f.pose.nodes[index],matrix=item.worldMatrix,positions=deform.get(scene.nodes[index].meshId);
        check(new Matrix4().fromArray(matrix).determinant()!==0,"Singular transform");
        if(Object.hasOwn(world.curves??{},scene.nodes[index].meshId)){
          const m=new Matrix4().fromArray(matrix);
          const [a,b,c]=[0,1,2].map(i=>new Vector3().setFromMatrixColumn(m,i));
          const l=a.lengthSq(), tolerance=l*1e-7;
          check(m.determinant()>0 && [b.lengthSq()-l,c.lengthSq()-l,a.dot(b),b.dot(c),c.dot(a)]
            .every(x=>Math.abs(x)<=tolerance),"Curve placement requires rigid motion and uniform scale");
        }
        if (["skin","cornea","aqueous"].includes(role) && positions){
          const m=scene.meshes.find(m=>m.id===scene.nodes[index].meshId);
          closedSkin({...m,positions});
        }
        const curves=moving?.[scene.nodes[index].meshId];
        return item.hidden?null:{matrix,positions,...(Array.isArray(curves)?{curves}:{})};
      });
      check(geometry.some(Boolean),"Empty visible frame");
      return {shot:f.shot,local:f.local,camera,look,geometry,timeMs:f.pose.timeMs,
        optics:{lens,aperture:look.aperture,focus:(distance+look.focus)/distance}};
    });
    const primary=passes?.sample(n);
    return {samples,depth:primary?.depth,
      transmission:separate?Uint8Array.from(primary.mask,k=>+!!water[k-1]):null};
  }
  return {plan,sample};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const file=await readFile("film.json"), {filmSha256,world}=JSON.parse(await readFile("world.json","utf8"));
  check(hash(file)===filmSha256,"Wrong world for film");
  const {plan,sample}=await prepare(file.toString("utf8"),world,JSON.parse(process.argv[2]));
  await write("plan.json",plan);
  for(let n=plan.start;n<plan.stop;n++){
    const {samples,depth,transmission}=sample(n);
    await write(n+".json",samples);
    if(depth) await writeFile(n+".depth",Buffer.from(depth.buffer),{flag:"wx"});
    if(transmission) await writeFile(n+".water",transmission,{flag:"wx"});
  }
}
