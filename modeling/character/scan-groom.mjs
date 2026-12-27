import {Vector3} from "three";
import {Surface,sequence,clip,mix} from "./surface.mjs";
import {transform} from "./performance.mjs";

const range=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;

// Fit proxy sweeps through actual guide centres, including the six extrema.
// The offline renderer uses all shafts. No free-floating bounding vertices.
function proxyFor(id,strands){
  const chosen=new Set(),extreme=Array(6).fill(-Infinity),index=[];
  strands.forEach((strand,i)=>{
    if(i%13===0)chosen.add(i);
    for(const p of strand)for(let j=0;j<6;j++){
      const v=p[j%3]*(j<3?1:-1);
      if(v>extreme[j]){extreme[j]=v;index[j]=i;}
    }
  });
  for(const i of index)chosen.add(i);
  const proxy=new Surface();
  for(const i of chosen){
    const s=strands[i];
    proxy.sweep(t=>{
      const j=Math.min(3,Math.floor(4*t));
      return [0,1,2].map(k=>1000*mix(s[j][k],s[j+1][k],4*t-j));
    },.034,4,4);
  }
  return proxy.mesh(id);
}

// Head in metres, +Y up. Weights and lightness are registered per vertex.
// A caller supplies the actual scalp footprint; unobserved roots are estimates.
export function reconstructHair(head,{weight,lightness},{
  growth=.4,shaftMm=17,hairTone=.105,loft=.8,spread=.31,insetMm=2.1,partMm=28,seed=8682
}={}){
  const {positions:P,normals:N,indices:T}=head,n=P.length/3;
  if(![weight,lightness].every(a=>a?.length===n&&a.every(v=>range(v,0,1)))||
     N?.length!==P.length||!Number.isSafeInteger(seed)||!range(insetMm,0,6)||
     !range(partMm,-100,100)||!range(growth,0,4)||!range(shaftMm,2,50)||
     !range(hairTone,.001,.65)||!range(loft,.1,2)||!range(spread,0,1))
    throw Error("Invalid registered scalp or groom controls");
  const positions=P.slice(),v=[],normals=[],welded=new Map();
  for(let i=0;i<n;i++){
    const p=new Vector3().fromArray(P,i*3).multiplyScalar(1000);
    const normal=new Vector3().fromArray(N,i*3);
    if(weight[i]>0&&!range(normal.length(),.95,1.05))throw Error("Invalid scalp normal");
    v.push(p);normals.push(normal.normalize());
    if(weight[i]&&insetMm){
      const key=p.toArray().join(",");
      if(!welded.has(key))welded.set(key,new Vector3());
      welded.get(key).addScaledVector(normal,weight[i]);
    }
  }
  // Share the cutback across UV seams. Keep the original scan as a separate input.
  if(insetMm){
    const fields=[...welded.values()].map(d=>d.divideScalar(Math.max(1,d.length())));
    const keys=new Map([...welded.keys()].map((key,i)=>[key,i]));
    const slot=v.map(p=>keys.get(p.toArray().join(",")));
    const edges=fields.map(()=>new Set());
    for(let i=0;i<T.length;i+=3)for(let j=0;j<3;j++){
      const a=slot[T[i+j]],b=slot[T[i+(j+1)%3]];
      edges[a]?.add(b);edges[b]?.add(a);
    }
    // Pin the border and diffuse the displacement, not the face geometry.
    for(let pass=0;pass<10;pass++){
      const avg=edges.map(neighbours=>{
        const d=new Vector3();
        if(!neighbours.has(undefined))for(const j of neighbours)d.add(fields[j]);
        return d.divideScalar(Math.max(1,neighbours.size));
      });
      fields.forEach((d,j)=>d.lerp(avg[j],.65));
    }
    for(let i=0;i<n;i++)if(slot[i]!==undefined){
      const p=v[i].addScaledVector(fields[slot[i]],-insetMm);
      p.clone().multiplyScalar(.001).toArray(positions,3*i);
    }
  }
  const rng=sequence(seed),rand=()=>rng()-.5,groups=[[],[]];
  let units=0,shafts=0;
  for(let i=0;i<T.length;i+=3){
    const a=T[i],b=T[i+1],c=T[i+2],p=v[a];
    if(weight[a]+weight[b]+weight[c]===0)continue;
    const area=v[b].clone().sub(p).cross(v[c].clone().sub(p)).length()*.5;
    const side=clip((Math.abs(p.x)-49)/28);
    const sites=Math.floor(area*(.963-.342*side)*growth+rng());
    for(let j=0;j<sites;j++){
      const s=Math.sqrt(rng()),x=1-s,y=s*rng(),z=s-y;
      const scalar=A=>x*A[a]+y*A[b]+z*A[c];
      const sample=A=>A[a].clone().multiplyScalar(x).addScaledVector(A[b],y).addScaledVector(A[c],z);
      const R=sample(v),N=sample(normals).normalize();
      const fringe=R.y>62&&R.z>45;
      if(rng()>=scalar(weight)*(fringe?1.9:.98)||N.lengthSq()<.99)continue;
      const tuft=.29*Math.sin(R.z*.2+R.x*.14)+.22*Math.cos(R.y*.2+R.x*.09);
      const part=Math.tanh((R.x-partMm)/8);
      const dir=new Vector3(part*(1.32-side)+tuft,.47-2.1*side+tuft,-.76+tuft).projectOnPlane(N);
      if(dir.lengthSq()<1e-6)continue;
      dir.normalize();
      const across=N.clone().cross(dir),u=rng(),count=u<.38?1:u<.84?2:3;
      units++;
      for(let k=0;k<count;k++){
        if(++shafts*5>250000)throw Error("Groom exceeds offline curve capacity");
        const root=R.clone().addScaledVector(across,.14*rand()).addScaledVector(dir,.15*rand());
        const fly=rng()<.029;
        const length=shaftMm*(.59+.68*rng())*(1-.38*side)*(fly?1.42:1);
        const bend=spread*rand(),lean=.22*rand(),height=loft*(fly?1.52:.68+.43*rng());
        const rad=.034+.013*rand(),strand=[];
        for(let h=0;h<5;h++){
          const t=h/4;
          const pos=root.clone().addScaledVector(dir,length*t)
            .addScaledVector(across,length*(lean*t+bend*t*t))
            .addScaledVector(N,-.29+height*length*(.78*t-.77*t*t)-length*length*t*t/185);
          strand.push([...pos.toArray().map(a=>+(a*.001).toFixed(7)),+(rad*.001*(1-.53*t*t)).toFixed(7)]);
        }
        groups[rng()<.14+.71*scalar(lightness)+tuft*.13?0:1].push(strand);
      }
    }
  }
  const meshes=[],nodes=[],materials=[],world={hair:[],curves:{}};
  for(const [j,id] of ["hairFine","hairDark"].entries()){
    if(!groups[j].length)continue;
    const l=hairTone*(j?.23:1.46);
    meshes.push(proxyFor(id,groups[j]));
    materials.push({id,metallic:0,roughness:.51,baseColor:[1.02*l,l,.95*l]});
    nodes.push({id,parentId:null,meshId:id,materialId:id,transform:transform()});
    world.hair.push(id);world.curves[id]=groups[j];
  }
  if(!shafts)throw Error("No registered follicles");
  return {head:{...head,positions},meshes,nodes,materials,world,units,shafts};
}
