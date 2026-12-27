import {applySkin} from "./skin.mjs";
import {applyOptics} from "./optics.mjs";
import {applyFibers} from "./fibers.mjs";
import {epidermis,irisAtlas,scleraAtlas,jerseyAtlas} from "./paint.mjs";

const tint=(rgb,r,g=r,b=r)=>rgb.map((x,i)=>Math.min(1,x*[r,g,b][i]));

export function finishes(scene,c){
  const skin=(r,g,b)=>tint(c.skin,r,g,b);
  const hair=(r,g,b)=>tint(c.hairColor,r,g,b);
  const wool=r=>tint(c.wool,r);
  const library={
    face:[skin(1.07),.51],dermis:[skin(.93,.88,.82),.56],neck:[skin(.91,.84,.84),.56],
    crease:[skin(.092,.037,.038),.66],ear:[skin(.72,.53,.54),.53],
    lip:[skin(.73,.44,.52),.50],blush:[skin(.84,.55,.65),.45],
    innerLip:[skin(.32,.12,.14),.51],seal:[skin(.107,.052,.049),.49],
    lid:[skin(.82,.67,.66),.54],lower:[skin(.86,.74,.73),.55],
    waterline:[skin(.91,.68,.64),.29],corner:[skin(.78,.48,.48),.31],
    tear:[[.995,.995,.99],.063,0,1],lash:[hair(.22),.58],lashesLower:[hair(.46),.57],
    White:[[.355,.332,.306],.49],Iris:[c.iris,.63],Pupil:[[.004,.003,.002],.84],
    Cornea:[[.999,.999,.997],.061,0,1],
    locks:[hair(.86),.52],hairDark:[hair(.45),.54],hairFine:[hair(1.61),.48],
    brow:[hair(.68),.58],browFine:[hair(1.46),.58],
    tendril:[hair(1.18),.46],tendrilLight:[hair(1.51),.46],
    beard:[hair(.78),.61],silver:[[.21,.177,.15],.49],silverBeard:[[.151,.111,.088],.52],
    wool:[wool(1),.86],welt:[wool(.89),.8],knit:[wool(1.15),.83],nap:[wool(1.28),.91],
    brass:[[.83,.51,.19],.32,.95],gold:[[.96,.617,.23],.235,.96],jade:[[.024,.251,.214],.16,.09]
  };
  const world={skin:{face:c.scatter},hair:[],fabric:[],relief:{},pigment:{},roughnessMap:{}};
  const seed=c.seed>>>0;
  for(const mesh of scene.meshes){
    const {id}=mesh;
    const region=id.replace(/^(left|right)/,"");
    const [baseColor,roughness,metallic=0,transmission]=library[region];
    const spec={id,baseColor,metallic,roughness};
    if(transmission)spec.transmission=transmission;
    if(region==="Iris"){
      spec.baseColorPng=irisAtlas(seed+(id==="leftIris"?0:1),c.eyeClarity,(c.ocularDetail||0)*c.eyeResponse,c.referenceFit);
      spec.baseColor=tint(c.iris,1+.72*c.eyeClarity,1+.58*c.eyeClarity,1+.38*c.eyeClarity);
    }
    if(region==="Cornea")spec.roughness-=.033*c.eyeClarity;
    if(region==="White")spec.baseColor=tint(baseColor,1-.19*c.eyeClarity);
    if(c.expression){
      if(region==="White")spec.baseColor=tint(spec.baseColor,1-.21*c.expression);
      if(["lower","lid","waterline"].includes(id)){
        spec.baseColor=tint(baseColor,1+.051*c.expression,1+.12*c.expression,1+.106*c.expression);
      }
      if(["lip","blush","seal"].includes(id))spec.roughness+=.082*c.expression;
    }
    if(id==="wool"&&c.knitDepth){
      spec.baseColorPng=jerseyAtlas(c.knitDepth);
      spec.baseColor=wool(1+.23*c.knitDepth);
    }
    if(["hairFine","locks","tendril"].includes(id))spec.roughness+=.08*c.looseHair;
    if(id==="seal")spec.baseColor=tint(baseColor,1+c.facialDetail*.58);
    if(c.portraitAnatomy){
      const a=c.portraitAnatomy;
      const blend=(to,w)=>spec.baseColor.map((v,i)=>v+w*a*(to[i]-v));
      if(region==="Cornea")spec.roughness+=a*.083;
      if(region==="White")spec.baseColor=blend([.223,.197,.186],.78);
      if(["lid","lower"].includes(id)){
        spec.baseColor=blend(c.skin,id==="lid"?.48:.63);
        spec.roughness+=.04*a;
      }
      if(["lip","blush"].includes(id))spec.baseColor=blend(skin(.88,.72,.74),.61);
      if(id==="seal")spec.baseColor=blend(skin(.31,.15,.15),.69);
      if(["locks","hairDark","hairFine"].includes(id))spec.roughness+=.093*a;
    }
    if(c.vermilion&&["lip","blush","seal"].includes(id)){
      const upper=id==="lip",edge=id==="seal";
      const target=edge?skin(.12,.038,.052):upper?skin(.68,.35,.46):skin(.92,.54,.68);
      spec.baseColor=spec.baseColor.map((v,i)=>v+c.vermilion*(target[i]-v));
      spec.roughness+=c.vermilion*((edge?.48:upper?.42:.345)-spec.roughness);
    }
    if(region==="White")spec.baseColorPng=scleraAtlas(seed+(id==="leftWhite"?0:1),c.lidContour||0);
    if(id==="face")spec.baseColorPng=epidermis(c);
    if(["locks","hairDark","hairFine","brow","browFine","tendril","tendrilLight","beard",
      "silver","silverBeard","lash","lashesLower"].includes(id))world.hair.push(id);
    if(["wool","knit","welt","nap"].includes(id))world.fabric.push(id);
    scene.materials.push(spec);
  }
  world.relief={
    face:{scale:c.poreHeight*(1-.19*c.facialDetail)*(1-.33*c.expression)*(1-.37*c.portraitAnatomy),cycles:145,seed},lip:{scale:7e-6,cycles:51,seed},
    blush:{scale:7e-6,cycles:48,seed},locks:{scale:.000071,cycles:91,seed,tiles:[2,.32]},
    wool:{scale:.000171,cycles:115,seed,tiles:[1,1.7],angle:17},neck:{scale:.000034,cycles:130,seed}
  };
  world.pigment={
    wool:{strength:.19,cycles:91,seed},locks:{strength:.48,cycles:89,seed,tiles:[2,.21]},
    face:{strength:.046,cycles:46,seed},lip:{strength:.13,cycles:15,seed},
    blush:{strength:.12,cycles:13,seed}
  };
  world.roughnessMap={
    face:{strength:.145+.18*c.portraitAnatomy,cycles:Math.round(67-53*c.portraitAnatomy),seed},lip:{strength:.23,cycles:27,seed},
    locks:{strength:.24,cycles:79,seed},wool:{strength:.11,cycles:112,seed}
  };
  if(c.complexion){
    world.pigment.face.strength*=1-.43*c.complexion;
    world.roughnessMap.face.strength*=1-.42*c.complexion;
    world.relief.face.scale*=1-.24*c.complexion;
  }
  if(c.skinResponse)applySkin(scene,c,world);
  if(c.skinTransport)world.skinOptics={face:{sample:c.skinSample,weight:c.skinTransport}};
  if(c.eyeResponse)applyOptics(scene,c,world);
  if(c.fiberResponse||c.hairDynamics)applyFibers(scene,c.fiberResponse?c:{...c,fiberResponse:1},world);
  return world;
}
