import {createHash} from "node:crypto";
import {areasSafe,withNormals} from "./dense-fit.mjs";

// These edge-loop seeds belong only to the registered level-one quad cage.
// Reject a reindexed or differently subdivided head before touching vertices.
const topology="a9e740db71e4c6147cd8ecaa1a5ba17086b411934b257e50c5a9de1191e0d29d";
const length=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const stats=a=>({samples:a.length,minMm:Math.min(...a),maxMm:Math.max(...a),
  rmsMm:Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length)});

function cage(master){
  const face=master.scene.meshes[0], p=face.positions, f=face.indices;
  if(master.recipe.levels!==1||master.scene.units!=="m"||face.id!=="face"||
    p.length!==17837*3||!p.every(Number.isFinite)||master.scene.clips.length||
    createHash("sha256").update(JSON.stringify(f)).digest("hex")!==topology)
    throw Error("Unsupported contact topology");
  const points=Array.from({length:p.length/3},(_,i)=>p.slice(i*3,i*3+3).map(x=>1000*x));
  const adj=points.map(()=>new Set());
  // Recombine each consecutive triangle pair and discard the diagonal.
  for(let k=0;k<f.length;k+=6){
    const quad=[f[k],f[k+1],f[k+2],f[k+5]];
    quad.forEach((a,j)=>{
      const b=quad[(j+1)%4];
      adj[a].add(b);adj[b].add(a);
    });
  }
  function loop(a,b,n){
    const ids=[a];
    while(b!==ids[0]&&ids.length<=n){
      ids.push(b);
      const next=[...adj[b]].filter(k=>k!==a&&![...adj[k]].some(q=>q!==b&&adj[a].has(q)));
      if(next.length!==1)throw Error("Ambiguous contact loop");
      [a,b]=[b,next[0]];
    }
    if(ids.length!==n)throw Error("Incomplete contact loop");
    return ids.map(i=>points[i]);
  }
  const radius=245*master.recipe.eyeSpacing;
  const eyes=[[10967,5299,"leftGlobe"],[15399,7515,"rightGlobe"]].map(([a,b,key])=>{
    const center=master.landmarks[key].map(x=>x*1000);
    const ring=loop(a,b,56);
    if(!ring.every(q=>Math.abs(length(q,center)-radius)<radius*.35))throw Error("Invalid globe registration");
    return {center,ring,radius};
  });
  const lips=loop(553,9794,76);
  return {face,points,eyes,lips,adj};
}

// Sample opposing inner lip surfaces at common x and z. Use the loop
// to locate the mouth, then intersect triangles rather than compare pixels.
function sections({points,face,lips},count=40){
  const left=lips[54][0],right=lips[26][0];
  const strip=[];
  for(let k=0;k<face.indices.length;k+=3){
    const tri=face.indices.slice(k,k+3).map(i=>points[i]);
    if(tri.some(p=>Math.abs(p[1]-lips[0][1])<12&&p[2]>lips[0][2]-25))strip.push(tri);
  }
  return Array.from({length:count-1},(_,i)=>{
    const x=left+(right-left)*(i+1)/count;
    const cut=(a,b)=>mix(a,b,(x-a[0])/(b[0]-a[0]));
    const edges=ring=>ring.flatMap((p,j)=>{
      const q=ring[(j+1)%ring.length];
      return (p[0]<=x)!==(q[0]<=x)?[cut(p,q)]:[];
    });
    const pair=edges(lips);
    if(pair.length!==2)throw Error("Ambiguous lip section");
    const [,cy,cz]=mix(...pair,.5);
    const lines=strip.map(tri=>{
      const line=edges(tri),[a,b,c]=tri;
      if(line.length)line[0].push(Math.sign((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])));
      return line;
    }).filter(e=>e.length===2);
    let best;
    for(let s=-12;s<=12;s+=40/count){
      const z=cz+s*.125;
      const hits=lines.flatMap(([a,b])=>(a[2]<=z)!==(b[2]<=z)?[{y:mix(a,b,(z-a[2])/(b[2]-a[2]))[1],side:a[3]}]:[])
        .filter(hit=>Math.abs(hit.y-cy)<3).sort((a,b)=>a.y-b.y);
      const heights=hits.map(h=>h.y);
      if(heights.length!==2)continue;
      const [low,high]=heights;
      if(hits[0].side===hits[1].side)continue;
      const gap=(high-low)*hits[0].side;
      if(!best||gap<best.gap)best={x,y:(low+high)/2,z,gap};
    }
    if(!best)throw Error("Unmeasured lip section "+i);
    return best;
  });
}

