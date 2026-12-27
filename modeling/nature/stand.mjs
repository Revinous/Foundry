import {conifer} from "./conifer.mjs";
import {cohorts,growthAxis} from "./habitat.mjs";
import {gust,normals} from "./motion.mjs";

const {sin,cos,abs,min,max,hypot,floor,PI}=Math;
const tau=2*PI, clamp=x=>max(0,min(1,x));
const metric=x=>Math.round(x*1e6)/1e6;

// Identity is a world cell and a stream, never a position in a list.
export function stream(seed,id){
  let s=seed|0;
  for(const c of id)s=Math.imul(s^c.charCodeAt(0),16777619);
  return ()=>{
    s=s+0x6D2B79F5|0;
    let n=Math.imul(s^s>>>15,1|s);
    n^=n+Math.imul(n^n>>>7,61|n);
    return ((n^n>>>14)>>>0)/4294967296;
  };
}

export function siteFields(sample,noise,x,d){
  const y=sample(x,d);
  if(!Number.isFinite(y))return null;
  const offset=(a,b)=>{
    const z=sample(x+a,d+b);
    return Number.isFinite(z)?z-y:0;
  };
  const a=offset(.5,0),b=offset(-.5,0),c=offset(0,.5),e=offset(0,-.5);
  const slope=hypot(a-b,c-e),aspect=Math.atan2(c-e,a-b);
  const drainage=clamp(.42+.47*slope-.42*(a+b+c+e));
  const shelter=clamp(.55+.35*(a-b)+.26*noise(x/12,d/13));
  const substrate=clamp(.81-.46*slope+.23*noise(x/5,d/6));
  const disturbance=clamp(.27+.43*noise(x/13,d/21)+.27*noise(x/3,d/6));
  const fertility=clamp(substrate*(.92+.16*shelter-.51*disturbance)+.09*(1-drainage));
  return {elevation:y,waterClearance:y,slope,aspect,drainage,shelter,substrate,disturbance,
    fertility,wind:1-shelter};
}

export const species={
  fir:{width:.218,drop:.16,spacing:2.35,shade:.6,green:[.054,.104,.033]},
  spruce:{width:.173,drop:.37,spacing:1.95,shade:.39,green:[.025,.064,.037]},
};

export function planStand(options){
  const {seed,sample,noise,treeLine=19,treeDensity=1,maturity=.76,firShare=.39,
    clearingX=0,clearingDepth=0,clearingRadius=0,extent=194}=options;
  if(options.succession||options.tile)return cohorts(options,species,siteFields,stream);
  const plants=[],bins=new Map(),rejections={},fields={};
  const reject=k=>{rejections[k]=(rejections[k]??0)+1;};
  const bin=x=>floor(x/4), key=(i,j)=>i+"."+j;
  function* neighbours(x,d){
    for(let i=bin(x)-1;i<=bin(x)+1;i++)for(let j=bin(d)-1;j<=bin(d)+1;j++)
      yield* bins.get(key(i,j))??[];
  }
  // Fixed near-to-far priority. Extending the back boundary preserves
  // every earlier decision. A clearing removes stems after competition,
  // so it never grows a new tree over the edge on the next evaluation.
  for(const [lo,hi,step] of [[10,37,1.24],[37,85,2.15],[85,200,3.08]]){
    for(let j=0;lo+j*step<min(hi,extent);j++){
      const width=Math.ceil((lo+j*step)*.82/step);
      for(let i=-width;i<=width;i++){
        const id="stand."+lo+"."+i+"."+j,rand=stream(seed,id);
        const x=(i+.94*rand())*step,d=lo+(j+.94*rand())*step;
        if(d>=min(hi,extent))continue;
        const site=siteFields(sample,noise,x,d);
        if(!site||site.elevation<(d<40?.39:.22)){reject("flood");continue;}
        for(const [name,v] of Object.entries(site)){
          const f=fields[name]??={min:v,max:v,bins:[0,0,0,0,0]};
          f.min=min(f.min,v);f.max=max(f.max,v);
          const t=name==="aspect"?v/tau+.5:name==="slope"?v/2:
            name==="elevation"||name==="waterClearance"?v/treeLine:v;
          f.bins[min(4,floor(clamp(t)*5))]++;
        }
        const y=site.elevation;
        if(y>=treeLine||site.slope>1.25){reject("exposed");continue;}
        const shade=clamp([...neighbours(x,d)].reduce((a,p)=>a+max(0,1-hypot(p.x-x,p.d-d)/3.45)*.65,0));
        const type=rand()<clamp(firShare+firShare*(1-firShare)*(shade-.23))?"fir":"spruce";
        const rule=species[type];
        const patch=.87+.39*noise(x/10,d/19)+.21*noise(x/5,d/4);
        const odds=patch*(.55+.75*site.fertility)*clamp((treeLine-y)*.31)*(1-shade*(1-rule.shade));
        if(rand()>=treeDensity*odds){reject("resource");continue;}
        const adult=rand()<maturity,age=adult?.71+.29*rand():.18+.41*rand();
        const spacing=rule.spacing*(.39+.61*age);
        if([...neighbours(x,d)].some(p=>hypot(p.x-x,p.d-d)<.5*(spacing+p.spacing))){
          reject("competition");continue;
        }
        const h=age*min(.51*d,8.7+6.3*site.fertility)*(1-.39*y/treeLine)*(.87+.29*rand());
        const p={id,x,y,d,h,type,spacing,adult,shade,yaw:tau*rand(),variant:floor(rand()*2),
          girth:.82+.39*rand(),exposure:.26+.74*site.wind};
        const k=key(bin(x),bin(d));
        if(!bins.has(k))bins.set(k,[]);
        bins.get(k).push(p);
        if(clearingRadius&&hypot(x-clearingX,d-clearingDepth)<=clearingRadius){reject("clearing");continue;}
        plants.push(p);
      }
    }
  }
  return {plants,fields,rejections};
}

