// An editable production sits above the rest GLB. Bind by component and
// landmark identity, then resolve live indices only inside one replay.
import {createHash} from "node:crypto";
import {createArchive, openArchive, createProduction, openProduction} from "../../dist/index.js";
import {canonicalJSON, check, identifier, record} from "../../dist/scene.js";
import {inspectTopology} from "../../dist/geometry.js";

const engine="foundry-surface-master",version="1";
const digest=v=>createHash("sha256").update(canonicalJSON(v)).digest("hex");
const vec=(p,i)=>p.slice(3*i,3*i+3);
const xyz=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const key=(p,i)=>String(vec(p,i));
const edge=(i,j)=>i<j?i+":"+j:j+":"+i;
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));

function bind(scene,binding,editing=false) {
  record(binding,"binding",["node","origin","landmarks"],["parameters","dependencies","scope"]);
  record(binding.origin,"origin",["type","name","restrictions"]);
  check(["procedural","hand","approved-import"].includes(binding.origin.type) &&
    [binding.origin.name,binding.origin.restrictions].every(v=>typeof v==="string"&&v.trim()),
    "origin","missing provenance");
  const node=scene.nodes.find(n=>n.id===binding.node);
  check(node?.meshId,"component","missing mesh "+binding.node);
  const shared=scene.nodes.some(n=>n!==node&&n.meshId===node.meshId);
  check(["prototype","placement"].includes(binding.scope)||(!shared&&!Object.hasOwn(binding,"scope")),
    "component","shared mesh needs explicit prototype or placement scope");
  let mesh=scene.meshes.find(m=>m.id===node.meshId);
  // A placement is copy-on-write. The source mesh and all its cached poses
  // remain bound to every other inheritor. Undo to zero removes the fork.
  if(shared&&editing&&binding.scope==="placement"){
    const id=mesh.id+".local."+node.id;
    check(!scene.meshes.some(m=>m.id===id),"component","fork ID collision "+id);
    for(const clip of scene.clips){
      const entry=clip.meshSamples?.find(e=>e.meshId===mesh.id);
      if(entry)clip.meshSamples.push({...structuredClone(entry),meshId:id});
    }
    mesh={...structuredClone(mesh),id};
    scene.meshes.push(mesh);
    node.meshId=id;
  }
  const caches=scene.clips.flatMap(c=>c.meshSamples??[]).filter(s=>s.meshId===mesh.id);
  const rows=[mesh.positions,...caches.flatMap(c=>c.positions)];
  const landmarks=new Map();
  check(Array.isArray(binding.landmarks)&&binding.landmarks.length,"binding","landmarks required");
  for(const mark of binding.landmarks){
    record(mark,"landmark",["id","at","copies","locked"]);
    identifier(mark.id,"landmark");
    check(!landmarks.has(mark.id)&&xyz(mark.at)&&[1,2].includes(mark.copies)&&
      typeof mark.locked==="boolean","landmark","invalid or duplicate "+mark.id);
    const ids=[];
    for(let i=0;i<mesh.positions.length/3;i++)
      if(dist(vec(mesh.positions,i),mark.at)<1e-9)ids.push(i);
    check(ids.length===mark.copies,"landmark","missing or ambiguous remap "+mark.id);
    landmarks.set(mark.id,{ids,locked:mark.locked});
  }
  const state={mesh,rows,landmarks};
  validate(state);
  return state;
}

function validate({mesh,rows}){
  const t=inspectTopology(mesh);
  check(!t.degenerateFaces&&!t.nonManifoldEdges&&!t.inconsistentEdges,mesh.id,"invalid surface");
  const seen=new Map();
  for(let i=0;i<mesh.positions.length/3;i++){
    const name=key(mesh.positions,i),prev=seen.get(name);
    if(prev!==undefined){
      check(rows.every(row=>key(row,i)===key(row,prev)),mesh.id,"split seam in deformation cache");
    }
    seen.set(name,i);
  }
}

