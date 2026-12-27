import {Vector3} from "three";
import {Surface,sequence,mix,smooth} from "./surface.mjs";
import {transform} from "./performance.mjs";
import {radius} from "./eyes.mjs";
import {traceLids,tearRibbons} from "./scan-tear.mjs";

// Refine only edges touching a lid. A split is selected by its two endpoints
// in head space, so the decision is identical on both sides of a UV seam.
export function refineOrbits(head,eyes,passes=2){
  if(![1,2].includes(passes)||eyes?.length!==2||
    !eyes.every(e=>e.apex?.length===3&&e.apex.every(Number.isFinite)))throw Error("Invalid orbital subdivision");
  const positions=head.positions.slice(),uv=head.uv.slice(),normals=head.normals.slice();
  let indices=head.indices;
  for(let pass=0;pass<passes;pass++){
    const inside=[];
    for(let i=0;i<positions.length;i+=3){
      inside.push(eyes.some(({apex:[x,y,z]})=>Math.abs(positions[i+2]*1000-z)<12&&
        Math.hypot(positions[i]*1000-x,positions[i+1]*1000-y)<15));
    }
    const edges=new Map(),tri=[];
    function edge(i,j){
      if(!inside[i]||!inside[j])return -1;
      const a=Math.min(i,j),b=Math.max(i,j),key=a+":"+b;
      if(edges.has(key))return edges.get(key);
      const k=positions.length/3;
      if(k-inside.length>=16000)throw Error("Registration too dense for local subdivision");
      for(let d=0;d<3;d++)positions.push((positions[3*a+d]+positions[3*b+d])*.5);
      for(let d=0;d<2;d++)uv.push((uv[2*a+d]+uv[2*b+d])*.5);
      const n=new Vector3().fromArray(normals,3*a).add(new Vector3().fromArray(normals,3*b));
      if(n.lengthSq()<1e-8)throw Error("Opposing eyelid normals");
      normals.push(...n.normalize().toArray());
      edges.set(key,k);
      return k;
    }
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2],u=edge(a,b),v=edge(b,c),w=edge(c,a);
      if(u>=0&&v>=0)tri.push(a,u,w,u,b,v,w,v,c,u,v,w);
      else if(u>=0)tri.push(a,u,c,u,b,c);
      else if(v>=0)tri.push(b,v,a,v,c,a);
      else if(w>=0)tri.push(c,w,b,w,a,b);
      else tri.push(a,b,c);
    }
    indices=tri;
  }
  return {...head,positions,normals,indices,uv};
}

// Follow the globe at the skin junction. Highlights come from the
// room and clear surface. Taper both ends before reaching the canthi.
export function lidContact(eyes,{seed=32,wetMm=.145,lashLength=1,tearFilm,wetMargin=true}={},registeredHead){
  if(typeof wetMargin!=="boolean")throw Error("Invalid lid margin");
  if(tearFilm!==undefined&&(!registeredHead||!Number.isFinite(tearFilm)||tearFilm<.001||tearFilm>.05))throw Error("Expected registered tear film");
  const junctions=[],world={thinOptics:[],cornealFilm:{}};
  if(!(wetMm>=.06&&wetMm<=.24&&lashLength>=.5&&lashLength<=1.65&&Number.isSafeInteger(seed)))
    throw Error("Invalid lid contact controls");
  const meshes=[],materials=[],nodes=[];
  for(const [i,e] of eyes.entries()){
    const sign=i?1:-1,name=i?"right":"left",rnd=sequence(seed+i);
    const [cx,cy,front]=e.apex;
    const trace=tearFilm===undefined?null:traceLids(registeredHead,e);
    const point=(t,upper)=>{
      if(trace){
        const l=Math.min(1,Math.max(0,(t-.145)/.71))*(trace.rows.length-1);
        const row=j=>trace.rows[j][+upper];
        return ["x","y","z"].map(k=>mix(row(Math.floor(l))[k],row(Math.ceil(l))[k],l%1));
      }
      const x=mix(e.innerX,e.outerX,t);
      const wave=Math.sin(Math.PI*t);
      const y=mix(e.innerY,e.outerY,t)+(upper?e.upper*wave**.73-.22:-e.lower*wave**.8+.32);
      const d=Math.hypot(x-cx,y-cy);
      if(d>=radius)throw Error("Lid outside globe");
      const z=front-radius+Math.sqrt(radius**2-d*d)+.54*smooth((6.5-d)/2.2);
      return [x,y,z];
    };
    const lashes=new Surface(),film=new Surface();
    if(trace){
      const margin=wetMargin?new Surface():null;
      tearRibbons(film,e,trace,sign,wetMm,margin);
      if(margin){
        const id=name+"WetMargin";
        meshes.push(margin.mesh(id));
        nodes.push({id,parentId:null,meshId:id,materialId:id,transform:transform()});
        materials.push({id,metallic:0,baseColor:[.34,.158,.137],roughness:.24});
      }
      junctions.push({samples:trace.rows.length*2,maxErrorMm:trace.maxErrorMm});
      world.thinOptics.push(name+"Meniscus");
      world.cornealFilm[name+"Cornea"]=tearFilm;
    }else film.sweep(t=>point(.115+.774*t,false),t=>wetMm*(.1+.9*Math.sin(t*Math.PI)**.52),52,6);
    for(const upper of [true,false]){
      const count=upper?78:36;
      for(let k=0;k<count;k++){
        const t=(trace?.145:.14)+(trace?.71:.718)*(k+rnd())/count;
        const [x,y,z]=point(t,upper);
        const len=(upper?4.4:2.7)*(.68+rnd()*.64)*lashLength;
        const lean=sign*(.06+.5*t+.48*(rnd()-.5));
        const rise=(upper?.29:-.44)+.28*(rnd()-.5);
        lashes.sweep(a=>[x+lean*len*a,y+(upper?.3:-.46)+len*(rise*a+(upper?.72:-.12)*a*a),
          z-.32+len*(a-.14*a*a)],a=>(upper?.046:.032)*(1-.78*a),6,5);
      }
    }
    for(const [s,label,color,roughness] of [[film,"Meniscus",[.395,.238,.19],.115],[lashes,"Lashes",[.035,.026,.019],.57]]){
      const id=name+label;
      meshes.push(s.mesh(id));
      nodes.push({id,parentId:null,meshId:id,materialId:id,transform:transform()});
      materials.push(trace&&s===film?{id,metallic:0,baseColor:[1,1,1],transmission:1,roughness:.02}:
        {id,metallic:0,baseColor:color,roughness});
    }
  }
  // Quantization can yield -0, which JSON round-trips as +0.
  if(junctions.length)for(const mesh of meshes){
    for(const field of [mesh.positions,mesh.normals]){
      for(let i=0;i<field.length;i++)if(Object.is(field[i],-0))field[i]=0;
    }
  }
  return {nodes,meshes,materials,...(junctions.length?{junctions,world}:{})};
}
