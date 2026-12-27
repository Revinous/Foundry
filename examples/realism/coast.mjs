// Low tide at a basalt headland. The steep wave-cut plateaux share the
// glacial basin's shore, optics and weather operators with different controls.
import {createProduction} from "../../dist/index.js";
import {landscape} from "../../modeling/nature/terrain.mjs";
import {contactIslands,surveyedBed} from "../../modeling/nature/shore-check.mjs";
import {stream} from "../../modeling/nature/stand.mjs";
import {normals} from "../../modeling/nature/motion.mjs";
import {atlas} from "../../modeling/nature/surfaces.mjs";
import {dolly, wetSurfaceOptics, daylight} from "./environment.mjs";

export const tidePools={
  seed:27318,cliffs:true,forest:false,snowLine:200,treeLine:34,wind:.68,
  peaks:[[-39,67,16.6,25,18],[-54,61,19,22,26],[-21,64,12,12,15],
         [2,77,13.2,8,11.5],[5,80,12,6.3,8.2],[9,85,6.6,4.6,5.4],
         [28,33,15,12,13],[40,37,18,23,10],
         [110,290,17,94,36],[135,245,12,44,26],[-184,250,25,96,95]],
  islands:[[-3.2,6,.275,2.3,1.35],[5.8,8.1,.52,3,2.25],
           [-1.32,11.8,.24,2.25,.78],[2.8,15.5,.16,2.85,1.74],
           [-11,19,.83,8.5,3.7],[19,29,.65,12,5.2],[1.3,21,.21,1.8,1.25],
           [-19,44,1.87,15,6.5],[4,70,1.3,14,6],[9,69,1.6,13,8.6]],
};

const {min,max,abs,hypot,sin,cos,PI}=Math;
const clamp=x=>min(1,max(x,0));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const minus=(a,b)=>a.map((x,i)=>x-b[i]);
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
const unit=a=>a.map(x=>x/hypot(...a));
const rounded=x=>Math.round(x*1e6)/1e6;

// Trim a convex cell by an oblique fracture. Sort the cut rim in the
// joint plane so its exposed face winds outwards, including underside cuts.
function trim(faces,n,h){
  const rim=[],result=[];
  for(const poly of faces){
    const kept=[];
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],u=dot(a,n)-h,v=dot(b,n)-h;
      if(u<=0)kept.push(a);
      if((u<=0)!==(v<=0)){
        const p=a.map((x,j)=>x+(b[j]-x)*u/(u-v));
        kept.push(p);
        if(u<=0)rim.push(p);
      }
    }
    if(kept.length>=3)result.push(kept);
  }
  if(rim.length>=3){
    const centre=n.map((_,j)=>rim.reduce((s,p)=>s+p[j],0)/rim.length);
    const a=unit(minus(rim[0],centre)),b=cross(n,a);
    const angle=p=>Math.atan2(dot(minus(p,centre),b),dot(minus(p,centre),a));
    result.push(rim.sort((p,q)=>angle(p)-angle(q)));
  }
  return result;
}

function slab(random){
  const p=Array.from({length:8},(_,i)=>[1,2,4].map(k=>i&k?1:-1));
  let faces=[[0,2,3,1],[4,5,7,6],[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3]]
    .map(f=>f.map(i=>p[i]));
  for(const corner of p){
    const n=unit(corner.map(x=>x*(.27+random())));
    faces=trim(faces,n,.88+.53*random());
  }
  return faces;
}

