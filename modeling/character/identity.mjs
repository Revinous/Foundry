// Author-directed variation. Age keys interpolate design choices, never infer
// a person's medical history, ancestry or development from an image.
import {saveCharacter} from "./index.mjs";
import {portraitTraits} from "./portrait-traits.mjs";
import {applyRegisteredIdentity,resolveRegisteredIdentity} from "./registered-identity.mjs";

function fields(value,allowed){
  if(!value||typeof value!=="object"||Array.isArray(value)||
    Object.keys(value).some(k=>!allowed.includes(k)))
    throw Error("Unexpected identity profile fields");
}

export function characterAtAge(profile,years){
  const {identity,skin={},keys,version,structure={}}=profile;
  if(![1,2].includes(version)||!Array.isArray(keys)||!keys.length||!Number.isFinite(years)||
     !identity||!Number.isInteger(identity.seed))throw Error("Invalid character timeline");
  let base=JSON.parse(saveCharacter(identity));
  const keySet=["age","noseWidth","weathering","oil","freckles","birthmark"];
  const initial=portraitTraits({...skin,seed:base.seed});
  const shape={seed:base.seed,variation:0,skullWidth:0,earLength:0,noseProjection:0,...structure};
  if(version===2){
    fields(profile,["version","identity","structure","skin","keys"]);
    fields(skin,["freckles","birthmark","weathering","oil","strength"]);
    fields(structure,["variation","skullWidth","earLength","noseProjection"]);
    keySet.push("aging","earLength","noseProjection");
    const r=resolveRegisteredIdentity(shape);
    // Transfer shared proportions to the procedural bust only when the
    // artist hasn't chosen explicit dimensions. Preserve both cage types.
    const set=(key,delta,min,max)=>{
      if(!Object.hasOwn(identity,key))base[key]=Math.min(max,Math.max(min,base[key]+delta));
    };
    set("jawWidth",r.vaultMm*.75+r.cheekMm*.3,48,57);
    set("neckRadius",r.vaultMm*.44,37,45);
    set("noseWidth",r.alarMm*.08,.79,1.26);
    set("browDepth",r.tipMm*.2,3,6);
  }
  let prev={age:base.age,noseWidth:base.noseWidth,weathering:initial.weathering,
    oil:initial.oil,freckles:skin.freckles??Math.min(1,base.freckles),birthmark:initial.birthmark,
    aging:0,earLength:shape.earLength,noseProjection:shape.noseProjection};
  const frames=keys.map((k,i)=>{
    if(!Number.isFinite(k?.years)||k.years<18||i&&keys[i-1].years>=k.years||
      Object.keys(k).some(x=>x!=="years"&&!keySet.includes(x)))throw Error("Invalid adult age key");
    prev={...prev,...k};
    portraitTraits(prev);
    if(version===2)resolveRegisteredIdentity({...shape,aging:prev.aging,
      earLength:prev.earLength,noseProjection:prev.noseProjection});
    saveCharacter({...base,age:prev.age,noseWidth:prev.noseWidth});
    return prev;
  });
  const right=frames.findIndex(k=>years<=k.years);
  if(years<frames[0].years||right<0)throw Error("Age outside authored span");
  const a=frames[Math.max(0,right-1)],b=frames[right];
  const t=a===b?0:(years-a.years)/(b.years-a.years);
  const values=Object.fromEntries(keySet.map(k=>[k,a[k]*(1-t)+b[k]*t]));
  const {age,noseWidth,earLength,noseProjection,aging,...material}=values;
  return {character:JSON.parse(saveCharacter({...base,age,noseWidth,freckles:values.freckles})),
    intrinsic:portraitTraits({...skin,...material,seed:base.seed}),
    ...(version===2?{registered:{...shape,aging,earLength,noseProjection}}:{})};
}

// Evaluate from the same stored rest pose for every age. The caller owns UV,
// groom binding, visibility and pose data and must refresh their dependencies.
export function registeredAtAge(restMesh,profile,years){
  const frame=characterAtAge(profile,years);
  if(!frame.registered)throw Error("Registered identity requires a version 2 profile");
  return {...frame,...applyRegisteredIdentity(restMesh,frame.registered)};
}