// A shared asymmetric specimen in unit-height coordinates. Root, leader,
// limb and spray paths use the same knots for both lower and higher detail.
export function specimen(type,variant,level,seed,needles="spray",canopy=0,succession=0,snag=false,branchDetail=0){
  const rule=species[type],id=type+"."+variant+"."+level;
  const random=stream(seed,id);
  const mesh=zone=>({id:id+"."+zone,positions:[],uv:[],indices:[]});
  const bole=mesh("wood"),leaves=mesh("spray"),tips=mesh("light");
  const near=level==="near",far=level==="far";
  const wood=far?leaves:bole,light=far?leaves:tips;
  const fine=near&&needles==="fine";
  const middle=!near&&!far;
  const architecture=stream(seed,id+".architecture");
  const twig=stream(seed,id+".twig");
  // A folded, narrow shoot with alternating tapered pinnae. Their axes
  // follow the drooping lateral instead of filling the space to the leader.
  // Use an independent stream so the option preserves every primary arm.
  function pinnate(g,p,q,a,span){
    spray(g,p,q,a,span*(.048+.097*canopy),span*(.022+.038*canopy));
    const count=6+floor(twig()*5);
    for(let k=0;k<count;k++){
      const t=.06+.89*(k+twig()*.76)/count;
      const root=p.map((v,i)=>v+(q[i]-v)*t);
      root[1]-=.022*span*(1-abs(2*t-1));
      const angle=a+(k%2?1:-1)*(.48+.93*twig());
      const reach=(.29+.37*twig())*(1-.54*t)*span;
      const dip=reach*(.24-.96*twig());
      const mid=radial(root,angle,.38*reach,dip*.4-.075*reach);
      const half=reach*(.074+.079*twig()+canopy*.067);
      const end=radial(root,angle,reach,dip);
      const blade=twig()<.18?leaves:g;
      const start=point(blade,root,.5,0),tip=point(blade,end,.5,1);
      const left=point(blade,radial(mid,angle+PI/2,half,.17*half),0,.37);
      const right=point(blade,radial(mid,angle-PI/2,half,-.38*half),1,.37);
      blade.indices.push(start,left,right,left,tip,right);
    }
  }
  const point=(batch,p,u,v)=>{
    batch.positions.push(...p.map(metric));batch.uv.push(metric(u),metric(v));
    return batch.positions.length/3-1;
  };
  const radial=([x,y,z],a,r,dy)=>[x+r*cos(a),y+dy,z+r*sin(a)];
  const lean=(random()-.5)*.077,phase=tau*random();
  const bias=(architecture()-.48)*canopy;
  const growth=succession?growthAxis(seed,type,variant,succession,stream):null;
  const core=growth?.core??(t=>[lean*t+.007*t*sin(7*t+phase)+bias*.055*t*t,t,.013*sin(4*t)*t+bias*.032*t]);
  if(branchDetail&&!far){
    conifer({stream,seed,id,type,variant,level,strength:branchDetail,wood,leaves,light,point,
      rule,snag,canopy,core,growth,phase});
    return [bole,leaves,tips].filter(m=>m.indices.length).map(m=>({...m,normals:normals(m).map(metric)}));
  }
  const rings=near?12:far?3:6;
  let previous;
  for(const t of near?[-.08,0,.04,.14,.33,.51,.71,.9,1]:[-.08,.15,.74,1]){
    const row=[];
    for(let k=0;k<rings;k++){
      const r=(.001+.014*(1-t)+.009*Math.exp(-abs(t)*28))*(1+.17*cos(k*3+phase));
      row.push(point(wood,radial(core(t),tau*k/rings,r,0),min(k,rings-k)/rings,t*4));
    }
    if(previous)for(let k=0;k<rings;k++){
      const j=(k+1)%rings;
      wood.indices.push(previous[k],row[k],previous[j],previous[j],row[k],row[j]);
    }
    previous=row;
  }
  // Folded tapering sprays have an actual keel, shaded undersides and
  // individually drooping tips. No camera-facing sheets.
  function spray(batch,p,q,a,w,fall){
    const b=p.map((v,i)=>.49*v+.51*q[i]);
    b[1]-=fall;
    const base=point(batch,p,.5,0),end=point(batch,q,.5,1);
    const left=point(batch,radial(b,a+PI/2,w,-w*.33),0,.5);
    const right=point(batch,radial(b,a-PI/2,w,-w*.51),1,.5);
    // Keep the full footprint at middle distance. Two faces share a
    // diagonal, saving the ridge tessellation for close specimens.
    if(far||(middle&&canopy))batch.indices.push(base,left,end,base,end,right);
    else{
      const ridge=point(batch,b,.5,.5);
      batch.indices.push(base,left,ridge,left,end,ridge,ridge,end,right,base,ridge,right);
    }
  }
  if(near)for(let j=0;j<9;j++){
    const a=2.4*j;
    spray(wood,core(.071),radial(core(0),a,.058+random()*.04,-.034),a,.015,.019);
  }
  // Distant individual twigs occupy less than a pixel in travel views.
  // Retain the folded leader and combine each pair of side fans.
  const clustered=far&&branchDetail>0;
  const tiers=near?24:far?(clustered?8:10):16,first=.088+.116*random();
  for(let i=0;i<tiers;i++){
    const t=first+(.993-first)*(i+random()*.44)/tiers;
    const arms=near?8:far?5:6;
    for(let k=0;k<arms;k++){
      const a=i*2.4+(k+.41*random())*tau/arms;
      const shape=1+canopy*(.083+.121*sin(2*a+phase+3*t)+.103*sin(t*17+phase))+
        bias*(t-.44)*.45;
      const branch=growth?.branch(t,a,i+"."+k);
      const length=(branch?.radius??1)*rule.width*(1.02-t)**.68*(.69+.54*random())*(1+.18*sin(a+phase))*shape;
      const bend=(random()-.5)*.34;
      const arm=f=>radial(core(t),a+bend*f,length*f,
        length*f*(.14*f-.07+.21*t-rule.drop*(1-t)+(branch?.sag??0))+.018*f*t);
      if(!far)spray(wood,core(t),arm(.91),a,.001+length*(fine?.013:.029),length*.016);
      if(snag||branch?.breakage)continue;
      if(t<.29&&random()<.22)continue;
      const live=!fine||twig()>(.086+.095*(1-t))*(1-.67*canopy);
      if(live){
        const half=length*(fine?.031+.031*canopy:far?(clustered?.75+.15*canopy:.55+.111*canopy):.24+.059*canopy);
        if(succession&&!fine&&!far){
          // A cluster of forked lobes replaces the smooth kite along each primary arm.
          for(let l=0;l<3;l++){
            const u=l*.27,angle=a+(l-1)*.26;
            spray(leaves,arm(u),arm(.54+.23*l),angle,half*(.76-.14*l)*(.81+twig()*.34),.027*length);
          }
        }else spray(leaves,core(t),arm(1),a,half,.024*length);
      }
      const fans=near?16:far?(clustered?1:2):6;
      for(let j=0;j<fans;j++){
        const f=.04+.88*(j+random()*.74)/fans;
        const bearing=a+((clustered?i+k:j)%2?1:-1)*(.64+random()*.71)+bend*f;
        const span=length*(.51-.26*f)*(.71+.64*random())*(clustered?1.19:1);
        const p=arm(f),q=radial(p,bearing,span,span*(.27*t-rule.drop-.4*random()));
        const g=random()<.22+.38*t?light:leaves;
        if(fine){if(live)pinnate(g,p,q,bearing,span);}
        else if(succession&&middle){
          const elbow=p.map((v,i)=>v+.62*(q[i]-v));
          const off=bearing+(j%2?1:-1)*(.62+.72*twig());
          spray(g,p,q,bearing,span*(.3+.11*twig()),span*.082);
          spray(g,elbow,radial(elbow,off,.65*span,span*(twig()-.65)*.47),off,span*.22,span*.09);
        }else spray(g,p,q,bearing,span*(near?.24:.41+canopy*.087),span*.082);
        if(near)for(let k=0;k<3;k++){
          const u=.24+k*.23,b=bearing+(k%2?1:-1)*(.47+random()*.65);
          const start=p.map((v,i)=>v+(q[i]-v)*u);
          const end=radial(start,b,span*.46,-span*random()*.48);
          if(!fine)spray(g,start,end,b,span*.09,.021*span);
        }
      }
    }
  }
  return [bole,leaves,tips].filter(m=>m.indices.length).map(m=>({...m,normals:normals(m).map(metric)}));
}