function mineral(seed,id,strata){
  const rand=stream(seed,"joint-minerals."+id);
  return atlas(384,384,(u,v)=>{
    const x=u*2*PI,y=v*2*PI;
    const warp=sin(4*x+3*y)+.27*cos(15*y-8*x)+.13*sin(x*39+y*37);
    const bedding=sin(2*x+5*y+warp*.86);
    const crack=abs(sin(9*x+2*y+warp*.59));
    const fleck=rand()-.5;
    const rust=clamp(1.5*bedding+.67*warp+fleck);
    const vein=abs(bedding+.09*fleck)<.036?.26:0;
    const grain=(.52+.11*warp+.16*fleck+.04*sin(19*x+31*y)+vein)*(.4+.6*clamp(crack*14));
    if(strata){
      const flow=sin(y*7+x+warp+sin(y*2-x)+.34*sin(21*y+4*x));
      const seam=clamp((.14-abs(flow))/.14);
      const pores=.18*sin(41*x-33*y)*sin(37*y+11*x)+.27*fleck;
      const patina=(.67+.16*flow+pores+.18*warp)*(1-.55*seam);
      const quartz=clamp(.5*warp+rust*.6+.29*fleck);
      const substrate=[.79+.56*rust,.92-.09*rust,1.03-.52*rust];
      return substrate.map((v,k)=>grain*v*(1-strata)+strata*patina*([.78,.88,.87][k]+quartz*[.47,.24,.14][k]));
    }
    return [grain*(.79+.56*rust),grain*(.92-.09*rust),grain*(1.03-.52*rust)];
  });
}

// Shared edge and face points round a broken cell without rounding the whole
// boulder into an ellipsoid. Keep a separate centre for each exposed fracture.
function wornFaces(polys,project,amount,refine){
  const points=[],edges=new Map(),corners=new Map();
  const average=list=>list[0].map((_,i)=>list.reduce((s,v)=>s+v[i],0)/list.length);
  const mix=(a,b,t)=>a.map((v,i)=>v+t*(b[i]-v));
  const cells=polys.map(poly=>{
    const vertices=poly.map(p=>{
      const key=p.map(v=>Math.round(v*1e8)).join(",");
      if(!corners.has(key)){
        corners.set(key,points.length);
        points.push({p:project(p),centres:[],midpoints:[]});
      }
      return corners.get(key);
    });
    const centre=average(vertices.map(i=>points[i].p));
    const links=vertices.map((a,i)=>{
      const b=vertices[(i+1)%vertices.length],key=min(a,b)*1024+max(a,b);
      if(!edges.has(key))edges.set(key,{mid:average([points[a].p,points[b].p]),centres:[]});
      const edge=edges.get(key);
      points[a].centres.push(centre);
      points[a].midpoints.push(edge.mid);
      edge.centres.push(centre);
      return edge;
    });
    return {centre,vertices,links};
  });
  for(const vertex of points){
    const {p,centres,midpoints}=vertex,f=average(centres),m=average(midpoints);
    vertex.q=mix(p,p.map((v,i)=>v+(f[i]+2*m[i]-3*v)/centres.length),amount);
  }
  for(const edge of edges.values())edge.q=mix(edge.mid,average(edge.centres),amount*.5);
  const faces=[],smooth=new Map();
  for(const {centre,vertices,links} of cells){
    if(!refine)faces.push(vertices.map(i=>points[i].q));
    else for(const [i,j] of vertices.entries())
      faces.push([points[j].q,links[i].q,centre,links.at(i-1).q]);
  }
  for(const q of faces){
    const n=cross(minus(q[1],q[0]),minus(q.at(-1),q[0]));
    if(!hypot(...n))continue;
    for(const point of q){
      const sum=smooth.get(point)??[0,0,0];
      for(let j=0;j<3;j++)sum[j]+=n[j];
      smooth.set(point,sum);
    }
  }
  for(const [point,n] of smooth)if(hypot(...n))smooth.set(point,unit(n));
  return {faces,smooth};
}

