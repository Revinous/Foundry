// Trusted policy is supplied separately on every open. Never serialize paths into a proposal.
import {join} from "node:path";
import {mkdir} from "node:fs/promises";
import {direct} from "./direct.mjs";
import {check,key,sourceOf} from "./evidence.mjs";

const vector=v=>Array.isArray(v)&&v.length===3&&[0,1,2].every(i=>Number.isFinite(v[i]));
export async function placementLock(dir,policy,plan){
  await mkdir(dir,{recursive:true});
  const {config,limits,params}=policy;
  check(config.authoring===true&&config.scope===plan.scope&&config.brief===plan.brief&&
    config.placements?.length&&limits&&params,"Missing scoped placement grant");
  const {identity}=await direct(dir,config,{action:"discover"});
  return key({identity,limits,params,placements:config.placements});
}
export async function translate(dir,policy,edit,source,protectedIds,target,op){
  check(policy&&edit.version===1&&edit.kind==="placement.translation"&&edit.targetId===target&&
    edit.space==="parent"&&edit.units==="m"&&Object.keys(edit).length===7&&
    vector(edit.expected)&&vector(edit.value)&&key(edit.expected)!==key(edit.value),"Invalid placement correction");
  const config=structuredClone(policy.config);
  const range=Object.hasOwn(policy.limits,target)&&policy.limits[target];
  check(Array.isArray(range)&&range.length===3&&edit.value.every((v,i)=>{
    const axis=range[i];
    return Array.isArray(axis)&&axis.length===2&&axis.every(Number.isFinite)&&axis[0]<=v&&v<=axis[1];
  }),"Outside permitted region");
  const root="instance."+target;
  const owners=new Set([target,root,"gate."+target]);
  const {nodes}=source.scene;
  const byId=new Map(nodes.map(n=>[n.id,n]));
  for(const n of nodes){
    for(let p=n;p;p=byId.get(p.parentId)){
      if(p.id===root){owners.add(n.id);break;}
    }
  }
  check(!protectedIds.some(id=>owners.has(id)),"Protected placement");
  for(const p of config.placements){
    const pos=byId.get("instance."+p.id)?.transform.translation;
    check(vector(pos),"Missing staged instance");
    p.translation=[...pos];
  }
  const placement=config.placements.find(p=>p.id===target);
  check(placement&&key(placement.translation)===key(edit.expected),"Stale placement");
  const work=join(dir,"placement-"+op);
  await mkdir(work,{recursive:true});
  const before=await direct(work,config,{action:"discover"});
  placement.translation=edit.value;
  const {identity}=await direct(work,config,{action:"discover"});
  check(identity!==before.identity,"Unchanged catalog identity");
  const req={identity,id:"placement",revision:0};
  const {revision}=await direct(work,config,{...req,action:"author",edit:"place",params:policy.params});
  const {output}=await direct(work,config,{...req,revision,action:"bake"});
  const candidate=await sourceOf({film:join(output,"source.film.json"),world:join(output,"source.world.json")});
  byId.get(root).transform.translation=edit.value;
  // Fail closed on any unrepresented edit, including a recipe that would erase a retained material.
  check(key(source.scene)===key(candidate.scene)&&key(source.world)===key(candidate.world)&&
    key({...source.cut,revision:null})===key({...candidate.cut,revision:null}),"Unexpected placement side effects");
  return {previous:before.identity,identity,revision,root};
}


// Only values of a named existing key may move. Time, interpolation, event
// boundaries, identity and every other channel remain immutable.
export function motionEdit(scene, edit, target, plan){
  check(edit.kind==="motion.translation"&&edit.version===1&&edit.targetId===target&&edit.units==="m"&&
    Object.keys(edit).length===9&&edit.space==="parent"&&vector(edit.expected)&&vector(edit.value)&&
    key(edit.expected)!==key(edit.value)&&Number.isFinite(edit.timeMs),"Invalid motion correction");
  const rules=(plan.motion??[]).filter(p=>p.node===target&&p.clip===edit.clip&&p.timeMs===edit.timeMs);
  const rule=rules[0];
  check(rules.length===1&&edit.value.every((v,i)=>Number.isFinite(rule.min?.[i])&&
    Number.isFinite(rule.max?.[i])&&v>=rule.min[i]&&v<=rule.max[i]),"Undeclared motion change");
  const nodes=new Map(scene.nodes.map(n=>[n.id,n]));
  for(const node of scene.nodes){
    if(!plan.protected.includes(node.id))continue;
    for(let ancestor=node;ancestor;ancestor=nodes.get(ancestor.parentId))
      check(ancestor.id!==target,"Protected motion");
  }
  const clip=scene.clips.find(c=>c.id===edit.clip);
  const tracks=clip?.tracks.filter(t=>t.nodeId===target&&t.channel==="translation");
  const frame=tracks?.[0]?.keys.find(k=>k.timeMs===edit.timeMs);
  check(tracks?.length===1&&frame&&key(frame.value)===key(edit.expected),"Stale motion key");
  const before=key(scene.clips);
  frame.value=[...edit.value];
  return {before,after:key(scene.clips),target,clip:edit.clip,timeMs:edit.timeMs};
}
export function motionComparison(diff, before, after, scope){
  if(!scope||diff.differences.length!==1||diff.differences[0]!=="timeline")return diff;
  check(scope.before===before.controls.timeline&&scope.after===after.controls.timeline,"Unexpected motion changes");
  return {...diff,matched:true,authorized:scope};
}
