// Workshop-local identity and evaluated edit boundaries. The editable master is
// still the saved recipe. These hashes describe what it actually produced.
import {faceBindings} from "../../modeling/character/lips.mjs";
import {randomUUID} from "node:crypto";
import {check,digest,key,sha} from "../organic/evidence.mjs";

const regions={mouth:["fullness","vermilion","bowHeight","lowerCushion"],skin:["complexion"]};
const allowed=new Set(Object.values(regions).flat());
const hash=value=>sha(JSON.stringify(value));
const byId=(rows,field="id")=>{
  const sorted=[...rows].sort((a,b)=>a[field]<b[field]?-1:a[field]>b[field]?1:0);
  check(sorted.every((r,i)=>r[field]&&(!i||r[field]!==sorted[i-1][field])),"Ambiguous portrait binding");
  return sorted;
};

export function portraitPolicy(grant){
  if(grant===undefined)return;
  check(grant&&Object.getPrototypeOf(grant)===Object.prototype&&
    Object.keys(grant).length===3&&typeof grant.id==="string"&&grant.id.length&&digest(grant.master)&&
    Array.isArray(grant.controls)&&grant.controls.length>0&&
    new Set(grant.controls).size===grant.controls.length&&grant.controls.every(c=>allowed.has(c)),
    "Invalid portrait grant");
  return structuredClone(grant);
}

export function regionCatalog(grant){
  const catalog={};
  for(const [name,fields] of Object.entries(regions)){
    const controls=fields.filter(c=>!grant||grant.controls.includes(c));
    if(controls.length)catalog[name]={controls,version:1,
      binding:"Inspect the saved portrait. Send its exact target, revision, current value as expected, and control unit.",
      cost:"One local recipe evaluation per new edit. Reopen the same request to replay."};
  }
  return catalog;
}

export function regionPatch(input,portrait,grant,rules){
  check(portrait&&input.target===portrait.target,"Stale or wrong portrait target");
  const {control,region,expected,value,unit}=input;
  check(typeof control==="string"&&typeof region==="string"&&Object.hasOwn(regions,region)&&
    regions[region].includes(control),"Unknown region or control");
  check(!grant||(grant.master===portrait.master&&grant.id===input.id&&grant.controls.includes(control)),
    "Portrait edit not granted");
  check(Object.hasOwn(portrait.values,control)&&unit===rules[control].unit&&expected===portrait.values[control]&&value!==expected,
    "Stale value, wrong units or unchanged portrait");
  return {[control]:value};
}

// Compute per-domain digests so a region edit has to preserve even the
// intermediate animated poses of every other mesh. Stable IDs survive reorder.
export function measurePortrait(scene,cut,world,landmarks,controls){
  const {nodes,materials,meshes,clips,...header}=scene;
  const anatomy=byId(nodes);
  const topology=[],fixed=[],mouth=[],skin=[],eyes=[],clock=[];
  for(const mesh of byId(meshes)){
    const {id,positions,normals,...binding}=mesh;
    topology.push([id,positions.length,hash(binding)]);
    const entry=[id,hash([positions,normals])];
    (["lip","blush"].includes(id)?mouth:fixed).push(entry);
    if(/^(left|right)(Iris|Cornea|White)$/.test(id))eyes.push(entry);
  }
  for(const material of byId(materials)){
    const id=material.id;
    const surface=id==="face"?skin:["lip","blush","seal"].includes(id)?mouth:fixed;
    if(surface!==fixed){
      const owners=nodes.filter(n=>n.materialId===id);
      check(owners.length===1&&owners[0].meshId===id,"Shared portrait material");
    }
    surface.push(["material",id,hash(material)]);
  }
  for(const clip of byId(clips)){
    const {meshSamples=[],...track}=clip;
    clock.push(hash(track));
    for(const {meshId,positions,...time} of byId(meshSamples,"meshId")){
      clock.push([clip.id,meshId,hash(time)]);
      (["lip","blush"].includes(meshId)?mouth:fixed).push([clip.id,meshId,hash(positions)]);
    }
  }
  const {revision,...shot}=cut;
  clock.push(hash(shot));
  const fixedWorld={...world};
  for(const name of ["relief","roughnessMap","pigment"]){
    const {face,...others}=world[name];
    skin.push([name,face]);
    fixedWorld[name]=others;
  }
  const mapping=controls.version===2?{correspondence:faceBindings(scene,controls.detail)}:{};
  return {version:controls.version,...mapping,units:scene.units,landmarks,topology:key(topology),eyes:key(eyes),clock:key(clock),
    protected:key({header,nodes:anatomy,fixed,world:fixedWorld}),mouth:key(mouth),skin:key(skin),
    values:Object.fromEntries([...allowed].filter(k=>Object.hasOwn(controls,k)).map(k=>[k,controls[k]]))};
}

export function bindPortrait(measured,record,master=key(randomUUID())){
  const {context,id,revision,proof}=record;
  const target=key({context,id,revision,master,measured,film:proof.filmSha256,world:proof.worldSha256});
  return {...measured,master,target};
}

function anchors(portrait,keep){
  const {anchors,...meta}=portrait.correspondence;
  return {meta,points:Object.fromEntries(Object.entries(anchors).map(([name,{vertex,...point}])=>
    [name,keep(point)?point:{mesh:point.mesh,uv:point.uv,timesMs:point.timesMs}]))};
}

export function checkDetail(before,after){
  const portable=p=>({master:p.master,version:p.version,units:p.units,landmarks:p.landmarks,
    values:p.values,eyes:p.eyes,points:anchors(p,()=>true).points});
  check(key(portable(before))===key(portable(after)),"Facial landmarks drifted across detail levels");
}

export function checkRegion(before,after,{region,control,value}){
  if(region==="mouth"&&before.version===2){
    // The border may move. The contact line, eye corners and their sampled
    // poses must remain exactly where the approved master placed them.
    const fixed=({mesh,uv})=>mesh==="lid"||uv[1]===(mesh==="lip"?0:1);
    check(key(anchors(before,fixed))===key(anchors(after,fixed)),"Protected facial landmark moved");
    before={...before,correspondence:null};
    after={...after,correspondence:null};
  }
  const {target:oldTarget,values:oldValues,[region]:old,...rest}=before;
  const {target,values,[region]:changed,...other}=after;
  check(oldTarget!==target&&old!==changed&&key(rest)===key(other)&&
    key({...oldValues,[control]:value})===key(values),"Unexpected portrait changes");
}