// Split steep edges once for both neighbours. Bed-parallel setbacks create
// short ledges across the vertical grooves, leaving the shore sampler intact.
function scarps(mesh,strength){
  const {positions:p,uv}=mesh;
  for(let pass=0;pass<2;pass++){
    const old=mesh.indices,edges=new Map(),next=[];
    const stride=p.length;
    const id=(a,b)=>min(a,b)*stride+max(a,b);
    for(let i=0;i<old.length;i++){
      const a=old[i],b=old[i%3===2?i-2:i+1],k=id(a,b);
      const y=(p[a*3+1]+p[b*3+1])/2,z=(p[a*3+2]+p[b*3+2])/2;
      if(z< -101||y<.82||abs(p[a*3+1]-p[b*3+1])<(pass?.63:.84)||edges.has(k))continue;
      const x=(p[a*3]+p[b*3])/2;
      const strike=x*.65+z*.38+.28*sin(y*.76);
      const slot=sin(y*4.51+strike+.59*cos(x*1.4-z*.9));
      const cut=strength*(pass?.063:.145)*(.88*Math.tanh(3*slot)+.48*sin(6*x+5*z+2*y));
      const dx=mesh.normals[3*a]+mesh.normals[3*b],dz=mesh.normals[3*a+2]+mesh.normals[3*b+2];
      const w=cut/max(.58,hypot(dx,dz));
      edges.set(k,p.length/3);
      p.push(rounded(x+dx*w),rounded(y+cut*.32),rounded(z+dz*w));
      uv.push(rounded((uv[2*a]+uv[2*b])*.5+cut*.002),rounded((uv[2*a+1]+uv[2*b+1])*.5+cut*.007));
    }
    for(let i=0;i<old.length;i+=3){
      const [a,b,c]=[old[i],old[i+1],old[i+2]];
      const ab=edges.get(id(a,b)),bc=edges.get(id(b,c)),ca=edges.get(id(c,a));
      if(!ab&&!bc&&!ca){next.push(a,b,c);continue;}
      if(ab&&bc&&ca){next.push(a,ab,ca,b,bc,ab,c,ca,bc,ab,bc,ca);continue;}
      const single=(x,y,z,m)=>next.push(x,m,z,m,y,z);
      const pair=(x,y,z,m,n)=>next.push(x,m,z,m,n,z,m,y,n);
      if(ab&&bc)pair(a,b,c,ab,bc);
      else if(bc&&ca)pair(b,c,a,bc,ca);
      else if(ca&&ab)pair(c,a,b,ca,ab);
      else if(ab)single(a,b,c,ab);
      else if(bc)single(b,c,a,bc);
      else single(c,a,b,ca);
    }
    mesh.indices=next;
    mesh.normals=normals(mesh).map(rounded);
  }
}

function strand(scene,seed,coverage,wetBand){
  const substrate=scene.meshes.find(m=>m.id==="uplands");
  const shingle=scene.meshes.find(m=>m.id==="sediment");
  const shell={id:"shell-grit",positions:[],indices:[]};
  for(let i=0;i<substrate.indices.length;i+=3){
    const a=substrate.indices[i]*3,p=substrate.positions;
    if(p[a+2]<-22||p[a+1]<-.08||p[a+1]>wetBand+.06)continue;
    const rand=stream(seed,"strand."+i),b=substrate.indices[i+1]*3,c=substrate.indices[i+2]*3;
    const cluster=.53+.29*sin(p[a]*4+p[a+2]*2)+.18*sin(p[a]*13-p[a+2]*8);
    if(rand()>cluster*coverage)continue;
    const u=Math.sqrt(rand()),v=rand();
    const [x,y,z]=[0,1,2].map(k=>p[a+k]*(1-u)+(p[b+k]*(1-v)+p[c+k]*v)*u);
    if(y<-.04||y>wetBand)continue;
    const size=.004+.038*rand()**2,angle=rand()*PI;
    const out=rand()<.16?shell:shingle,start=out.positions.length/3;
    const dx=size*cos(angle),dz=size*sin(angle);
    for(const [s,t,h] of [[-1,0,-.13],[0,.46,-.18],[1.3,.19,-.18],[.21,-.71,-.12],[.32,0,.52]])
      out.positions.push(rounded(x+s*dx-t*dz),rounded(y+h*size),rounded(z+s*dz+t*dx));
    for(let j=0;j<4;j++)out.indices.push(start+4,start+j,start+(j+1)%4);
  }
  shingle.normals=normals(shingle).map(rounded);
  if(shell.indices.length){
    scene.meshes.push(shell);
    scene.materials.push({id:shell.id,baseColor:[.42,.31,.19],roughness:.56,metallic:0});
    scene.nodes.push({id:shell.id,meshId:shell.id,materialId:shell.id,parentId:null,
      transform:structuredClone(scene.nodes.find(n=>n.id==="sediment").transform)});
  }
}

