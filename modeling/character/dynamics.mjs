// Head space, metres and seconds. Each strand has its own simulated chain.
// Render knots follow the simulated displacements, preserving finer curls.
import {Quaternion,Vector3} from "three";
const hz=100, dt=1/hz;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const distance=(p,i,j)=>Math.hypot(p[i]-p[j],p[i+1]-p[j+1],p[i+2]-p[j+2]);

// Conservative collision volumes for the two portrait crania, ears, bun,
// neck and upper garment. An embedded follicle may not sink any deeper.
const body=[[0,.014,-.009,.071,.101,.088],
  [-.069,-.009,0,.010,.028,.011],[.069,-.009,0,.010,.028,.011],
  [0,-.116,-.014,.043,.068,.045],[0,-.203,-.017,.165,.052,.084]];
export function strandSolver(groups,settings,head=[]){
  const {wind,strength,knot}=settings;
  if(!Number.isFinite(strength)||strength<=0||strength>1||!Number.isFinite(wind)||Math.abs(wind)>1)
    throw Error("Invalid hair dynamics");
  const solids=knot?[...body,[-.019,.109,-.059,.048,.035,.045]]:body;
  const roots=[],points=[],chains=[],lengths=[],soft=[],radius=[],owner=[];
  for(const [id,lines] of Object.entries(groups))for(const line of lines){
    const n=Math.min(7,line.length-1),first=points.length/3;
    const loose=id==="tendril"||id==="tendrilLight";
    const tied=knot&&!loose&&line.at(-1)[1]>.092;
    const phase=382*line[0][0]+514*line[0][1]+149*line[0][2];
    const ids=Array.from({length:n+1},(_,j)=>Math.round(j*(line.length-1)/n));
    let span=0;
    for(const [j,k] of ids.entries()){
      const p=line[k],i=points.length;
      points.push(p[0],p[1],p[2]);
      const len=j?distance(points,i,i-3):0;
      lengths.push(len);span+=len;
      radius.push(p[3]);owner.push(chains.length);
      roots.push(!j||tied&&j===n);
    }
    for(let j=0;j<=n;j++){
      const u=j/n;
      soft.push((loose?1:tied?.28:.68)*clamp(span/.046,.06,1)*
        (tied?Math.sin(Math.PI*u):Math.sqrt(u))*(.85+.15*Math.cos(phase+.7*u)));
    }
    chains.push({id,line,first,n,ids});
  }
  const rest=Float64Array.from(points),p=rest.slice(),old=rest.slice(),prev=rest.slice();
  const contact=new Int32Array(1<<17);
  let tick=0;
  function attitude(t){
    if(!head.length)return new Quaternion();
    const k=head.findIndex(key=>key.timeMs>=t);
    if(k<=0)return new Quaternion().fromArray(head[k===0?0:head.length-1].value);
    const a=head[k-1],b=head[k];
    return new Quaternion().fromArray(a.value).slerp(new Quaternion().fromArray(b.value),
      (t-a.timeMs)/(b.timeMs-a.timeMs));
  }
  function project(i,s){
    for(const solid of solids){
      const x=(p[i]-solid[0])/solid[3],y=(p[i+1]-solid[1])/solid[4],z=(p[i+2]-solid[2])/solid[5];
      const sq=x*x+y*y+z*z;
      if(sq>=1.05||sq<1e-16)continue;
      const limit=Math.min(1+radius[s]/solid[3],Math.sqrt(
        ((rest[i]-solid[0])/solid[3])**2+((rest[i+1]-solid[1])/solid[4])**2+
        ((rest[i+2]-solid[2])/solid[5])**2));
      const amount=limit/Math.sqrt(sq)-1;
      if(amount>0){
        p[i]+=amount*x*solid[3];p[i+1]+=amount*y*solid[4];p[i+2]+=amount*z*solid[5];
      }
    }
  }
  function separate(){
    // One nearby representative per cell bounds the cost even in a knot.
    // Alternate grid alignment each step. This is sampled contact.
    contact.fill(0);
    const shift=(tick%3)/3;
    for(let s=0,i=0;s<roots.length;s++,i+=3){
      const key=(Math.imul(Math.floor(1900*p[i]+shift),73856093)^
        Math.imul(Math.floor(1900*p[i+1]+shift),19349663)^
        Math.imul(Math.floor(1900*p[i+2]+shift),83492791))&(contact.length-1);
      const other=contact[key]-1;
      contact[key]=s+1;
      if(other<0||owner[other]===owner[s]||roots[s]&&roots[other])continue;
      const j=3*other, gap=Math.max(.00016,radius[s]+radius[other]),d=distance(p,i,j);
      if(d>=gap)continue;
      for(let k=0;k<3;k++){
        const push=(gap-d)*(d>1e-10?(p[i+k]-p[j+k])/d:+(k===0));
        if(!roots[s])p[i+k]+=push*(roots[other]?1:.5);
        if(!roots[other])p[j+k]-=push*(roots[s]?1:.5);
      }
    }
  }
  function advance(){
    prev.set(p);
    const t=tick*dt, q=attitude(t*1000).invert();
    const gravity=new Vector3(0,-9.81,0).applyQuaternion(q);
    const pulse=t<1.04?Math.sin(Math.PI*t/1.04)**2:0;
    // Local angular displacement, resolving quaternion sign changes to
    // the shortest arc. A nod and a roll impart lag as well as a turn.
    const velocity=q.clone().multiply(attitude((tick+1)*dt*1000));
    const spin=18000*(velocity.w<0?-1:1);
    const ax=clamp(velocity.x*spin,-14,14),ay=clamp(velocity.y*spin,-14,14),az=clamp(velocity.z*spin,-14,14);
    const air=wind*pulse*(18+4*Math.sin(16*t));
    for(let s=0,i=0;s<roots.length;s++,i+=3){
      if(roots[s])continue;
      const amount=soft[s]*strength;
      const drag=air*(.88+.12*Math.cos(41*rest[i+1]+13*t));
      const spring=.28-.235*amount;
      const rx=rest[i]*7,ry=rest[i+1]*7,rz=rest[i+2]*7;
      for(let axis=0;axis<3;axis++){
        const j=i+axis,x=p[j];
        const accel=axis===0?gravity.x+drag-ay*rz+az*ry:
          axis===1?gravity.y-az*rx+ax*rz:gravity.z+.22*drag-ax*ry+ay*rx;
        const bend=s<roots.length-1&&owner[s+1]===owner[s]?
          (p[j-3]-rest[j-3]+p[j+3]-rest[j+3])*.5-(x-rest[j]):0;
        p[j]=x+.84*(x-old[j])+accel*dt*dt*amount+spring*(rest[j]-x)+.15*bend;
        old[j]=x;
      }
    }
    for(let iteration=0;iteration<4;iteration++){
      if(iteration===2)separate();
      for(let k=1;k<roots.length;k++){
        const s=iteration%2?roots.length-k:k;
        if(owner[s]!==owner[s-1]||roots[s]&&roots[s-1])continue;
        const i=3*s,j=i-3,d=distance(p,i,j);
        if(d<1e-10)continue;
        const weight=(1-lengths[s]/d)/(roots[s]||roots[s-1]?1:2);
        for(let a=0;a<3;a++){
          const adjust=weight*(p[i+a]-p[j+a]);
          if(!roots[s])p[i+a]-=adjust;
          if(!roots[s-1])p[j+a]+=adjust;
        }
      }
      if(iteration===3)for(let s=0;s<roots.length;s++)if(!roots[s])project(3*s,s);
    }
    // Project free chains outward once so accumulated axial stretch does
    // not survive the symmetric passes. Keep contact as the final constraint.
    for(const {first,n} of chains){
      if(roots[first+n])continue;
      for(let s=first+1;s<=first+n;s++){
        const i=s*3, j=i-3, d=distance(p,i,j);
        if(d<1e-10)continue;
        for(let k=0;k<3;k++)p[i+k]=p[j+k]+(p[i+k]-p[j+k])*lengths[s]/d;
        project(i,s);
      }
    }
    tick++;
  }
  return ms=>{
    if(!Number.isFinite(ms)||ms<0||ms>62000)throw Error("Invalid groom time");
    const exact=ms*hz/1000, end=Math.ceil(exact);
    if(tick>end){tick=0;p.set(rest);old.set(rest);prev.set(rest);}
    while(tick<end)advance();
    const result={};
    for(const {id,line,first,ids,n} of chains){
      const moved=[];
      let j=1;
      for(let i=0;i<line.length;i++){
        if(i>ids[j]&&j<n)j++;
        const frac=(i-ids[j-1])/(ids[j]-ids[j-1]),point=line[i].slice();
        for(let a=0;a<3;a++){
          const k=(first+j)*3+a;
          const delta=l=>p[l]+(prev[l]-p[l])*(end-exact)-rest[l];
          point[a]+=(1-frac)*delta(k-3)+frac*delta(k);
        }
        moved.push(point);
      }
      (result[id]??=[]).push(moved);
    }
    return result;
  };
}