export function inspectContact(master){
  const c=cage(master);
  const lids=c.eyes.map(({ring,center,radius})=>stats(ring.flatMap((p,i)=>
    [0,.25,.5,.75].map(t=>length(mix(p,ring[(i+1)%ring.length],t),center)-radius))));
  return {lids,lips:stats(sections(c,120).map(s=>s.gap))};
}

// Spread each correction into the adjacent tissue. Preserve the outer
// silhouette and leave the globe and the original fitted mesh untouched.
export function closeContact(master){
  if(master.contact)throw Error("Contact already applied");
  const c=cage(master), samples=sections(c);
  const before=inspectContact(master);
  // Assign tissue by distance along the mesh, even when a lip has crossed its partner.
  const sides=new Map(), queue=[];
  c.lips.forEach((p,i)=>{
    const id=c.points.indexOf(p);
    sides.set(id,i===26||i===54?0:i>26&&i<54?-1:1);
    queue.push(id);
  });
  for(const id of queue)for(const next of c.adj[id])if(!sides.has(next)){
    sides.set(next,sides.get(id));
    queue.push(next);
  }
  for(let step=0;step<5;step++){
    const prev=new Map(sides);
    for(const id of queue){
      const ring=c.adj[id];
      const avg=[...ring].reduce((s,i)=>s+prev.get(i),0)/ring.size;
      sides.set(id,(avg+prev.get(id))/2);
    }
  }
  const out=c.points.map((p,id)=>{
    for(const {center,ring,radius} of c.eyes){
      if(length(p,center)>radius+10)continue;
      let sum=0,w=0;
      for(const q of ring){
        const d=length(p,q);
        if(d>=9)continue;
        const weight=(1-d/9)**2/Math.max(.000001,d*d);
        const depth2=radius**2-(q[0]-center[0])**2-(q[1]-center[1])**2;
        if(depth2<=0)throw Error("Lid outside globe projection");
        sum+=(center[2]+Math.sqrt(depth2)-q[2])*weight;
        w+=weight;
      }
      if(w){
        const dz=sum/(w+.32);
        return [p[0],p[1],p[2]+dz];
      }
    }
    const [x,y,z]=p;
    if(x<samples[0].x-4||x>samples.at(-1).x+4||Math.abs(y-c.lips[0][1])>12)return p;
    let sum=0,mid=0,depth=0,gap=0;
    for(const q of samples){
      const weight=Math.exp(-((q.x-x)**2)/4);
      sum+=weight;mid+=weight*q.y;depth+=weight*q.z;gap+=weight*q.gap;
    }
    const dy=y-mid/sum,dz=z-depth/sum;
    const half=(gap/sum-.10)/2;
    const inner=Math.min(1,Math.max(0,Math.min(x-samples[0].x,samples.at(-1).x-x)/5));
    const falloff=Math.min(1,sum)*Math.exp(-(dy*dy/28+dz*dz/22));
    const corner=.85*Math.max(-Math.abs(half),Math.min(Math.abs(half),dy));
    return [x,y-falloff*(inner*half*sides.get(id)+(1-inner)*corner),z];
  });
  // A corner can be too tightly folded to take the entire change.
  // Keep the eye solve independent while backing off the lip motion.
  for(const gain of [1,.95,.9,.85,.8,.75,.5]){
    const positions=out.flatMap((p,i)=>p.map((v,k)=>{
      const prior=c.face.positions[3*i+k];
      if(v===c.points[i][k])return prior;
      return k===1?prior+gain*(v/1000-prior):v/1000;
    }));
    if(!positions.every(Number.isFinite)||!areasSafe(c.face.positions,positions,c.face.indices))continue;
    const candidate=structuredClone(master);
    candidate.scene.meshes[0]=withNormals(candidate.scene.meshes[0],positions);
    const after=inspectContact(candidate);
    if(after.lips.minMm<0||after.lips.rmsMm>=before.lips.rmsMm||
       after.lids.some((lid,i)=>lid.rmsMm>before.lids[i].rmsMm))continue;
    candidate.contact={before,after,gain,verification:"geometry only"};
    return candidate;
  }
  throw Error("No safe contact correction");
}

