import {follicle} from "./measurements.mjs";
import {mix,sequence,smooth,tau} from "./surface.mjs";
const {cos,sin,min,max,round}=Math;
const quantize=v=>round(v*1e7)/1e7;

// Static hair proxies are independent swept tubes. Recover their ring centers
// in head space so the native fibers follow exactly the same authored parting,
// silhouette and roots as the triangle fallback, including through head turns.
function* centers({positions,uv}){
  const count=positions.length/3;
  if(uv.length!==count*2)throw Error("Invalid groom coordinates");
  let i=0;
  while(i<count){
    const line=[];
    do{
      const start=i, v=uv[2*i+1], p=[0,0,0];
      if(uv[i*2]!==0||(!line.length&&v!==0))throw Error("Invalid groom ring");
      do{
        for(let j=0;j<3;j++)p[j]+=positions[3*i+j];
        i++;
      }while(i<count&&uv[i*2+1]===v);
      const sides=i-start;
      if(sides<3||sides>4)throw Error("Invalid groom sweep");
      for(let j=0;j<3;j++)p[j]=quantize(p[j]/sides);
      const radius=Math.hypot(...p.map((v,j)=>v-positions[3*start+j]));
      line.push([...p,radius]);
      if(v===1)break;
      if(i>=count)throw Error("Unfinished groom sweep");
    }while(true);
    if(line.length<3)throw Error("Incomplete groom");
    yield line;
  }
}

export function fibers(mesh,c){
  const low=[Infinity,Infinity,Infinity],high=low.map(x=>-x);
  mesh.positions.forEach((x,i)=>{
    const k=i%3;
    low[k]=min(x,low[k]); high[k]=max(x,high[k]);
  });
  const result=[];
  for(const line of centers(mesh)){
    // Child seeds are derived from root position, not array offsets. Thinning
    // the guide set for previews cannot reshuffle surviving clumps.
    const [x,y,z]=line[0];
    const rand=sequence(c.seed^Math.imul(round(x*1e6),7919)^Math.imul(round(y*1e6),104729)^round(z*1e6));
    const strength=c.fiberResponse;
    const original=1+Math.round(strength*(.8+rand()*2.3));
    const fit=c.follicleFit||0;
    const sample=sequence(c.seed^round(x*1e6)^Math.imul(round(z*1e6),49999)^round(y*1e6));
    const group=fit?follicle(line[0],sample):null;
    const n=fit&&sample()<fit?group.count+group.extra:original;
    const heading=sample()*tau,spacing=fit?.01/Math.sqrt(group.density):0;
    for(let child=0;child<n;child++){
      const wave=tau*rand(),angle=tau*rand(), spread=child?strength*(.00025+.0011*rand()):0;
      // Short fringe and temple fuzz should be finer than crown fibers.
      const legacyWidth=(.000033+.000028*rand())*mix(.55,1,smooth((line.length-8)/9));
      const width=fit?mix(legacyWidth,group.radius(),fit):legacyWidth;
      const frequency=4+rand()*5;
      // Seed a different follicle and bend field for each sibling. Work in
      // a tangent frame so roots spread across the scalp, not through it.
      const scatter=Math.max(c.strandSpread||0,fit);
      const azimuth=Math.atan2(x,z), ex=cos(azimuth),ez=-sin(azimuth);
      const volume=sequence(c.seed^round(x*1e6)^Math.imul(round(y*1e6),991)^Math.imul(child+1,7747)^round(z*1e6));
      // Each guide stands in for a patch, with clustered siblings.
      const second=fit&&child>=group.count;
      const distance=second?spacing*(.76+.56*sample()):0;
      const offset=mix((volume()-.5)*.00116,distance*cos(heading)+(sample()-.5)*.00042,fit);
      const rise=mix((volume()-.5)*.00063,distance*sin(heading)+(sample()-.5)*.00034,fit);
      const turn=(volume()-.5)*.007+distance*3.1*cos(heading), loosen=volume()**2.4, phase=tau*volume();
      const curl=(.00037+.00225*loosen)*min(1,line.length/14);
      const fraction=1-scatter*(.001+.32*volume()**7);
      const strand=line.map(([px,py,pz,r],i)=>{
        const t=i/(line.length-1), f=angle+.43*sin(frequency*t+wave);
        const d=spread*t*(1+.37*sin(t*6+angle));
        const pos=[px+d*sin(f),py+.27*d*cos(wave+t*5),pz+d*cos(f)];
        if(scatter){
          const j=i*fraction,k=Math.floor(j),next=line[min(k+1,line.length-1)];
          const root=sin(t*1.9),span=t*t*(3-2*t);
          const transverse=scatter*(offset+turn*span+curl*root*(sin(f*t*1.7+phase)+.36*cos(18*t+wave)));
          const lift=scatter*(rise+loosen*root*.0034+.49*curl*t*sin(12*t+angle));
          for(let axis=0;axis<3;axis++)pos[axis]+=mix(line[k][axis],next[axis],j-k)-line[i][axis];
          pos[0]+=transverse*ex;pos[1]+=lift;pos[2]+=transverse*ez;
        }
        const radius=mix(r,width*(1-.64*smooth((t-.61)/.39)),strength);
        return [...pos.map((v,j)=>min(high[j],max(low[j],quantize(v)))),quantize(max(.000012,radius))];
      });
      // Stage uses one extrapolated knot at each end. Preserve positive radii.
      const tip=strand.at(-1);
      tip[3]=max(tip[3],quantize(strand.at(-2)[3]*.55));
      result.push(strand);
    }
  }
  return result;
}

export function applyFibers(scene,c,world){
  const amount=c.fiberResponse;
  if(!amount)return;
  if(!Number.isFinite(amount)||amount<0||amount>1)throw Error("Invalid fiber response");
  // Moving temple locks and beards keep their existing mesh sample tracks.
  // Directional highlights are evaluated against the actual scene lights.
  for(const mat of scene.materials){
    const main=mat.id==="locks",fine=mat.id==="hairFine",dark=mat.id==="hairDark";
    if(!main&&!fine&&!dark&&!["tendril","tendrilLight","beard","silverBeard","brow","browFine"].includes(mat.id))continue;
    mat.roughness=mix(mat.roughness,main?.61:fine?.48:dark?.52:.57,amount);
    mat.anisotropy=mix(.7,main?.48:.77,amount);
    const separation=(c.lockVariation||0)*amount;
    if(separation&&(fine||dark||main)){
      mat.roughness=mix(mat.roughness,main?.72:fine?.34:.56,separation);
      mat.anisotropy=mix(mat.anisotropy,main?.27:.82,separation);
    }
    const gain=(main?.83:fine?1.03:dark?.91:.91)*(1+separation*(main?-.19:fine?.64+.46*(c.strandSpread||0):dark?-.32:0));
    mat.baseColor=mat.baseColor.map(x=>min(1,x*mix(1,gain,amount)));
    if(fine||dark){
      const proxy=scene.meshes.find(mesh=>mesh.id===mat.id);
      world.curves??={};
      world.curves[mat.id]=fibers(proxy,c);
    }
  }
  if(c.hairDynamics)world.groomDynamics={strength:c.hairDynamics,wind:c.hairWind,knot:c.groom==="knot"};
  for(const [field,target] of [["relief",.000023],["pigment",.26],["roughnessMap",.19]]){
    const spec=world[field].locks;
    const name=field==="relief"?"scale":"strength";
    spec[name]=mix(spec[name],target,amount);
    spec.tiles=[mix(spec.tiles?.[0]??1,2.6,amount),mix(spec.tiles?.[1]??1,.16,amount)];
  }
}