// Midpoints are calculated separately in each UV chart. Reuse the exact
// same edge correspondence on every time sample, without nearest searches.
function split({mesh,rows},seam=null){
  const edges=new Map();
  const midpoint=(a,b)=>{
    const id=edge(a,b);
    if(edges.has(id))return edges.get(id);
    const i=mesh.positions.length/3;
    function average(values,n){
      for(let k=0;k<n;k++)values.push((values[n*a+k]+values[n*b+k])/2);
    }
    for(const row of rows)average(row,3);
    if(mesh.uv)average(mesh.uv,2);
    if(mesh.normals){
      average(mesh.normals,3);
      const v=vec(mesh.normals,i),len=Math.hypot(...v);
      check(len>0,id,"opposed edge normals");
      mesh.normals.splice(3*i,3,...v.map(c=>c/len));
    }
    edges.set(id,i);
    return i;
  };
  const out=[];
  for(let i=0;i<mesh.indices.length;i+=3){
    let [a,b,c]=mesh.indices.slice(i,i+3);
    if(seam){
      let found=false;
      for(let j=0;j<3;j++){
        if((seam[0].includes(a)&&seam[1].includes(b))||
           (seam[1].includes(a)&&seam[0].includes(b))){
          const mid=midpoint(a,b);
          out.push(a,mid,c,mid,b,c);
          found=true;
          break;
        }
        [a,b,c]=[b,c,a];
      }
      if(!found)out.push(a,b,c);
    } else {
      const x=midpoint(a,b),y=midpoint(b,c),z=midpoint(c,a);
      out.push(a,x,z,x,b,y,z,y,c,x,y,z);
    }
  }
  mesh.indices=out;
  return [...edges.values()];
}