// Bedding and fault fields are measured in world metres. The same strike
// controls high outcrops, shoreline deposits and mineral texture coordinates.
export function bedding(x,y,z,phase){
  const drift=sin(.21*x+.38*z+phase)+.39*sin(.61*x-.16*z);
  const strike=.31+.21*sin(.07*x+.12*z)+.18*drift;
  const depth=y-.16*x+.095*z+.23*drift;
  const rim=sin(2.88*depth+.47*drift+.24*cos(5*depth-.28*z));
  const slot=abs(sin(1.21*x-.72*z+.38*y+drift+.17*sin(1.1*z+.88*y)));
  const wear=sin(3.7*x+5*z+drift)*cos(4.3*z+2*y);
  return {strike,depth,wear,offset:.23*Math.tanh(5*rim)-.48*Math.exp(-14*slot)+.076*wear};
}

// Attenuate relief below the outcrop scale in the distance. Diffuse only
// elevation along existing edges. Shore and intertidal contact stay fixed.
function retreatCrests(mesh,amount,phase){
  const {positions:p,indices:tri}=mesh;
  const sum=new Float64Array(p.length/3),degree=new Uint16Array(sum.length);
  for(const index of tri)degree[index]++;
  for(let pass=0;pass<7;pass++){
    sum.fill(0);
    for(let j=0;j<tri.length;j+=3){
      const a=tri[j],b=tri[j+1],c=tri[j+2];
      const h=p[3*a+1],k=p[3*b+1],l=p[3*c+1];
      sum[a]+=k+l;sum[b]+=h+l;sum[c]+=h+k;
    }
    for(let j=0;j<sum.length;j++){
      const y=p[3*j+1],d=-p[3*j+2];
      if(y<=1||!degree[j])continue;
      const far=clamp((d-83)/82);
      const factor=amount*clamp((y-1)*.5)*(.89*far+(pass<2?.46*(1-far):0));
      if(factor)p[3*j+1]=rounded(y+factor*(sum[j]/(2*degree[j])-y));
    }
  }
  // Coherent notches eat across adjacent fault faces. Vary crest recession
  // along strike instead of cutting horizontal stairs around every summit.
  for(let j=0;j<p.length;j+=3){
    const x=p[j],h=p[j+1],z=p[j+2];
    if(h<=1||z< -120)continue;
    const strength=amount*clamp((h-1)/4)*clamp((z+120)/28);
    const joint=.67*x-.29*z+phase+.32*cos(z*.56+x*.37);
    const gully=Math.exp(-8*sin(joint)**2)*(.52+.48*sin(.27*x+.46*z));
    const scoop=clamp(.51+.39*cos(.21*x+.18*z+phase)+.24*cos(.54*x-.33*z));
    p[j+1]=rounded(h-strength*(.92*gully+min(2.2,h*.17)*scoop));
  }
  mesh.normals=normals(mesh).map(rounded);
}