export function plantStand(scene,options){
  const {seed,wind,succession=0,branchDetail=0}=options;
  const {plants,fields,rejections}=options.population??planStand(options),library=new Map(),counts={};
  const mats=new Map();
  for(const p of plants){
    const {x,y,d,h,id,type,girth,yaw}=p;
    const level=d<35?"near":d<84?"middle":"far";
    // Extra small templates are cheap beyond the bank. Placement identity,
    // age, yaw, species, height and competition are independent of form.
    const variant=p.snag?9:(options.canopy||succession)&&level!=="near"?floor(stream(seed,id+".form")()*7):p.variant;
    const key=type+"."+variant+"."+level;
    if(!library.has(key)){
      const meshes=specimen(type,variant,level,seed,options.needles,options.canopy,succession,p.snag,branchDetail);
      scene.meshes.push(...meshes);library.set(key,meshes);
    }
    const layer=(p.adult?"canopy":"sapling")+"."+type+"."+level;
    counts[layer]=(counts[layer]??0)+1;
    for(const m of library.get(key)){
      const zone=m.id.split(".").at(-1),fine=options.needles==="fine"&&level==="near";
      const suffix=fine?(zone==="light"?"flush":"needles"):zone;
      const materialId=zone==="wood"||p.snag?"bark":type+"."+suffix;
      if(!mats.has(materialId)){
        const baseColor=zone==="wood"||p.snag?[.119,.064,.033]:
          fine?(type==="fir"?[.057,.095,.049]:[.046,.081,.066]).map((c,i)=>c*(zone==="light"?[1.41,1.39,1.14][i]:1)):
          species[type].green.map((c,i)=>c*(zone==="light"?[1.94,1.61,1.04][i]:1));
        if(branchDetail&&materialId==="bark"){
          for(let i=0;i<3;i++)baseColor[i]+=branchDetail*([.075,.057,.043][i]-baseColor[i]);
        }
        mats.set(materialId,{id:materialId,baseColor,roughness:.83,metallic:0});
      }
      const rotation=angle=>[sin(angle)*sin(yaw/2),cos(angle)*sin(yaw/2),-sin(angle)*cos(yaw/2),cos(angle)*cos(yaw/2)];
      const nodeId=id+"."+zone;
      scene.nodes.push({id:nodeId,meshId:m.id,materialId,parentId:null,
        transform:{translation:[x,y,-d],rotation:rotation(0),scale:[h*girth,h,h*girth],pivot:[0,0,0]}});
      if(level==="near"&&wind){
        const lag=succession||branchDetail?1:zone==="wood"?1:zone==="spray"?1.05:1.12;
        scene.clips[0].tracks.push({nodeId,channel:"rotation",interpolation:"linear",
          keys:Array.from({length:9},(_,i)=>({timeMs:i*250,
            value:rotation(.018*wind*p.exposure*gust(x,d,2*(i/8)**lag))}))});
      }
    }
  }
  scene.materials.push(...mats.values());
  return {counts,fields,rejections,trees:plants.length,prototypes:library.size};
}