// Plain metre coordinates for real-time rim attachments. Keep cage and
// topology checks here so renderers never infer a lid from screen pixels.
export function lidAttachments(master){
  return cage(master).eyes.map(({ring,center,radius})=>({
    center:center.map(v=>v/1000),radius:radius/1000,ring:ring.map(p=>p.map(v=>v/1000))
  }));
}
// A narrow unlit backing for the residual slit of a resting mouth.
// Every column sits behind both lip margins at its own measured depth.
// This is a portrait insert, unsuitable for open mouths or articulation.
export function oralLining(master,{recessMm=2.2}={}){
  if(!Number.isFinite(recessMm)||recessMm<1||recessMm>4)throw Error("Invalid lining depth");
  const samples=sections(cage(master),120),positions=[],indices=[];
  for(const [i,{x,y,z,gap}] of samples.entries()){
    if(!(gap>=0&&gap<1))throw Error("Expected resting lips");
    const span=1.15+gap/2;
    for(const height of [-span,span])positions.push(x*.001,(y+height)*.001,(z-recessMm)*.001);
    if(i)indices.push(i*2-2,i*2,i*2-1,i*2-1,i*2,i*2+1);
  }
  return {positions,indices,recessMm};
}
// Distances from measured contact give a soft shadow on the recessed
// mucosa. Keep the outer vermilion free to take direct light.
export function lipShelter(face,lining){
  const {recessMm}=lining;
  const p=face.positions,q=lining.positions;
  if(q.length!==119*6||!q.every(Number.isFinite)||!Number.isFinite(recessMm)||recessMm<1||recessMm>4)
    throw Error("Invalid oral strip");
  const result=[];
  for(let i=0;i<p.length;i+=3){
    let d2=.008**2;
    if(p[i]>=q[0]-.008&&p[i]<=q.at(-3)+.008&&Math.abs(p[i+1]-q[1])<.018){
      for(let j=0;j<q.length;j+=6){
        const dx=p[i]-q[j],dy=p[i+1]-(q[j+1]+q[j+4])/2,dz=p[i+2]-q[j+2]-recessMm*.001;
        d2=Math.min(d2,dx*dx+dy*dy+Math.max(0,dz)**2*.36+Math.min(0,dz)**2*.09);
      }
    }
    result.push(Math.exp(-d2/.000002));
  }
  return result;
}

// Cage-relative mandibular influence. Propagate through the surface, never
// through Euclidean proximity between opposing lip margins.
export function jawAttachments(master){
  const c=cage(master),lower=new Float64Array(c.points.length),fixed=new Set();
  const middle=c.lips[0][1],anterior=c.lips[0][2];
  const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
  const mask=c.points.map(([x,y,z],i)=>{
    const w=ease((z-anterior+85)/53)*ease((middle+17-y)/15)*ease((y-middle+74)/35)*ease((74-Math.abs(x))/30);
    lower[i]=ease((middle+2-y)/6);
    return w;
  });
  c.lips.forEach((p,i)=>{
    const k=c.points.indexOf(p);
    lower[k]=i===26||i===54?.5:i>26&&i<54?1:0;
    fixed.add(k);
  });
  const queue=[...fixed],distance=new Int16Array(c.points.length).fill(1000);
  for(const i of queue)distance[i]=0;
  for(const i of queue)for(const n of c.adj[i]){
    if(distance[n]<=distance[i]+1)continue;
    distance[n]=distance[i]+1;
    lower[n]=lower[i];queue.push(n);
  }
  for(let j=0;j<18;j++){
    const last=lower.slice();
    for(const i of queue){
      const adj=c.adj[i];
      if(!adj.size||distance[i]>22)continue;
      let sum=0;for(const n of adj)sum+=last[n];
      lower[i]=.35*last[i]+.65*sum/adj.size;
    }
  }
  const w=mask.map((m,i)=>{
    const [x,y]=c.points[i];
    const t=ease((distance[i]-7)/13);
    // The modiolus couples both lips near the corners on an open jaw.
    const lateral=ease((Math.abs(x)-.48*Math.abs(c.lips[26][0]))/(.56*Math.abs(c.lips[26][0])));
    return m*((1-t)*(.5+(lower[i]-.5)*(1-.64*lateral))+t*ease((middle+10-y)/21));
  });
  return {weights:w,pivot:[0,(middle+42)*.001,(anterior-88)*.001]};
}