function exposedCoast(scene,{seed,weathering=0,tideDetail=0,wetBand=.22,wind,abrasion=0,shingle=0,strata=0,seaWear=0}){
  const phase=stream(seed,"fault")()*PI*2;
  const terrain=scene.meshes.find(m=>m.id==="uplands"),p=terrain.positions;
  if(shingle)strand(scene,seed,shingle,wetBand);
  if(abrasion&&!weathering)weathering=abrasion*.72;
  if(strata&&!weathering)weathering=strata*.91;
  if(seaWear&&!weathering)weathering=seaWear*.82;
  if(weathering){
    // Erode the high isolated spikes before cutting weathered beds across
    // the original ridge. Leave the distant skyline and wet bank fixed.
    const sum=new Float64Array(p.length/3),count=new Uint16Array(sum.length);
    for(let i=0;i<terrain.indices.length;i+=3){
      for(let k=0;k<3;k++){
        const a=terrain.indices[i+k],b=terrain.indices[i+(k+1)%3];
        sum[a]+=p[b*3+1]; count[a]++;
      }
    }
    for(let i=0;i<p.length;i+=3){
      const x=p[i],y=p[i+1],z=p[i+2];
      const w=weathering*clamp((y-1)*.7)*clamp((105+z)/18);
      if(!w)continue;
      const h=y+(.47+.32*abrasion)*w*(sum[i/3]/count[i/3]-y);
      const dip=h-.17*x-.09*z+.27*sin(.51*x+.31*z);
      const joint=abs(sin(x*1.24-z*.63+.23*h+.3*sin(.72*z)));
      const prior=.24*Math.tanh(4*sin(3.17*dip))-.46*Math.exp(-13*joint);
      const worn=strata?bedding(x,h,z,phase):null;
      p[i+1]=rounded(h+w*(1-.48*seaWear)*(worn?prior*(1-strata)+strata*worn.offset:prior));
    }
    terrain.normals=normals(terrain).map(rounded);
  }
  if(seaWear){
    retreatCrests(terrain,seaWear,phase);
    if(abrasion)scarps(terrain,abrasion*(1-.43*seaWear));
  }
  const height=weathering?surveyedBed(terrain):null, shoals=[];
  const wet=wetBand*(.65+.24*weathering);
  const palette={
    basalt:[[.153,.138,.126],.69],brine:[[.042,.066,.059],.25],
    shale:[[.143,.169,.198],.64],granite:[[.256,.176,.104],.72],
    "wet-gneiss":[[.044,.064,.078],.23],
  };
  const faces=new Map();
  for(const mesh of scene.meshes.filter(m=>Object.hasOwn(palette,m.id))){
    const stones=contactIslands(mesh);
    for(const {id,points} of stones){
      const lo=[0,1,2].map(i=>min(...points.map(p=>p[i]))),hi=[0,1,2].map(i=>max(...points.map(p=>p[i])));
      const [x,y,z]=lo.map((v,i)=>(v+hi[i])/2),[rx,ry,rz]=minus(hi,lo).map(v=>v*.5);
      const r=(rx+rz)*.5;
      if(!weathering){
        if(lo[1]<.06&&hi[1]>-.04&&r>.12&&z>-36)shoals.push([x,z,r]);
        continue;
      }
      const rand=stream(seed,"coast."+id);
      const high=y>1.1, jointed=mesh.id==="basalt"||mesh.id==="brine";
      const axis=high?.24+.35*sin(.29*x+.15*z)+.52*rand():PI*rand();
      const bed=strata?bedding(x,y,z,phase):null;
      const aligned=strata*(high?.86:.71*clamp(r*3));
      const heading=bed?axis*(1-aligned)+aligned*(bed.strike+.29*bed.wear):axis;
      const c=cos(heading),s=sin(heading);
      const retreat=seaWear*clamp((y-.34)*1.1);
      const span=rx*(.74+rand()*.42)*(1+.38*aligned)*(1-.71*retreat);
      const thickness=rz*(.46+.53*rand())*(1-.12*aligned)*(1-.42*retreat);
      const rise=ry*(jointed?.5:.92)*(.62+.66*rand())*(1-abrasion*(high?.27:.09))*(1+.28*retreat);
      const ground=height(x,z);
      const cy=(Number.isFinite(ground)?min(ground+rise*.28,max(ground-rise*.38,y+(jointed?.31*ry:0))):y)-
        seaWear*rise*(.18+.22*retreat);
      const tilt=(rand()-.5)*.58*(1-aligned)+.16*aligned, shear=(rand()-.5)*.75*(1-.57*abrasion);
      if(cy-rise<.06&&cy+rise>-.04&&r>.12&&z>-36)shoals.push([x,z,(span+thickness)*.5]);
      const body=slab(rand),slices=[body];
      if(r>.21&&rand()<weathering*.86*(1-.46*abrasion)*(1-.83*retreat)){
        const n=unit([rand()-.52,.29+.74*rand(),rand()-.49]),h=rand()*.72-.36;
        slices.splice(0,1,trim(body,n,h-.028),trim(body,n.map(x=>-x),-h-.028));
      }
      const tint=rand(), dry=high?"basalt":tint<.27?"granite":tint<.66?"shale":"basalt";
      for(const [layer,polys] of slices.entries()){
        const dx=layer*rand()*.15;
        const project=([u,v,w])=>{
          const taper=1-retreat*.38*clamp((v+1)*.5);
          const a=(u+dx+v*shear)*span*taper,b=(w-.18*v)*thickness*taper;
          const X=x+a*c-b*s,Z=z+b*c+a*s;
          let H=cy+v*rise+tilt*a+b*.1;
          if(seaWear&&Number.isFinite(ground)){
            // Let a fracture follow the local bed under its footprint.
            // On steep slopes truncate the unsupported downhill overhang.
            const bedHeight=height(X,Z);
            if(Number.isFinite(bedHeight)){
              const slope=max(-rise*2,min(rise,bedHeight-ground));
              H+=seaWear*(.52*slope+.29*min(0,slope));
            }
          }
          if(!strata)return [X,H,Z];
          // Keep the footprint embedded. Weather upper faces into thin worn shelves.
          const layer=bedding(X,H,Z,phase),wear=clamp((v+1)*.55);
          return [X,H+strata*rise*wear*(.36*layer.offset-.26*v*aligned+.085*layer.wear),Z];
        };
        const worn=abrasion?wornFaces(polys,project,abrasion*(.84+.16*tint),r>.15&&z> -36):null;
        for(const poly of worn?.faces??polys){
          const vertices=worn?poly:poly.map(project);
          const q=vertices.map(p=>p.map(rounded)).filter((p,i,a)=>
            a.findIndex(b=>b.every((v,k)=>Math.fround(v)===Math.fround(p[k])))===i);
          if(q.length<3)continue;
          const n=unit(cross(minus(q[1],q[0]),minus(q[2],q[0])));
          if(!n.every(Number.isFinite))continue;
          const h=q.reduce((sum,p)=>sum+p[1],0)/q.length;
          const line=wet*(.78+.16*sin(4*x+z*3)+.12*cos(8*z-3*x)+(bed?.wear??0)*.18*strata);
          // Darker splash zone over connected fracture edges. The recent
          // water mark should follow the shore, not each slab's centre.
          const low=min(...q.map(p=>p[1]));
          const tide=h+seaWear*.53*(low-h);
          const finish=tide<line?(tide<.052?"wet-gneiss":"brine"):dry;
          const out=faces.get(finish)??{positions:[],indices:[],normals:[],uv:[]};
          faces.set(finish,out);
          const start=out.positions.length/3;
          const axis=n.map(Math.abs).indexOf(max(...n.map(Math.abs)));
          for(const [j,point] of q.entries()){
            out.positions.push(...point);
            const radial=unit(minus(point,[x,cy,z]));
            const normal=worn?.smooth.get(vertices[j]),weight=normal&&dot(normal,n)>.16?abrasion:0;
            out.normals.push(...unit(n.map((v,i)=>weight?normal[i]*weight+v*(1-weight):
              v+radial[i]*(.38-.24*weathering))).map(rounded));
            if(strata){
              const [X,H,Z]=point;
              const {depth}=bedding(X,H,Z,phase);
              const u=.38*X+.21*Z,v=.42*depth+.09*Z-.064*X;
              out.uv.push(rounded(point[(axis+1)%3]*.61*(1-strata)+strata*u),
                rounded(point[(axis+2)%3]*.61*(1-strata)+strata*v));
            }else out.uv.push(rounded(point[(axis+1)%3]*.61),rounded(point[(axis+2)%3]*.61));
          }
          for(let i=1;i<q.length-1;i++){
            if(hypot(...cross(minus(q[i],q[0]),minus(q[i+1],q[0])))>0)out.indices.push(start,start+i,start+i+1);
          }
        }
      }
    }
  }
  for(const [id,data] of faces){
    let mesh=scene.meshes.find(m=>m.id===id),mat=scene.materials.find(m=>m.id===id);
    if(!mesh){
      // fracture=0 omits the old outcrop batches. The tide split can still
      // expose basalt or salt staining on loose stones.
      mesh={id}; mat={id,metallic:0};
      scene.meshes.push(mesh);
      scene.materials.push(mat);
      scene.nodes.push({id,meshId:id,materialId:id,parentId:null,
        transform:structuredClone(scene.nodes.find(n=>n.id==="uplands").transform)});
    }
    Object.assign(mesh,data);
    const [baseColor,roughness]=palette[id];
    Object.assign(mat,{baseColor,roughness,baseColorPng:mineral(seed,id,strata)});
    if(strata)mat.roughness+=strata*(id==="wet-gneiss"?.09:id==="brine"?.064:.03);
    if(abrasion){
      mat.roughness+=abrasion*(roughness<.3?.087:.034);
      mat.baseColor=baseColor.map((x,k)=>x*(1+abrasion*[.025,.086,.059][k]));
    }
    if(seaWear&&roughness<.3){
      mat.baseColor=mat.baseColor.map(v=>v*(1-seaWear*(id==="wet-gneiss"?.31:.17)));
      mat.roughness+=.04*seaWear;
    }
  }
  if(abrasion&&!seaWear)scarps(terrain,abrasion);
  if(tideDetail){
    const water=scene.meshes.find(m=>m.id==="glacial-water");
    const track=scene.clips[0].meshSamples.find(m=>m.meshId===water.id);
    for(let i=0;i<water.positions.length;i+=3){
      const [x,y,z]=water.positions.slice(i,i+3);
      if(y< -1||z< -37)continue;
      let gap=Infinity;
      for(const [a,b,r] of shoals)gap=min(gap,hypot(x-a,z-b)-r);
      if(gap>=1.65)continue;
      const fade=clamp((1.65-gap)*.75)*clamp((37+z)*.33);
      for(const [j,t] of track.timesMs.entries()){
        const a=track.positions[j];
        const wave=.0042*wind*sin(11*gap-7.4*t*.001+.57*x+.13*z)+
          abrasion*.0031*wind*sin(8.1*gap+4.7*t*.001+.23*x-.61*z);
        a[i+1]=rounded(a[i+1]*(1-tideDetail*fade*.54)+tideDetail*fade*clamp(gap*4)*wave);
      }
    }
    water.positions=track.positions[0].slice();
    water.normals=normals(water);
    scene.materials.find(m=>m.id===water.id).roughness=.047-.025*tideDetail;
  }
}

