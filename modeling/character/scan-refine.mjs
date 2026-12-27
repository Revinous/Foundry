import {inspectTopology} from "../../dist/geometry.js";
import {sculptCapture} from "./scan-relief.mjs";
import {captureDigest} from "./scan.mjs";

// Choose edges in physical space, split them separately on each UV chart.
// A triangle adjacent to the refinement zone may have only one or two
// marked edges. Retriangulate those too, without T junctions.
export function refineRegion(mesh,select){
  const {positions:p,indices:t,normals:n,uv}=mesh;
  if(typeof select!=="function"||!p?.length||p.length!==n?.length||
    uv?.length*3!==p.length*2||!t?.length||t.length%3||t.length>1500000)
    throw Error("Invalid refinement surface");
  const ids=new Map(),weld=[],marked=new Set(),mid=new Map();
  for(let k=0;k<p.length;k+=3){
    const key=p.slice(k,k+3).join(",");
    if(!ids.has(key))ids.set(key,ids.size);
    weld.push(ids.get(key));
  }
  const edge=(a,b)=>Math.min(a,b)*weld.length+Math.max(a,b);
  for(let k=0;k<t.length;k+=3){
    const a=t[k],b=t[k+1],c=t[k+2];
    const mean=i=>(p[3*a+i]+p[3*b+i]+p[3*c+i])*1000/3;
    const on=select(mean(0),mean(1),mean(2));
    if(typeof on!=="boolean")throw Error("Invalid region selection");
    if(on)for(const [u,v] of [[a,b],[b,c],[c,a]])marked.add(edge(weld[u],weld[v]));
  }
  if(!marked.size)throw Error("Empty refinement region");
  const out={id:mesh.id,positions:p.slice(),normals:n.slice(),uv:uv.slice(),indices:[]};
  function split(a,b){
    if(!marked.has(edge(weld[a],weld[b])))return -1;
    const key=edge(a,b);
    if(mid.has(key))return mid.get(key);
    const i=out.positions.length/3;
    const normal=[0,1,2].map(j=>n[a*3+j]+n[b*3+j]),len=Math.hypot(...normal);
    if(!(len>1e-6))throw Error("Opposed region normals");
    for(let j=0;j<3;j++){
      out.positions.push(.5*(p[3*a+j]+p[3*b+j]));
      out.normals.push(normal[j]/len);
      if(j<2)out.uv.push(.5*(uv[2*a+j]+uv[2*b+j]));
    }
    mid.set(key,i);
    return i;
  }
  const add=(...verts)=>out.indices.push(...verts);
  const d=(a,b)=>[0,1,2].reduce((s,k)=>s+(out.positions[3*a+k]-out.positions[3*b+k])**2,0);
  for(let k=0;k<t.length;k+=3){
    const a=t[k],b=t[k+1],c=t[k+2],ab=split(a,b),bc=split(b,c),ca=split(c,a);
    if(ab<0&&bc<0&&ca<0){add(a,b,c);continue;}
    if(ab>=0&&bc>=0&&ca>=0){add(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);continue;}
    // Rotate so the first edge is split and the third is intact.
    const [x,y,z,i,j]=ab>=0&&ca<0?[a,b,c,ab,bc]:bc>=0&&ab<0?[b,c,a,bc,ca]:[c,a,b,ca,ab];
    if(j<0)add(x,i,z,i,y,z);
    else{
      add(i,y,j);
      if(d(i,z)<d(x,j))add(x,i,z,i,j,z);
      else add(x,i,j,x,j,z);
    }
  }
  const report=inspectTopology(out);
  if(report.degenerateFaces||report.nonManifoldEdges||report.inconsistentEdges||report.boundaryEdges)
    throw Error("Refinement requires a closed surface");
  return out;
}

// Signed high-frequency height from the bound 4K raster relative to the
// coarser registered chart. One height per physical site across split UVs.
export function scanResidual(mesh,bytes,digest,{rangeMm,mask}){
  if(!(bytes instanceof Uint8Array)||bytes.length!==4096**2*3||captureDigest(bytes)!==digest||
    typeof mask!=="function"||!Number.isFinite(rangeMm)||rangeMm<=0||rangeMm>3||
    mesh.uv?.length*3!==mesh.positions.length*2)throw Error("Invalid bound scan detail");
  const sites=new Map(),key=(x,y,z)=>[x,y,z].join(",");
  for(let i=0;i<mesh.uv.length;i+=2){
    const u=mesh.uv[i],v=mesh.uv[i+1];
    if(!(u>=0&&u<=1&&v>=0&&v<=1))throw Error("Invalid scan coordinates");
    const [x,y,z]=mesh.positions.slice(i*1.5,i*1.5+3).map(t=>t*1000);
    const w=mask(x,y,z);
    if(!Number.isFinite(w)||w<0||w>1)throw Error("Invalid detail mask");
    if(!w)continue;
    const a=u*4096-.5,b=v*4096-.5;
    let low=0,high=0,total=0,area=0;
    for(let j=Math.max(0,Math.ceil(b-4));j<=Math.min(4095,b+4);j++)
      for(let k=Math.max(0,Math.ceil(a-4));k<=Math.min(4095,a+4);k++){
        const dx=Math.abs(k-a),dy=Math.abs(j-b),weight=(4-dx)*(4-dy);
        const value=bytes[(j*4096+k)*3+1];
        const fine=Math.max(0,1.4-dx)*Math.max(0,1.4-dy);
        high+=fine*value;total+=fine;
        low+=weight*value;area+=weight;
      }
    const id=key(x,y,z),site=sites.get(id)??{sum:0,count:0};
    site.sum+=w*(high/total-low/area)*rangeMm/255;
    site.count++;
    sites.set(id,site);
  }
  if(!sites.size)throw Error("No scan detail region");
  return sculptCapture(mesh,(x,y,z)=>{
    const s=sites.get(key(x,y,z));
    return s?s.sum/s.count:0;
  },{refine:false,guardSlivers:true});
}
