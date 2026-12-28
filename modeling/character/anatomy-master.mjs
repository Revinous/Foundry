import {createHash} from "node:crypto";
const check=(ok,msg)=>{if(!ok) throw Error(msg)};
const sha=s=>createHash("sha256").update(s).digest("hex");
const id=x=>typeof x==="string"&&/^[a-zA-Z][a-zA-Z0-9._-]{0,95}$/.test(x);
const digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
function json(x){
  if(x===null||typeof x==="boolean"||typeof x==="string"||Number.isFinite(x))return JSON.stringify(x);
  if(Array.isArray(x))return "["+Array.from(x,json).join(",")+"]";
  check(x&&typeof x==="object"&&Object.getPrototypeOf(x)===Object.prototype,"Invalid value");
  return "{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+json(x[k])).join(",")+"}";
}
export const stamp=x=>sha(json(x));
function meshOf(scene,name){
  const found=scene.meshes.filter(m=>m.id===name);
  check(found.length===1,"Missing or duplicate mesh");
  return found[0];
}
function topology(mesh){
  check(mesh.positions.length%3===0&&mesh.indices.length%3===0,"Invalid topology");
  return stamp([mesh.id,mesh.positions.length,mesh.indices]);
}
function point(m,s){
  check(Number.isSafeInteger(s.triangle)&&s.triangle>=0&&s.triangle*3+2<m.indices.length,"Invalid triangle");
  const w=s.weights;
  check(Array.isArray(w)&&w.length===3&&w.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&Math.abs(w[0]+w[1]+w[2]-1)<1e-8,"Invalid weights");
  const xyz=[0,1,2].map(k=>w.reduce((sum,a,i)=>sum+a*m.positions[3*m.indices[3*s.triangle+i]+k],0));
  check(xyz.every(Number.isFinite),"Invalid point");
  return xyz;
}
export function surfaceSites(scene,registry){
  check(scene.units==="m"&&scene.up==="Y","Unexpected frame");
  const seen=new Set(),meshes=new Map();
  return registry.map(s=>{
    check(id(s.id)&&!seen.has(s.id),"Duplicate or invalid site");seen.add(s.id);
    if(!meshes.has(s.mesh)){
      const m=meshOf(scene,s.mesh);meshes.set(s.mesh,[m,topology(m)]);
    }
    const [m,t]=meshes.get(s.mesh);
    check(t===s.topology,"Correspondence required");
    return {id:s.id,position:point(m,s)};
  });
}
function seal(value){return JSON.parse(json({...value,revision:stamp(value)}))}
export function anatomyMaster(master,{assets,sites=[],scale="unknown"}){
  check(["unknown","canonical"].includes(scale),"Measured scale requires separate evidence");
  check(Array.isArray(assets)&&assets.length,"Missing provenance");
  const keys=new Set();
  for(const a of assets){
    check(id(a.id)&&!keys.has(a.id)&&digest(a.sha)&&id(a.license)&&["private","unresolved","redistributable"].includes(a.scope),"Invalid asset");
    if(a.scope==="redistributable")check(digest(a.clearance)&&a.license!=="unknown","Missing clearance");
    keys.add(a.id);
  }
  const cache=new Map();
  const registry=sites.map(({id,mesh,triangle,weights})=>{
    if(!cache.has(mesh))cache.set(mesh,topology(meshOf(master.scene,mesh)));
    return {id,mesh,triangle,weights,topology:cache.get(mesh)};
  });
  surfaceSites(master.scene,registry);
  return seal({version:1,source:stamp(master),assets,scale,sites:registry,edits:{}});
}
const owners=["rig","groom","skin","structure","contact","body"];
export function composeAnatomy(record,proposals){
  const {revision,...value}=record;
  check(stamp(value)===revision,"Changed record");
  const seen=new Set();
  for(const {base,owner,controls} of proposals){
    check(base===revision&&owners.includes(owner)&&!seen.has(owner),"Stale or conflicting proposal");
    check(controls&&Object.getPrototypeOf(controls)===Object.prototype&&Object.keys(controls).length,"Invalid controls");
    seen.add(owner);
    value.edits={...value.edits,[owner]:controls};
  }
  return seal(value);
}
export function reopenAnatomy(master,basis,saved,trustedRevision){
  const root=anatomyMaster(master,basis);
  const rebuilt=composeAnatomy(root,Object.entries(saved.edits).map(([owner,controls])=>({owner,controls,base:root.revision})));
  check(rebuilt.revision===trustedRevision&&json(rebuilt)===json(saved),"Stale anatomy");
  return rebuilt;
}
export function distributable(record,verified){
  const {revision,...data}=record;
  return revision===stamp(data)&&!!data.assets.length&&data.assets.every(a=>a.scope==="redistributable"&&digest(a.clearance)&&verified.has(stamp(a)));
}
