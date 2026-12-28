import {createHash} from "node:crypto";
import {areasSafe,correspondences,field,withNormals} from "./dense-fit.mjs";
import {createCheekTissue} from "./tissue.mjs";
import {closeContact} from "./clay-contact.mjs";

const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const smooth=x=>(x=Math.min(1,Math.max(0,x)),x*x*(3-2*x));
const focal=400/Math.tan(19*Math.PI/360);
export const clayId=c=>sha(JSON.stringify({face:c.scene.meshes[0],eyes:c.landmarks,spacing:c.recipe.eyeSpacing}));

// Accept a matched pair of frontal captures from captureClayViews. The two
// shadows are a sensitivity check, never stereo depth information.
function observations(master,pair,reference){
  const hash=clayId(master), target=reference.observation;
  if(reference.png===undefined||target.image!==sha(reference.png)||!/^[a-f0-9]{64}$/.test(target.detector)||
     pair.length!==2||![true,false].every(flag=>pair.some(v=>v.contactShadows===flag))||
     new Set([target.image,...pair.map(v=>v.observation.image)]).size!==3)throw Error("Missing independent clay evidence");
  return pair.map(({hash:id,view,png,observation:o})=>{
    if(id!==hash||view!==0||o.width!==720||o.height!==800||o.detector!==target.detector||
       sha(png)!==o.image)throw Error("Stale clay capture");
    return correspondences(o,target);
  });
}

function consensus([a,b],reliability){
  const scale=(a.scale+b.scale)/2;
  const train=a.train.map((p,i)=>{
    const q=b.train[i];
    const agree=(x,y)=>Math.sign(x)===Math.sign(y)?Math.sign(x)*Math.min(Math.abs(x),Math.abs(y)):0;
    const noise=Math.hypot(p.u-q.u,p.v-q.v);
    const signal=Math.hypot(p.u+q.u,p.v+q.v)/2;
    const confidence=reliability?signal/(signal+noise+Number.EPSILON):1;
    return {x:(p.x+q.x)/2,y:(p.y+q.y)/2,u:confidence*agree(p.u,q.u),v:confidence*agree(p.v,q.v)};
  });
  return field({scale,train},720,800);
}

// Apply the image-plane residual to the skin. A reduced tetrahedral cheek
// patch takes the local tangential load in place of a rigid displacement.
export function refineRestShape(master,pair,reference,{gain=1,silhouette=1,central=1,reliability=false}={}){
  if(typeof reliability!=="boolean"||master.contact||master.restFit||![gain,silhouette,central].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||!gain)throw Error("Expected a fresh fitted head and positive gain");
  const sample=consensus(observations(master,pair,reference),reliability);
  const face=master.scene.meshes[0],p=face.positions,next=p.slice(),patches=[];
  const bounds=master.recipe.eyeSpacing;
  for(let i=0;i<p.length;i+=3){
    const [x,y,z]=p.slice(i,i+3);
    const eye=x<0?master.landmarks.leftGlobe:master.landmarks.rightGlobe;
    const orbit=Math.hypot(x-eye[0],y-eye[1],z-eye[2]);
    const mask=smooth((orbit/bounds-.28)/.22)*smooth(z/bounds)*smooth((y/bounds+2)/.6)*smooth((1.4-y/bounds)/.7);
    if(!mask)continue;
    const k=focal/(.97-z);
    const [u,v]=sample(360+x*k,400-(y+.024)*k);
    const outer=smooth((Math.hypot(x,y*.54)/bounds-.68)/.42);
    const mid=1-smooth((Math.hypot(x,y+bounds*.53)/bounds-.22)/.23);
    const influence=(1-outer*(1-silhouette))*(1-mid*(1-central));
    const weight=mask*gain*influence/Math.max(k,Math.hypot(u,v)/(.05*bounds));
    next[i]+=u*weight;
    next[i+1]-=v*weight;
  }
  for(const [side,eye] of [[-1,master.landmarks.leftGlobe],[1,master.landmarks.rightGlobe]]){
    const radius=.31*bounds;
    const patch=createCheekTissue(p,{radius,depth:radius*.6,center:[eye[0]+side*.1*bounds,eye[1]-.48*bounds,eye[2]+.19*bounds]});
    const [cx,cy,cz]=patch.center;
    const j=p.findIndex((v,i)=>i%3===0&&v===cx&&p[i+1]===cy&&p[i+2]===cz);
    if(j===-1)throw Error("Missing cheek attachment");
    const drag=[next[j]-cx,next[j+1]-cy,0];
    const {minJ,maxJ,volumeRatio,displacements}=patch.step(.2,drag);
    if(!(minJ>0&&Number.isFinite(maxJ)))throw Error("Inverted tissue");
    patches.push({side,drag,minJ,maxJ,volumeRatio,bound:patch.boundVertices});
    for(let i=0;i<p.length;i+=3){
      const blend=smooth(1-Math.hypot(p[i]-cx,p[i+1]-cy,p[i+2]-cz)/radius);
      if(!blend)continue;
      for(let k=i;k<i+3;k++)next[k]+=blend*(p[k]+displacements[k]-next[k]);
    }
  }
  if(!next.every(Number.isFinite)||!areasSafe(p,next,face.indices))throw Error("Unsafe skin edit");
  const edited=structuredClone(master);
  edited.scene.meshes[0]=withNormals(edited.scene.meshes[0],next);
  const candidate=closeContact(edited);
  candidate.restFit={base:clayId(master),reference:reference.observation.image,detector:reference.observation.detector,
    captures:pair.map(v=>v.observation.image),patches,gain,silhouette,central,reliability,verification:"pending",measuredDepth:false};
  return candidate;
}