function reshape({mesh,rows,landmarks},mark,delta,radius){
  const {positions:p,indices:idx}=mesh;
  const center=vec(p,mark.ids[0]);
  const boundary=new Map(),locked=new Set();
  for(const entry of landmarks.values())if(entry.locked)
    for(const i of entry.ids)locked.add(key(p,i));
  // UV chart edges are adjacent in physical space. Only edges with no
  // physical neighbour form the protected perimeter.
  for(let i=0;i<idx.length;i+=3){
    for(let j=0;j<3;j++){
      const a=key(p,idx[i+j]),b=key(p,idx[i+(j+1)%3]);
      const e=edge(a,b);
      if(boundary.has(e))boundary.delete(e);
      else boundary.set(e,[a,b]);
    }
  }
  for(const [a,b] of boundary.values()){locked.add(a);locked.add(b);}
  check(!locked.has(String(center)),mesh.id,"protected landmark");
  const moved=new Set();
  for(let i=0;i<p.length/3;i++){
    const q=vec(p,i),r=dist(q,center)/radius;
    if(r>=1||locked.has(String(q)))continue;
    moved.add(i);
    const weight=(1-r*r)**2;
    for(const row of rows)for(let j=0;j<3;j++)row[i*3+j]+=delta[j]*weight;
  }
  if(!mesh.normals)return;
  const sums=new Map();
  for(let i=0;i<idx.length;i+=3){
    const [a,b,c]=idx.slice(i,i+3);
    const u=vec(p,b).map((v,k)=>v-p[a*3+k]),v=vec(p,c).map((v,k)=>v-p[a*3+k]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    for(const j of [a,b,c])if(moved.has(j)){
      const id=key(p,j),sum=sums.get(id)??[0,0,0];
      sums.set(id,sum.map((x,k)=>x+n[k]));
    }
  }
  for(const j of moved){
    const n=sums.get(key(p,j)),len=Math.hypot(...n);
    check(len>0,mesh.id,"collapsed normal");
    mesh.normals.splice(j*3,3,...n.map(v=>v/len));
  }
}

function apply(state,op){
  const {landmarks}=state;
  if(op.kind==="split"){
    record(op,"split",["kind","from","to","id"]);
    identifier(op.id,"split");
    const seam=[op.from,op.to].map(id=>landmarks.get(id)?.ids);
    check(!landmarks.has(op.id)&&seam.every(ids=>ids?.length===2),op.id,"ambiguous UV seam");
    const ids=split(state,seam);
    check(ids.length===2&&key(state.mesh.positions,ids[0])===key(state.mesh.positions,ids[1]),
      op.id,"expected one matching edge in each UV chart");
    landmarks.set(op.id,{ids,locked:false});
  } else {
    record(op,"reshape",["kind","id","delta","radius"]);
    const target=landmarks.get(op.id);
    check(op.kind==="reshape"&&target&&xyz(op.delta)&&Math.hypot(...op.delta)>0&&
      Number.isFinite(op.radius)&&op.radius>0,"reshape","invalid edit "+op.id);
    reshape(state,target,op.delta,op.radius);
  }
  validate(state);
}

const levels=["proxy","working","final"];
export function detailForPixels(pixels,current="proxy"){
  check(levels.includes(current)&&Number.isFinite(pixels)&&pixels>=0,"detail","invalid screen estimate");
  if(pixels>=(current==="final"?6:8))return "final";
  if(pixels>=(current==="proxy"?3:2))return "working";
  return "proxy";
}

async function replay(data){
  record(data,"source",["film","world","binding","edits","cursor"]);
  check(Array.isArray(data.edits)&&Number.isSafeInteger(data.cursor)&&
        data.cursor>=0&&data.cursor<=data.edits.length,"source","invalid cursor");
  const {production,cut}=await openProduction(data.film);
  const scene=production.scene(),state=bind(scene,data.binding,data.cursor>0);
  for(const op of data.edits.slice(0,data.cursor))apply(state,op);
  if(data.cursor<data.edits.length){
    const future=structuredClone(state);
    for(const op of data.edits.slice(data.cursor))apply(future,op);
  }
  const revision=digest(data);
  const guard=expected=>check(expected===revision,"master","stale edit");
  return Object.freeze({
    revision,
    edit(expected,op){
      guard(expected);
      return replay({...data,edits:[...data.edits.slice(0,data.cursor),structuredClone(op)],cursor:data.cursor+1});
    },
    undo(expected){guard(expected);return replay({...data,cursor:data.cursor-1});},
    redo(expected){guard(expected);return replay({...data,cursor:data.cursor+1});},
    async bake(detail="proxy"){
      check(levels.includes(detail),"detail","unknown level");
      const baked=structuredClone(scene);
      const m=!data.cursor&&detail!=="proxy"&&data.binding.scope==="placement"
        ?bind(baked,data.binding,true).mesh:baked.meshes.find(v=>v.id===state.mesh.id);
      const rows=[m.positions,...baked.clips.flatMap(c=>c.meshSamples??[])
        .filter(sample=>sample.meshId===m.id).flatMap(sample=>sample.positions)];
      for(let i=0;i<levels.indexOf(detail);i++)split({mesh:m,rows});
      const project=await createProduction(baked),shots={...cut,revision:project.revision};
      const film=project.save(shots),world=structuredClone(data.world);
      const manifest={source:revision,detail,scene:project.revision,film:digest(film),world:digest(world),
        origin:structuredClone(data.binding.origin),component:data.binding.node,mesh:m.id,
        ...(data.binding.scope?{scope:data.binding.scope,inheritors:baked.nodes.filter(n=>n.meshId===m.id).map(n=>n.id)}:{}),
        materials:Object.fromEntries(baked.materials.map(v=>[v.id,digest(v)])),
        components:Object.fromEntries(baked.meshes.map(v=>[v.id,digest(v)])),
        channels:baked.clips.map(c=>({id:c.id,cache:(c.meshSamples??[]).map(s=>s.meshId)})),
        landmarks:Object.fromEntries([...state.landmarks].map(([id,v])=>[id,v.ids.map(i=>vec(m.positions,i))])),
        approximation:"Linear edge refinement. Author controls remain in the source."};
      return {film,world,manifest};
    },
    async save(){
      const rest=structuredClone(scene);
      // GLB has no editable vertex-cache contract. Preserve ALL animation in
      // source and label the inspection derivative explicitly as rest only.
      rest.clips=[];
      const bytes=new TextEncoder().encode(canonicalJSON(data));
      return {kind:"rest-preview",archive:await createArchive(rest,{engine,version,bytes})};
    },
  });
}

export async function createMaster({scene,cut,world},binding){
  // The archive must round-trip as plain data. Never erase a requested
  // constraint, bind table or channel while converting it into JSON.
  const controls=structuredClone({world,binding});
  JSON.stringify(controls,(_,value)=>{
    check(value!==undefined&&(typeof value!=="number"||Number.isFinite(value))&&
      (!value||typeof value!=="object"||Array.isArray(value)||Object.getPrototypeOf(value)===Object.prototype),
      "master","expected finite JSON controls");
    return value;
  });
  const production=await createProduction(scene);
  return replay({film:production.save(cut),...controls,edits:[],cursor:0});
}
export async function openMaster({kind,archive}){
  const {original,source}=await openArchive(archive);
  check(kind==="rest-preview"&&source.engine===engine&&source.version===version,"master","wrong version");
  const master=await replay(JSON.parse(new TextDecoder().decode(original)));
  const rebuilt=await master.save();
  check(rebuilt.archive.snapshot===archive.snapshot,"master","preview differs from replay");
  return master;
}

/** Store the binary pieces explicitly, without relying on typed array JSON. */
export async function serializeMaster(master){
  const {kind,archive}=await master.save();
  const {manifest,snapshot,original,glb}=archive;
  return canonicalJSON({kind,manifest,snapshot,original:Buffer.from(original).toString("base64"),
    glb:Buffer.from(glb).toString("base64")});
}
export async function parseMaster(text){
  const value=JSON.parse(text);
  record(value,"archive",["kind","manifest","snapshot","original","glb"]);
  const {kind,manifest,snapshot}=value;
  function decode(field){
    check(typeof value[field]==="string","archive","invalid binary field");
    const bytes=Buffer.from(value[field],"base64");
    check(bytes.toString("base64")===value[field],"archive","bad encoding");
    return Uint8Array.from(bytes);
  }
  return openMaster({kind,archive:{manifest,snapshot,original:decode("original"),glb:decode("glb")}});
}
