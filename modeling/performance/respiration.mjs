// Three independent authored displacement envelopes, added to the existing
// bust motion and knitted surface morph. Each knot is [clip fraction, mm].
// These are visual excursions, not measurements of lung volume or pressure.
const regions=["upper","lower","abdomen"];
export function checkRespiration(curves){
  if(!curves||Object.getPrototypeOf(curves)!==Object.prototype||
    Object.keys(curves).some(k=>!regions.includes(k))||!Object.keys(curves).length)
    throw Error("Invalid respiration controls");
  for(const track of Object.values(curves)){
    if(!Array.isArray(track)||track[0]?.[0]!==0||track.at(-1)?.[0]!==1)
      throw Error("Incomplete respiration cycle");
    let last=-1;
    for(const knot of track){
      if(!Array.isArray(knot)||knot.length!==2||!Array.from(knot).every(Number.isFinite)||knot[0]<=last||
        Math.abs(knot[1])>12)throw Error("Invalid respiration key");
      last=knot[0];
    }
  }
}

function sample(times,values,t){
  const hi=times.findIndex(x=>x>=t);
  if(hi<0)return values.at(-1);
  if(times[hi]===t||!hi)return values[hi];
  const w=(t-times[hi-1])/(times[hi]-times[hi-1]);
  return values[hi-1].map((x,i)=>x+w*(values[hi][i]-x));
}
const kernel=u=>Math.max(0,1-u*u)**2;

export function applyRespiration(scene,b,curves){
  const clip=scene.clips[0],duration=clip.durationMs;
  const tracks=Object.entries(curves).map(([region,keys])=>({
    region:regions.indexOf(region),times:keys.map(([u])=>u*duration),values:keys.map(([,v])=>[v])
  }));
  // Keep the fixed yoke and brooch above the first support. Garment local
  // coordinates are scaled by neckBase, so divide by k for world-space mm.
  const top=.235,bottom=(b.eyes/b.k-20)*.001;
  for(const id of ["wool","welt"]){
    const mesh=scene.meshes.find(m=>m.id===id);
    const raw=clip.meshSamples.find(s=>s.meshId===id);
    if(!mesh||!raw)throw Error("Missing respiration surface");
    const p=mesh.positions;
    const fields=[];
    for(let i=0;i<p.length;i+=3){
      const y=(-p[i+1]-top)/(bottom-top);
      if(y<=0||y>=1)continue;
      const radius=Math.hypot(p[i],p[i+2]);
      if(!radius)continue;
      const lateral=p[i]/radius,front=p[i+2]/radius;
      const weights=[kernel((y-.20)/.20),kernel((y-.45)/.25),kernel((y-.72)/.28)];
      fields.push({i,weights,x:lateral*.62,z:front*(front>=0?1:.16)});
    }
    const timesMs=[...new Set([...raw.timesMs,...tracks.flatMap(k=>k.times)])].sort((a,b)=>a-b);
    const positions=timesMs.map(t=>{
      const row=sample(raw.timesMs,raw.positions,t).slice();
      const values=tracks.map(k=>[k.region,sample(k.times,k.values,t)[0]/(1000*b.k)]);
      for(const {i,weights,x,z} of fields){
        let gain=0;
        for(const [region,v] of values)gain+=weights[region]*v;
        row[i]+=x*gain;row[i+2]+=z*gain;
      }
      return row;
    });
    Object.assign(raw,{timesMs,positions});
  }
}
