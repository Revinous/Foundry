// Host-owned paths only. Artist input stops at the Workshop parameter schema.
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {constrainStage} from "./placement-controls.mjs";
import {library} from "./library.mjs";
import {openOrganicWorkshop} from "../workshop/organic.mjs";
import {releaseReferences,resolveReferences} from "./references.mjs";
import {check,key,sha,bytes} from "./evidence.mjs";

export async function direct(root, config, request) {
  const {brief,scope,builder,placements=[],entries=[],byteLimit,referenceIds=[]}=config;
  check(!config.assets?.length,"Register references with a scoped library");
  check((builder==="capture")===(config.capture!==undefined),"Missing or unexpected scan grant");
  const registered=config.registered;
  check((builder==="registeredPortrait")===(registered!==undefined),"Missing or unexpected registered portrait grant");
  if(registered!==undefined)check(registered&&typeof registered==="object"&&
    !config.creativeAuthoring&&!config.portraitGrant&&!placements.length&&!entries.length&&!referenceIds.length,
    "Conflicting registered portrait scopes");
  const capture=builder==="capture"?await (await import("../workshop/capture.mjs")).registeredCapture(root,config):undefined;
  const inventory=entries.length?library({scope,entries,byteLimit}):null;
  if(request.action==="search"){
    check(inventory,"Missing approved local catalog");
    return inventory.search(request.query,request.kind);
  }
  check((!placements.length&&!referenceIds.length)||inventory,"Provide approved library entries");
  const stage=constrainStage(placements.length?await inventory.stage(placements):undefined,inventory,config);
  if(request.action==="authorize"){
    check(stage&&stage.lock===request.placement,"Stale model placements");
    return stage.authorize(request.use);
  }
  const supplied=referenceIds.map(id=>{
    const item=entries.find(e=>e.id===id);
    check(item?.kind==="reference","Unapproved reference");
    return item;
  });
  const references=await resolveReferences({brief,scope,supplied},{
    readSupplied:item=>inventory.readReference(item.id)
  });
  let host;
  try {
    check(supplied.length===references.records.length,"Missing, expired or ambiguous local reference");
    const canWrite=config.authoring===true;
    host=openOrganicWorkshop({database:join(root,"workshop.db"),scope,brief,references,stage,allowModeling:canWrite,creativeAuthoring:config.creativeAuthoring,portraitGrant:config.portraitGrant,capture,registered});
    const catalog=await host.call("discover",request.action==="discover"?{query:request.query}:{});
    const spec=catalog.builders.find(x=>x.id===builder);
    check(spec,"Unavailable builder");
    const identity=key({spec,brief,scope,...(registered?{registered:key(registered)}:{}),...(capture?{capture:capture.lock}:{}),lock:references.lock,...(config.portraitGrant?{grant:config.portraitGrant}:{}),...(stage?{placement:stage.lock}:{})});
    if(request.action==="discover")return {builder:spec,identity,...(registered?{
      operations:canWrite?["discover","author","inspect","bake"]:["discover","inspect","bake"],
      status:"Bakes return a candidate recipe. Host must verify source digests, render and review it. "+
        (registered.views?"Verified multi-view geometry is already applied to the master.":"No calibrated multi-view observations are attached.")
    }:{}),...(capture?{subject:capture.identity}:{}),...(builder==="humanoid"&&catalog.regions?{regions:catalog.regions}:{}),references:{...catalog.references,...(stage?{placed:placements.map(p=>p.id),placement:stage.lock}:{})}};
    const {id,revision,action,edit,identity:catalogId,...input}=request;
    check(catalogId===identity,"Rediscover this exact scope before editing");
    check(["author","region","inspect","bake"].includes(action),"Unknown operation");
    if(action==="inspect"){
      check(Object.keys(input).every(k=>k==="current"),"Unknown inspection field");
      const saved=await host.call("inspect",{id,revision,...input});
      check(saved.builder===builder,"Mismatched inspection");
      return saved;
    }
    if(action==="author"||action==="region"){
      check(canWrite,"Modeling permission required");
      const scoped=action==="region";
      const allowed=scoped?["region","control","value","expected","target","unit"]:["params"];
      check((!scoped||builder==="humanoid")&&Object.keys(input).every(k=>allowed.includes(k)),"Unknown author field");
      if(revision&&!scoped){
        const saved=await host.call("inspect",{id,revision});
        check(saved.builder===builder,"Mismatched authoring builder");
      }
      const operation={...input,id,base:revision,request:edit};
      if(!revision&&!scoped)operation.builder=builder;
      const result=await host.call(scoped?"region":revision?"parameters":"create",operation);
      return {revision:result.revision,proof:result.proof,status:result.status,
        ...(result.portrait?{portrait:result.portrait}:{})};
    }
    if(registered){
      check(!Object.keys(input).length&&edit===undefined,"Unknown registered bake field");
      return await host.bake(id,revision);
    }
    const {film,world,receipt}=await host.bake(id,revision);
    check(receipt.builder===builder&&sha(film)===receipt.proof.filmSha256,"Mismatched bake");
    const output=join(root,receipt.proof.filmSha256+"-"+receipt.proof.worldSha256);
    await mkdir(output,{recursive:true});
    for(const [name,body] of [["source.film.json",film],["source.world.json",world]]){
      const path=join(output,name);
      try{await writeFile(path,body,{flag:"wx"});}
      catch(e){if(e.code!=="EEXIST"||sha(await bytes(path))!==sha(body))throw e;}
    }
    return {output,receipt};
  }finally{host?.close();releaseReferences(references);}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [config,request]=process.argv.slice(2);
  const read=async file=>JSON.parse(await readFile(file,"utf8"));
  const settings=await read(config);
  console.log(JSON.stringify(await direct(resolve(config,".."),settings,await read(request))));
}