const groups={
mouth:[61,146,91,181,84,17,314,405,321,375,291,185,40,39,37,0,267,269,270,409,78,95,88,178,87,14,317,402,318,324,308,191,80,81,82,13,312,311,310,415],
eyes:[33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7,263,466,388,387,386,385,384,398,362,382,381,380,374,373,390,249],
nose:[168,6,197,195,5,4,1,19,94,2,98,97,326,327,294,278,344,440,275,45,220,115,48,64,102,242],
outline:[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]};

// Match the dense-fit holdout partition. A regional failure vetoes the
// comparison even when a larger group dominates the aggregate score.
function residuals(pair,scale){
  const rms=rows=>scale/pair.scale*Math.sqrt(rows.reduce((s,p)=>s+p.u**2+p.v**2,0)/rows.length);
  const result={overall:rms(pair.validation)};
  for(const [name,ids] of Object.entries(groups)){
    result[name]=rms(pair.validation.filter((_,i)=>ids.includes(i*5+2)));
  }
  return result;
}

export function compareRestShapes(master,base,proposal,reference){
  const receipt=proposal.head.restFit;
  if(!receipt||receipt.base!==clayId(master)||receipt.reference!==reference.observation.image||
    receipt.detector!==reference.observation.detector||!base.head.contact||
    clayId(closeContact(master))!==clayId(base.head))throw Error("Unrelated rest study");
  const frames=[...base.frames,...proposal.frames];
  if(new Set([...receipt.captures,...frames.map(v=>v.observation.image)]).size!==6)
    throw Error("Repeated rest capture");
  const ordered=take=>observations(take.head,[...take.frames].sort((a,b)=>Number(a.contactShadows)-Number(b.contactShadows)),reference);
  const a=ordered(base),b=ordered(proposal);
  const regressions=[];
  const views=a.map((row,i)=>{
    const light=i?"contact":"normal";
    const before=residuals(row,row.scale),after=residuals(b[i],row.scale);
    for(const key of Object.keys(before)){
      if(after[key]>before[key]||(key==="overall"&&after[key]===before[key]))regressions.push(light+"/"+key);
    }
    return {light,before,after};
  });
  return {views,regressions,frontalImprovement:!regressions.length,profile:"unverified"};
}
