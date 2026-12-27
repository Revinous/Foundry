// Read-only, project-owned catalog. Search never reads media. Scene data
// cannot supply paths, choose its own rights or change byte limits.
import { lstat, open } from "node:fs/promises";
import { createAssembly, importGLB, samplePose, validateScene } from "../../dist/index.js";
import { check, key, digest, sha, text } from "./evidence.mjs";
import {captureRecord,inspectSpecimen,previewLevels,survey} from "./specimen.mjs";

function permitted(entry,scope) {
  const r=entry.rights;
  return r?.scope===scope && r.inspect===true && text(r.receipt) &&
    Date.parse(r.expires)>Date.now();
}

function sizeOf(scene) {
  const meshes=new Map(scene.meshes.map(m=>[m.id,m]));
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v);
  const pose=samplePose(scene,null,0);
  for(const [i,node] of scene.nodes.entries()) {
    if(!node.meshId) continue;
    const p=meshes.get(node.meshId).positions, m=pose.nodes[i].worldMatrix;
    for(let j=0;j<p.length;j+=3)for(let k=0;k<3;k++) {
      const v=m[k]*p[j]+m[k+4]*p[j+1]+m[k+8]*p[j+2]+m[k+12];
      lo[k]=Math.min(lo[k],v);
      hi[k]=Math.max(hi[k],v);
    }
  }
  return {lo,hi,metres:hi.map((v,k)=>v-lo[k])};
}

