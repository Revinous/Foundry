// Metres in world (x,depth = -z), half-open tiles. All decisions are local:
// raw recruits compete within one radius and shade within another. No winner
// depends on a chain of winners outside the halo or the tile visitation order.
const {sin,cos,min,max,hypot,floor,ceil}=Math;
const saturate=x=>max(0,min(1,x));
export function habitat(site,noise,x,d,water=0){
  const rise=site.elevation-water;
  const sunlight=saturate(.71+.32*sin(site.aspect+.74)*site.slope-.19*site.shelter);
  const inundation=saturate(.9-rise*2.4);
  const soilDepth=max(0,(site.substrate*.69+.24*noise(x/6,d/5))*(1-inundation));
  const moisture=saturate(.31+.49*(1-site.drainage)+.24*site.shelter-.24*sunlight+
    .29*noise(x/9,d/13)+.26/(1+rise*rise));
  return {sunlight,inundation,soilDepth,moisture};
}

export function cohorts({sample,noise,seed,treeLine=19,extent=194,tile,succession=1,treeDensity=1,maturity=.76,
  firShare=.39,clearingX=0,clearingDepth=0,clearingRadius=0},species,siteFields,stream){
  const area=tile??[-extent,10,extent,extent];
  if(!Array.isArray(area)||area.length!==4||!area.every(Number.isFinite)||
     area[0]>=area[2]||area[1]>=area[3]||area.some(n=>Math.abs(n)>1e6)||
     (area[2]-area[0]+22)*(area[3]-area[1]+22)>250000)throw Error("Invalid habitat tile");
  const [left,front,right,back]=area;
  const fields={},plants=[],rejections={},bins=new Map();
  const widest=max(...Object.values(species).map(s=>s.spacing)),shadow=4,halo=widest+shadow;
  const bucket=(a,b)=>a+":"+b;
  const inside=(x,d)=>x>=left&&x<right&&d>=front&&d<back&&(tile||Math.abs(x)<d*.82);
  const reject=k=>{rejections[k]=(rejections[k]??0)+1};
  const nearby=({x,d})=>{
    const a=floor(x/shadow),b=floor(d/shadow),rows=[];
    for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++)rows.push(...(bins.get(bucket(i,j))??[]));
    return rows;
  };
  const recruits=[];
  for(const [lo,hi,step] of [[-Infinity,37,1.24],[37,85,2.15],[85,Infinity,3.08]]){
    const end=ceil(min(back+halo,hi)/step);
    for(let j=floor(max(front-halo,lo)/step);j<end;j++){
      const width=tile?Infinity:(j+1)*step*.82+halo;
      for(let i=floor(max(left-halo,-width)/step);i<ceil(min(right+halo,width)/step);i++){
        const id="stand."+step+"."+i+"."+j,rand=stream(seed,id+".seed");
        const x=(i+rand())*step,d=(j+rand())*step;
        if(d<lo||d>=hi)continue;
        const local=inside(x,d);
        const site=siteFields(sample,noise,x,d);
        if(!site||site.elevation<=.18){if(local)reject("flood");continue;}
        const y=site.elevation,climate=habitat(site,noise,x,d);
        if(local)for(const [k,v] of Object.entries({...site,...climate})){
          const f=fields[k]??={min:v,max:v,bins:[0,0,0,0,0]};
          f.min=min(f.min,v);f.max=max(f.max,v);
          const t=k==="aspect"?v/(2*Math.PI)+.5:k==="slope"?v/2:k==="elevation"||k==="waterClearance"?v/treeLine:v;
          f.bins[min(4,floor(saturate(t)*5))]++;
        }
        if(y>=treeLine||site.slope>1.26||climate.inundation>.32){if(local)reject("exposed");continue;}
        const {soilDepth,moisture,sunlight}=climate;
        const cohort=noise(x/14,d/19),patch=noise(x/4,d/5);
        const resources=saturate(.46+.59*moisture+.45*soilDepth-.33*site.disturbance);
        const probability=treeDensity*resources*(.92+.38*cohort+.21*patch)*saturate((treeLine-y)*.4);
        if(rand()>=probability){if(local)reject("resource");continue;}
        const type=rand()<firShare+firShare*(1-firShare)*succession*(cohort+.76*moisture-.65*sunlight)?"fir":"spruce";
        const rule=species[type],growth=stream(seed,id+".age");
        const adult=growth()<maturity+maturity*(1-maturity)*succession*(.78*cohort-site.disturbance);
        const age=adult?.66+.34*growth():.14+.45*growth();
        const stress=saturate(.83*site.disturbance+.37*site.wind+.36*age-.5*resources);
        const snag=growth()<stress*stress*.16*succession;
        const spacing=rule.spacing*(.41+.59*age);
        const priority=stream(seed,id+".priority")()+.37*age;
        const p={id,x,y,d,type,adult,age,stress,snag,spacing,priority,local,resources,site};
        recruits.push(p);
        const cell=bucket(floor(x/shadow),floor(d/shadow));
        if(!bins.has(cell))bins.set(cell,[]);
        bins.get(cell).push(p);
      }
    }
  }
  for(const p of recruits)p.dead=nearby(p).some(q=>
    (q.priority>p.priority||q.priority===p.priority&&q.id<p.id)&&hypot(q.x-p.x,q.d-p.d)<(p.spacing+q.spacing)/2);
  for(const p of recruits){
    if(!p.local)continue;
    const {id,x,y,d,type,spacing,adult,age,stress,snag,site,resources}=p;
    if(p.dead){reject("competition");continue;}
    if(clearingRadius&&hypot(x-clearingX,d-clearingDepth)<=clearingRadius){reject("clearing");continue;}
    const shade=saturate(nearby(p).reduce((s,q)=>q===p||q.dead||q.snag||q.age<age?s:
      s+.65*q.age*max(0,1-hypot(q.x-x,q.d-d)/shadow),0));
    const form=stream(seed,id+".form"),rule=species[type];
    const h=age*(7+6.8*resources)*(.84+.33*form())*(1-.36*y/treeLine)*
      (1-.28*shade*(1-rule.shade))*(snag?.69:1);
    plants.push({id,x,y,d,type,spacing,adult,age,stress,snag,shade,h,variant:floor(form()*2),
      yaw:Math.PI*2*form(),girth:(.74+.45*form())*(1-.24*shade),exposure:(.26+.74*site.wind)*(1-.37*shade)});
  }
  return {plants,fields,rejections};
}

// Persistent crown skeleton in local height units. Child attachments use
// these same axes at all tessellation levels, including wind-broken leaders.
export function growthAxis(seed,type,variant,strength,stream){
  const rand=stream(seed,type+"."+variant+".leader");
  const prevailing=rand()*2*Math.PI;
  const loss=.04+.19*rand();
  const curve=(rand()-.5)*.21*strength;
  const core=t=>[curve*t*t+.011*t*sin(9*t+prevailing),t,.028*t*sin(4*t+prevailing)];
  function branch(t,a,rank){
    const r=stream(seed,type+"."+variant+".arm."+rank);
    const face=cos(a-prevailing);
    const breakage=r()<strength*loss*(1.33-.62*face)*(1-t);
    const radius=1+strength*(.26*face+.12*sin(11*t+2*a)-.4*breakage);
    const sag=strength*((r()-.64)*.34+.14*face*t);
    return {id:rank,parent:"leader",attach:t,origin:core(t),radius,sag,breakage};
  }
  return {core,branch};
}
