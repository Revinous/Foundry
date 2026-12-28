// Offline study only. External MakeHuman data, pinned to the matching topology.
import { applyClayDirection, resolveClayDirection } from "./clay-direction.mjs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { BufferGeometry, Float32BufferAttribute } from "three";

export const revision = "30c159e4632ce72a6c0c6ec9650987cf432608cc";
export const assets = Object.freeze({
  "african-female-old.target.gz": "a097b300928d3be97f30b6182cb252c2de09433cb3a571de890952a1d25d3f18",
  "african-female-young.target.gz": "1147ae55ecb0f66bade3f45176b3af187e265878322db172ad1090e9f3108e84",
  "asian-female-old.target.gz": "b32b6d492ebf48cb26e11bf73bf979ba946316bf9e9f2ba291e0267a2846e3cf",
  "asian-female-young.target.gz": "ee17da733288434e5b6fa120497f1fa6e72bf7faad5d694b0431d7275139170d",
  "base.obj": "8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c",
  "caucasian-female-old.target.gz": "2f2e27968953da08ab3bb048ce178e2936e32856f65f397968499567d3afd08f",
  "caucasian-female-young.target.gz": "e9d6212373ac5f1e2c596fa145e363385f4d169c3c6c88ede3bab93b681af041"
});

const mean = points => [0,1,2].map(k=>points.reduce((s,p)=>s+p[k],0)/points.length);

// Preserve the original quad loops around the mouth, ears and orbits.
function subdivide(points, faces) {
  const centers = faces.map(f=>mean(f.map(i=>points[i])));
  const edges = new Map();
  const adjacent = points.map(()=>[]);
  const edgeKey = (a,b)=>Math.min(a,b)*points.length+Math.max(a,b);
  faces.forEach((face,i)=>face.forEach((a,j)=>{
    const b=face[(j+1)%face.length], key=edgeKey(a,b);
    if(!edges.has(key)){
      const edge={a,b,centers:[],id:points.length+centers.length+edges.size};
      edges.set(key,edge);
      adjacent[a].push(edge);
      adjacent[b].push(edge);
    }
    edges.get(key).centers.push(centers[i]);
  }));
  const next=points.map((p,i)=>{
    const ring=adjacent[i], n=ring.length;
    const other=e=>points[e.a===i?e.b:e.a];
    const rim=ring.filter(e=>e.centers.length===1);
    if(rim.length) return mean([p,p,p,p,p,p,...rim.map(other)]);
    const F=mean(ring.flatMap(e=>e.centers)), N=mean(ring.map(other));
    return p.map((v,k)=>((n-2)*v+N[k]+F[k])/n);
  });
  for(const c of centers) next.push(c);
  for(const e of edges.values()){
    const pair=[points[e.a],points[e.b]];
    next.push(mean(e.centers.length===2?[...pair,...e.centers]:pair));
  }
  const quads=faces.flatMap((f,i)=>f.map((a,j)=>[
    a, edges.get(edgeKey(a,f[(j+1)%f.length])).id, points.length+i,
    edges.get(edgeKey(a,f[(j+f.length-1)%f.length])).id
  ]));
  return [next,quads];
}

export function clayBust(read,{maturity=.4,eyeSpacing=.063,levels=1,direction={}}={}){
  const targets=resolveClayDirection(direction);
  if(!Number.isFinite(maturity)||maturity<0||maturity>1||
     !Number.isFinite(eyeSpacing)||eyeSpacing<=0||![0,1,2].includes(levels)) throw Error("Invalid bust controls");
  function lines(file){
    const bytes=read(file);
    if(createHash("sha256").update(bytes).digest("hex")!==assets[file]) throw Error("Unexpected asset "+file);
    return (file.endsWith(".gz")?gunzipSync(bytes):bytes).toString("utf8").split(/\r?\n/);
  }
  const vertices=[],groups=new Map();
  let group;
  for(const line of lines("base.obj")){
    const [tag,...fields]=line.trim().split(/\s+/);
    if(tag==="v") vertices.push(fields.map(Number));
    if(tag==="g"){group=[];groups.set(fields[0],group);}
    if(tag==="f") group.push(fields.map(v=>Number(v.split("/")[0])-1));
  }
  for(const name of Object.keys(assets).filter(s=>s.endsWith(".gz"))){
    const w=(name.includes("-old.")?maturity:1-maturity)/3;
    for(const line of lines(name)){
      if(!/^\d/.test(line)) continue;
      const [i,...delta]=line.trim().split(/\s+/).map(Number);
      delta.forEach((v,k)=>vertices[i][k]+=w*v);
    }
  }
  const eyes=["r","l"].map(side=>mean([...new Set(groups.get("joint-"+side+"-eye").flat())].map(i=>vertices[i])));
  const center=mean(eyes),scale=eyeSpacing/(eyes[1][0]-eyes[0][0]);
  const register=p=>p.map((v,k)=>(v-center[k])*scale+(k===2?.06325:0));
  const [leftGlobe,rightGlobe]=eyes.map(register);
  const region=groups.get("body").filter(f=>f.every(i=>vertices[i][1]>center[1]-1.77));
  const map=new Map([...new Set(region.flat())].map((v,i)=>[v,i]));
  applyClayDirection(read,vertices,targets);
  let points=[...map.keys()].map(i=>register(vertices[i]));
  let faces=region.map(f=>f.map(v=>map.get(v)));
  for(let j=0;j<levels;j++) [points,faces]=subdivide(points,faces);
  const positions=points.flat(),indices=faces.flatMap(f=>f.slice(2).flatMap((v,i)=>[f[0],f[i+1],v]));
  const geo=new BufferGeometry();
  geo.setAttribute("position",new Float32BufferAttribute(positions,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const face={id:"face",positions,indices,normals:Array.from(geo.attributes.normal.array)};
  return {recipe:{revision,assets,maturity,eyeSpacing,levels,...(targets.length?{direction:{...direction},targets}:{})},landmarks:{leftGlobe,rightGlobe},
    scene:{units:"m",up:"Y",meshes:[face],clips:[]}};
}