export function library({scope,entries,byteLimit}) {
  check(text(scope)&&Number.isSafeInteger(byteLimit)&&byteLimit>0,"Missing host allowance");
  const all=new Map();
  for(const e of entries) {
    check([e.id,e.source,e.title,e.publisher,e.terms,e.file,e.attribution].every(text)&&
      digest(e.sha256)&&!all.has(e.id)&&["reference","model"].includes(e.kind),"Invalid catalog entry");
    all.set(e.id,e);
  }
  function search(query,kind) {
    check(text(query),"Specify search terms");
    const terms=query.trim().toLowerCase().split(/\s+/);
    return [...all.values()].filter(e=>permitted(e,scope)&&e.kind===kind&&
      terms.every(word=>[e.title,e.publisher,...(e.tags??[])].join(" ").toLowerCase().includes(word)))
      .map(({id,title,publisher,terms,source,sha256,attribution})=>
        ({id,title,publisher,terms,source,sha256,attribution}));
  }
  const allowed=(e,use)=>permitted(e,scope)&&e.rights[use]===true;
  async function read(id,use) {
    const e=all.get(id);
    check(e&&allowed(e,use),"Missing current asset permission");
    const {file,sha256}=e;
    const stat=await lstat(file);
    check(stat.isFile()&&stat.size>0&&stat.size<=byteLimit,"Unsupported asset or size");
    const fd=await open(file,"r");
    try {
      const live=await fd.stat();
      check(live.ino===stat.ino&&live.dev===stat.dev&&live.size===stat.size,"Changed file");
      const bytes=Buffer.alloc(stat.size);
      let at=0;
      while(at<bytes.length){
        const {bytesRead}=await fd.read(bytes,at,bytes.length-at,at);
        check(bytesRead,"Truncated asset");
        at+=bytesRead;
      }
      check((await fd.stat()).size===at&&sha(bytes)===sha256&&e.sha256===sha256&&allowed(e,use),
        "Changed or revoked asset");
      return bytes;
    }finally{await fd.close();}
  }
  async function inspect(id,use="inspect") {
    const entry=all.get(id);
    check(entry?.kind==="model","Unknown model");
    const binary=await read(id,use);
    let imported;
    try {imported=importGLB(binary);}
    catch(err){return {record:{id,sha256:entry.sha256,accepted:false,losses:[{issue:err.message}]}};}
    const {scene,report}=imported;
    const geometry=inspectSpecimen(scene);
    const losses=[...geometry.losses,...report.filter(item=>item.path!=="asset")];
    if(scene.clips.length)losses.push({issue:"Animated model requires rig import"});
    const box=sizeOf(scene);
    const record={id,sha256:entry.sha256,box,report,geometry,losses};
    if(!losses.length){
      try {record.capture=captureRecord(scene,entry,box,geometry);}
      catch(err){losses.push({issue:err.message});}
    }
    record.accepted=!losses.length;
    return {scene,record};
  }
  const policy=e=>key({id:e.id,kind:e.kind,file:e.file,sha256:e.sha256,source:e.source,terms:e.terms,
    attribution:e.attribution,title:e.title,publisher:e.publisher,measurement:e.measurement,specimen:e.specimen,
    receipt:e.rights?.receipt,expires:e.rights?.expires,diagnostic:e.rights?.diagnostic});
  async function stage(input) {
    const placements=structuredClone(input);
    const assets=[],manifest=[];
    const policies=new Map();
    const selected=new Set(placements.map(p=>p.assetId));
    for(const id of [...selected].sort()) {
      const entry=all.get(id);
      check(entry?.kind==="model","Unknown model");
      policies.set(id,policy(entry));
      const {scene,record:surveyed}=await inspect(id,"derive");
      const {report,box,capture}=surveyed;
      check(surveyed.accepted,"Only lossless static placements are supported. "+
        surveyed.losses.map(row=>row.issue??row.detail).join(", "));
      const {title,terms,source,publisher,sha256,attribution,measurement,rights}=entry;
      const record={id,title,terms,source,publisher,sha256,attribution,measurement:structuredClone(measurement),box,
        ...(capture?{capture}:{}),
        receipt:rights.receipt,expires:rights.expires,report};
      manifest.push(record);
      assets.push({id,source:scene,provenance:key(record)});
    }
    const instances=placements.map(({id,assetId,translation,rotation})=>{
      const transform={translation};
      if(rotation)transform.rotation=rotation;
      check(Array.isArray(translation)&&translation.length===3&&translation.every(Number.isFinite),
        "Expected placement in metres");
      return {id,assetId,transform};
    });
    const assembly=await createAssembly({assets,instances});
    const mapping=assembly.paths.map((path,i)=>({placement:path.id,asset:instances[i].assetId,
      root:path.root,nodes:path.nodes}));
    const placed=assembly.scene();
    const meshDigests=new Map(placed.meshes.map(m=>[m.id,key(m)]));
    const nodeDigests=new Map(placed.nodes.map(n=>[n.id,key(n)]));
    function measure(scene){
      // A landmark can keep its length while another part, placement, or parent changes.
      // Require the whole staged structure to match first.
      for(const [list,expected] of [[scene.meshes,meshDigests],[scene.nodes,nodeDigests]]){
        const observed=new Map(list.map(item=>[item.id,item]));
        check(observed.size===list.length&&[...expected].every(([id,hash])=>
          observed.has(id)&&key(observed.get(id))===hash),"Stale specimen placement");
      }
      const pose=samplePose(scene,null,0);
      return mapping.map(item=>{
        const row=manifest.find(e=>e.id===item.asset);
        const pair=row.capture?.metadata.held;
        return {...structuredClone(item),source:row.sha256,
          ...(pair?{held:survey(scene,item.nodes,pair,pose)}:{})};
      });
    }
    if(manifest.some(row=>row.capture)){
      const measurements=measure(placed);
      for(const row of manifest)if(row.capture)row.placements=measurements.filter(p=>p.asset===row.id);
    }
    function current(){
      check(manifest.every(row=>{
        const e=all.get(row.id);
        return allowed(e,"derive")&&e.rights.receipt===row.receipt&&e.sha256===row.sha256&&
          e.rights.expires===row.expires&&policy(e)===policies.get(row.id);
      }),"Expired asset");
    }
    current();
    const lock=key({scope,manifest,revision:assembly.revision});
    async function replace(from,to,approval){
      current();
      check(from!==to&&selected.has(from)&&!selected.has(to),"Expected a different, unused catalog model");
      const {scene,record}=await inspect(to,"derive");
      check(record.accepted&&!record.capture?.metadata.derivative?.losses?.length,"Replacement loses source features");
      const revised=placements.map(p=>p.assetId===from?{...p,assetId:to}:p);
      const next=await stage(revised);
      const replacement=next.manifest.find(e=>e.id===to);
      check(replacement.sha256===record.sha256,"Replacement changed during staging");
      const asset={id:from,source:scene,provenance:key(replacement)};
      const update=await assembly.previewUpdate(asset);
      current();next.current();
      const proposed={from,to,base:lock,next:next.lock,update};
      if(!approval)return proposed;
      check(key(proposed)===key(approval),"Stale prototype approval");
      await assembly.applyUpdate(asset,approval.update);
      current();next.current();
      return {placements:revised,stage:next};
    }
    return {lock,manifest:structuredClone(manifest),current,
      previewReplacement:(from,to)=>replace(from,to),
      applyReplacement(approval){
        check(approval&&approval.base===lock,"Missing approved replacement");
        return replace(approval.from,approval.to,structuredClone(approval));
      },
      measure(scene){current();return measure(scene);},
      async authorize(use){
        check(["export","disclose"].includes(use),"Unknown external use");
        current();
        const credits=[];
        for(const row of manifest){
          check(row.capture?.qualification!=="diagnostic","Diagnostic derivative cannot leave the local study");
          await read(row.id,use);
          credits.push({asset:row.id,sha256:row.sha256,attribution:row.attribution,terms:row.terms,
            source:row.source,placements:mapping.filter(p=>p.asset===row.id).map(p=>p.placement)});
        }
        current();
        check(manifest.every(row=>allowed(all.get(row.id),use)),"Expired asset");
        return {lock,use,credits};
      },
      attach(base){
        current();
        const added=assembly.scene();
        const scene={...base};
        for(const field of ["nodes","materials","meshes"])
          scene[field]=[...base[field],...added[field]];
        validateScene(scene);
        return scene;
      }};
  }
  return {search,stage,
    async inspectSpecimen(id){return (await inspect(id)).record;},
    async previews(id,options){
      const {scene,record}=await inspect(id,"derive");
      check(record.accepted,"Invalid specimen");
      const levels=previewLevels(scene,options);
      const source=record.sha256, grant=policy(all.get(id));
      return {source,levels:levels.map(({mesh,...rest})=>rest),
        select({pixelsPerMetre,errorPixels}){
          check(allowed(all.get(id),"derive")&&policy(all.get(id))===grant,"Expired asset");
          check(Number.isFinite(pixelsPerMetre)&&pixelsPerMetre>0&&Number.isFinite(errorPixels)&&errorPixels>=0,
            "Invalid projection budget");
          const index=levels.findLastIndex(l=>l.maxDeviation*pixelsPerMetre<=errorPixels);
          const level=levels[index];
          return {source,detail:["source","middle","distant"][index+1],
            boundPixels:level?level.maxDeviation*pixelsPerMetre:0,
            mesh:structuredClone(level?.mesh??scene.meshes[0])};
        }};
    },readReference(id,use="context"){
    check(["context","disclose"].includes(use)&&all.get(id)?.kind==="reference","Not a reference");
    return read(id,use);
  }};
}
