import {direct} from "../organic/direct.mjs";
import {check, key, sha, text} from "../organic/evidence.mjs";
import {registeredBuilder} from "../workshop/registered.mjs";
import {studioDocument} from "./document.mjs";
import {integrationStatus} from "../integration-status.mjs";

// Inputs and callbacks are supplied by the trusted consumer. The agent sees
// only the brief, permitted catalog, projected parameters and rendered evidence.
// No provider, filesystem or execution permission is conveyed by a recipe.
export function portraitSession(root,config,{master,probe,id}){
  check(config.builder==="registeredPortrait"&&text(id),"Expected registered authoring workspace");
  function assets(){
    check(config.registered.master===sha(master)&&config.registered.probe===sha(probe),"Changed portrait inputs");
  }
  assets();
  const discover=()=>direct(root,config,{action:"discover"});
  async function inspect(identity,revision){
    assets();
    if(revision===0){
      check((await discover()).identity===identity,"Rediscover this portrait");
      const b=registeredBuilder(config.registered);
      return {id,revision,params:b.baseline,proof:b.compile(b.baseline).proof,status:"unreviewed"};
    }
    return direct(root,config,{action:"inspect",identity,id,revision});
  }
  async function render(identity,revision){
    const receipt=await inspect(identity,revision);
    if(revision){
      const bake=await direct(root,config,{action:"bake",identity,id,revision});
      check(key(bake.receipt)===key(receipt),"Inconsistent bake");
    }
    const doc=studioDocument(config.registered,master,probe,receipt);
    return {...doc,receipt,artifact:receipt.proof.recipeSha256};
  }
  async function apply(identity,revision,decision){
    assets();
    check(config.authoring===true&&decision?.action==="edit"&&text(decision.reason)&&
      text(decision.limitations)&&Array.isArray(decision.changes)&&decision.changes.length>0,
      "Expected an explained edit with limitations");
    const patch=Object.create(null),current=await inspect(identity,revision);
    for(const row of decision.changes){
      check(row&&config.registered.controls.includes(row.name)&&!Object.hasOwn(patch,row.name)&&
        Object.keys(row).length===2,"Unapproved or duplicate control");
      patch[row.name]=row.value;
    }
    check(Object.entries(patch).some(([k,v])=>v!==current.params[k]),"No changed value");
    return direct(root,config,{action:"author",identity,id,revision,params:{...patch},
      edit:key({id,identity,revision,changes:{...patch}})});
  }
  return {discover,inspect,apply,render};
}

// A proposal to keep a candidate never certifies an improvement. Require
// an independent comparison covering every requested view and both orders.
export function comparePortrait({before,after,frames,views,verified}){
  check(text(before)&&text(after)&&before!==after&&Array.isArray(views)&&views.length&&
    new Set(views).size===views.length&&verified.length===2*views.length,"Incomplete evaluation");
  const receipts=new Set(),won=[],lost=[],inconclusive=[];
  let photographic=true;
  for(const view of views){
    const left=frames[before]?.[view],right=frames[after]?.[view];
    check(text(left)&&text(right)&&left!==right,"Missing or unchanged frame");
    const votes=[true,false].map(forward=>{
      const pair=verified.filter(r=>r.view===view&&r.left===(forward?before:after)&&
        r.right===(forward?after:before));
      const [r]=pair;
      check(pair.length===1&&text(r.receipt)&&!receipts.has(r.receipt)&&
        r.leftFrame===frames[r.left][view]&&r.rightFrame===frames[r.right][view]&&
        [before,after,"tie"].includes(r.winner)&&typeof r.photographic==="boolean","Stale or duplicate comparison");
      receipts.add(r.receipt);
      photographic=photographic&&r.photographic;
      return r.winner;
    });
    (votes.every(v=>v===after)?won:votes.every(v=>v===before)?lost:inconclusive).push(view);
  }
  const improved=won.length>0&&!lost.length;
  return {won,lost,inconclusive,improved,photographic,retained:improved?after:before};
}

export function capabilityReport(binding,originalIds,verifiedResolver){
  const qualification=integrationStatus(binding,originalIds,verifiedResolver);
  return {...qualification,status:qualification.fully_integrated?"verified":"outstanding"};
}
