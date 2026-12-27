// Head-local gust response for free temple locks. One bending mode per
// swept guide. Evaluate at a fixed step so frame rate does not change
// inertia. Use a clamped root, increasing tip compliance and a rest spring.
// This small-displacement model has no collision or self-contact solver.
export function bendLocks(mesh,wind){
  if(!Number.isFinite(wind)||Math.abs(wind)>1)throw Error("Invalid gust");
  const p=mesh.positions, stride=24*4*3;
  if(p.length%stride)throw Error("Expected temple lock sweeps");
  const locks=Array.from({length:p.length/stride},(_,k)=>{
    const i=k*stride,j=i+stride-12;
    const size=Math.hypot(...[0,1,2].map(d=>p[j+d]-p[i+d]));
    const length=Math.max(.008,Math.min(.085,size));
    return {x:0,v:0,omega:Math.min(34,15*Math.sqrt(.046/length)),length,
      gain:.8+.2*Math.sin(.87*k+110*p[i]),phase:k*.73+18*p[i]};
  });
  let step=0;
  return (positions,ms)=>{
    const end=Math.round(Math.min(2000,ms)*.12);
    if(end<step)throw Error("Expected increasing gust samples");
    for(;step<end;step++){
      const t=step/120;
      // Air speed rises and falls. Displacement persists after the gust.
      const pulse=t<1.04?Math.sin(Math.PI*t/1.04)**2:0;
      for(const lock of locks){
        const {omega,phase,gain,length}=lock;
        const rest=wind*pulse*length*.21*gain*(1+.22*Math.sin(13*t+phase));
        lock.v+=((rest-lock.x)*omega*omega-1.14*omega*lock.v)/120;
        lock.x+=lock.v/120;
      }
    }
    locks.forEach(({x,length},k)=>{
      for(let row=1;row<24;row++){
        const u=row/23,dx=x*u*u*(1.5-.5*u);
        const rise=.5*dx*dx/length;
        for(let d=0;d<4;d++){
          const j=stride*k+(row*4+d)*3;
          positions[j]=Math.round((positions[j]+dx)*1e7)/1e7;
          positions[j+1]=Math.round((positions[j+1]+rise)*1e7)/1e7;
        }
      }
    });
    return positions;
  };
}
