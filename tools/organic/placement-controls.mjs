// The trusted parent, never the artist, marks axes as editable before discovery.
import {check,key} from "./evidence.mjs";

export function constrainStage(stage, library, config){
  if(!Object.hasOwn(config,"placementLimits"))return stage;
  const limits=config.placementLimits;
  check(stage&&limits&&typeof limits==="object"&&!Array.isArray(limits),"Missing placement policy");
  const entries=[],controls={};
  const originals=structuredClone(config.placements);
  for(const [id,bounds] of Object.entries(limits)){
    const slot=originals.findIndex(item=>item.id===id);
    check(slot>=0&&Array.isArray(bounds)&&bounds.length===3&&
      !config.protected?.includes(id)&&!config.protected?.includes("instance."+id),
      "Unknown or protected placement");
    for(const [i,axis] of ["X","Y","Z"].entries()){
      const range=bounds[i],current=originals[slot].translation[i];
      check(Array.isArray(range)&&range.length===2&&range.every(Number.isFinite)&&
        range[0]<=current&&current<=range[1],"Placement limits must contain the original");
      if(range[0]===range[1])continue;
      const field="place_"+key(id).slice(0,16)+"_"+axis;
      check(!Object.hasOwn(controls,field),"Ambiguous placement controls");
      controls[field]={type:"number",minimum:range[0],maximum:range[1],unit:"m",
        description:"Parent "+axis+" of "+id+" in metres. Initial "+current+". Shared model unchanged."};
      entries.push({i,slot,field});
    }
  }
  check(entries.length,"No editable placement axes");
  return {...stage,lock:key({placement:stage.lock,controls}),controls,
    async resolve(params){
      stage.current();
      const copy=structuredClone(originals);
      for(const {i,slot,field} of entries){
        if(!Object.hasOwn(params,field))continue;
        const value=params[field],rule=controls[field];
        check(Number.isFinite(value)&&value>=rule.minimum&&value<=rule.maximum,"Axis outside host grant");
        copy[slot].translation[i]=value;
        delete params[field];
      }
      const moved=await library.stage(copy);
      stage.current();
      return moved;
    },
    async authorize(use){
      const allowed=await stage.authorize(use);
      return {...allowed,lock:this.lock};
    }};
}