export async function coast({view="travel",...options}={}) {
  const controls=["strata","weathering","tideDetail","abrasion","shingle","seaWear"].filter(k=>Object.hasOwn(options,k));
  if(controls.length&&(options.detail==="preview"||controls.some(k=>!Number.isFinite(options[k])||
    options[k]<0||options[k]>1)))throw Error("Invalid production coast controls");
  const settings={...tidePools,...options};
  if(controls.length)settings.detail??="production";
  const scene=landscape(settings);
  if(controls.some(k=>options[k]))exposedCoast(scene,settings);
  const views={
    travel:[[-.94,1.74,0],[3,3.4,-52],[.73,1.43,-.91],[3,3,-52],38],
    bank:[[.39,.69,-3.17],[3.67,.64,-8.14],[.94,.62,-3.4],[3.87,.45,-8.42],32],
    gust:[[0,2,0],[0,2,-48],[0,2,0],[0,2,-48],36],
    wide:[[-1.3,3.61,0],[1,3,-52],[.3,3.44,-.91],[2,2.87,-52],29],
  };
  if(!Object.hasOwn(views,view))throw Error("Unknown view");
  const [eye,a,end,b,lens]=views[view];
  const film=await createProduction(scene);
  const cut={version:1,revision:film.revision,fps:12,shots:[{
    id:"tide-pools",frames:24,clip:"swell",inMs:0,outMs:2000,
    keys:[dolly(scene,eye,a,0,lens),dolly(scene,end,b,23,lens)],
  }]};
  film.compile(cut);
  const world={sunYaw:-111,sunPitch:13.7,power:1.65,turbidity:3.7,sky:.75,haze:.0034,
    clouds:.28,...wetSurfaceOptics(scene)};
  world.absorption["glacial-water"]=[.31,.14,.12];
  if(options.abrasion){
    for(const id of ["basalt","brine","wet-gneiss","shale","granite"]){
      if(!world.relief[id])continue;
      const w=options.abrasion;
      world.relief[id]={scale:.005-.002*w,cycles:Math.round(28+45*w),seed:863+id.length,tiles:[1.34,1.79]};
      world.roughnessMap[id]={strength:.36+.26*w,cycles:38,seed:731+id.length};
      world.pigment[id]={strength:.49*w,cycles:97,seed:430+id.length};
    }
  }
  if(options.tideDetail){
    const t=options.tideDetail;
    world.absorption["glacial-water"]=[.31+.16*t,.14-.055*t,.12-.012*t];
    world.relief["glacial-water"].scale*=1-.68*t;
  }
  return {scene,cut,world:daylight(world,options)};
}
