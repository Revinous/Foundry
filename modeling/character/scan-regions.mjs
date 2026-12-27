import {Vector3} from "three";
import {captureDigest} from "./scan.mjs";
import {refineRegion} from "./scan-refine.mjs";
import {sculptCapture} from "./scan-relief.mjs";
import {smooth} from "./surface.mjs";

// Registered positions in mm with unit normals. No search across subjects.
// Split the observations before fitting, sharing neither normals nor offsets.
function observationGrid(bytes,digest,source,radius){
  if(!(bytes instanceof Uint8Array)||bytes.length>32*1024**2||captureDigest(bytes)!==digest||
    !/^[a-f0-9]{64}$/.test(source))throw Error("Unbound surface reference");
  const data=JSON.parse(new TextDecoder().decode(bytes));
  if(data.version!==1||data.capture!==source||!Array.isArray(data.samples)||data.samples.length>300000)
    throw Error("Wrong registered capture");
  const cells=new Map(),seen=new Set(),grid=x=>Math.floor(x/radius);
  for(const s of data.samples){
    if(!Array.isArray(s)||s.length!==6||!s.every(Number.isFinite)||
      Math.abs(Math.hypot(...s.slice(3))-1)>.01)throw Error("Invalid measured surface");
    const id=s.slice(0,3).join(",");
    if(seen.has(id))continue;
    seen.add(id);
    const key=s.slice(0,3).map(grid).join(",");
    if(!cells.has(key))cells.set(key,[]);
    const cell=cells.get(key);
    if(cell.length>=4096)throw Error("Excessive sample density");
    cell.push({p:new Vector3(...s),n:new Vector3(...s.slice(3)).normalize(),hold:seen.size%4===0});
  }
  return (p,n,hold)=>{
    const a=grid(p.x),b=grid(p.y),c=grid(p.z);
    if(![a,b,c].every(Number.isSafeInteger))throw Error("Invalid spatial grid");
    let weight=0,offset=0;
    for(let x=a-1;x<=a+1;x++)for(let y=b-1;y<=b+1;y++)for(let z=c-1;z<=c+1;z++){
      const cell=cells.get(x+","+y+","+z);
      if(!cell)continue;
      for(const o of cell){
        if(o.hold!==hold)continue;
        const d=o.p.distanceToSquared(p)/(radius*radius),cos=n.dot(o.n);
        // Reject the other side of a fold, even when nearer in space.
        if(d>=1||cos<.72)continue;
        const w=(1-d)**3*cos**4;
        offset+=w*(o.p.dot(o.n)-p.dot(o.n))/cos;
        weight+=w;
      }
    }
    return weight>1e-5?offset/weight:undefined;
  };
}

export function registrationZone(z){
  if(!z||![z.center,z.radii].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||
    !z.radii.every(v=>v>0))throw Error("Invalid registration region");
  const [x,y,h]=z.center,[a,b,c]=z.radii;
  return (i,j,k)=>smooth((1-Math.hypot((i-x)/a,(j-y)/b,(k-h)/c))/.25);
}

export function reconstructRegions(head,capture,registration,{radiusMm,limitMm,minSupport,passes=1}={}){
  const {bytes,digest,regions}=registration;
  if(!Array.isArray(regions)||!regions.length||regions.length>16||![1,2].includes(passes)||
     !(Number.isFinite(radiusMm)&&radiusMm>0&&radiusMm<=5&&Number.isFinite(limitMm)&&limitMm>0&&limitMm<=1.5&&
       Number.isFinite(minSupport)&&minSupport>0&&minSupport<=1))throw Error("Invalid reconstruction policy");
  const zones=regions.map(registrationZone);
  const sample=observationGrid(bytes,digest,capture,radiusMm);
  let mesh=head;
  for(let pass=0;pass<passes;pass++)mesh=refineRegion(mesh,(x,y,z)=>zones.some(f=>f(x,y,z)>0));
  const sites=new Map(),all=[],ordered=[];
  for(let i=0;i<mesh.positions.length;i+=3){
    const p=new Vector3().fromArray(mesh.positions,i).multiplyScalar(1000);
    const key=p.toArray().join(",");
    if(!sites.has(key))sites.set(key,{p,n:new Vector3(),i});
    const site=sites.get(key);
    site.n.add(new Vector3().fromArray(mesh.normals,i));
    ordered.push(site);
  }
  // Bound each shared displacement by the narrowest incident triangle.
  // This keeps tight folds local instead of shrinking both whole regions.
  const u=new Vector3(),v=new Vector3();
  for(let i=0;i<mesh.indices.length;i+=3){
    const a=ordered[mesh.indices[i]],b=ordered[mesh.indices[i+1]],c=ordered[mesh.indices[i+2]];
    const longest=Math.max(a.p.distanceTo(b.p),a.p.distanceTo(c.p),b.p.distanceTo(c.p));
    const altitude=u.subVectors(b.p,a.p).cross(v.subVectors(c.p,a.p)).length()/longest;
    for(const s of [a,b,c])s.limit=Math.min(s.limit??limitMm,.28*altitude);
  }
  const metrics=zones.map(()=>({sites:0,fitted:0,checked:0,before:0,after:0}));
  for(const site of sites.values()){
    const {p,n}=site;
    const weights=zones.map(f=>f(p.x,p.y,p.z));
    const w=Math.max(...weights);
    if(!w)continue;
    const k=weights.indexOf(w),m=metrics[k];
    if(weights.filter(Boolean).length>1)throw Error("Overlapping registration");
    m.sites++;
    n.normalize();
    const value=sample(p,n,false);
    if(value===undefined)continue;
    m.fitted++;
    site.shift=w*Math.max(-site.limit,Math.min(site.limit,value));
    const check=sample(p,n,true);
    if(check!==undefined)all.push({site,m,check});
  }
  const next=sculptCapture(mesh,(x,y,z)=>sites.get([x,y,z].join(","))?.shift??0,
    {refine:false,guardSlivers:true});
  for(const {site:{i,p,n},m,check} of all){
    const actual=new Vector3().fromArray(next.positions,i).multiplyScalar(1000).sub(p).dot(n);
    m.checked++;
    m.before+=Math.abs(check);
    m.after+=Math.abs(check-actual);
  }
  const evidence=metrics.map(({sites,fitted,checked,before,after})=>({
    sites,fitted,checked,beforeMm:checked?before/checked:null,afterMm:checked?after/checked:null
  }));
  // All individual regions must improve on separate samples. Preserve the
  // input on a tie, a regression, missing observations or an unsafe fold.
  const accepted=evidence.every(m=>m.checked>0&&m.checked>=minSupport*m.sites&&m.afterMm+1e-9<m.beforeMm);
  return {head:accepted?next:head,report:{capture,digest,accepted,evidence}};
}
