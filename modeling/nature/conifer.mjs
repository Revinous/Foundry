// Procedural branchlets. Distances are fractions of tree height. Axes are
// sampled along actual parent segments to keep forks attached in all views.
const {cos,sin,PI,hypot,min,max,floor}=Math;
const tau=2*PI;
const mix=(p,q,t)=>p.map((v,i)=>v+(q[i]-v)*t);
const radial=([x,y,z],a,l,h)=>[x+l*cos(a),y+h,z+l*sin(a)];
const add=(p,n,s)=>p.map((v,i)=>v+n[i]*s);

export function conifer({stream,seed,id,type,variant,level,strength,wood,leaves,light,point,
    rule,snag,canopy,core,growth,phase}){
  const near=level==="near";
  const leader=stream(seed,id+".bole");
  const ringCount=near?32:8;
  // A fluted, tapering root collar. Every raised lobe shares the stem rings
  // and disappears smoothly below ground. No projecting single-sided fins.
  let last;
  for(const t of near?[-.08,-.025,-.009,.002,.014,.032,.06,.11,.18,.28,.4,.53,.66,.8,.9,1]:
    [-.08,0,.05,.28,.53,.8,1]){
    const ring=[];
    for(let k=0;k<ringCount;k++){
      const angle=tau*k/ringCount;
      const furrow=(.5+.5*cos(7*angle+.87*sin(3*angle+phase)+phase+t*8))**2;
      const root=Math.exp(-max(0,t)*44)*(.003+.017*furrow);
      const bark=.053*sin(angle*13+phase+2*t)+.034*sin(5*angle+5*t+.8);
      const r=(.0008+.014*(1-t)**1.25+root)*(1+bark+leader()*.022);
      ring.push(point(wood,radial(core(t),angle,r,0),min(k,ringCount-k)*2/ringCount,t*2));
    }
    if(last)for(let i=0;i<ringCount;i++){
      const j=(i+1)%ringCount;
      wood.indices.push(last[i],ring[i],last[j],last[j],ring[i],ring[j]);
    }
    last=ring;
  }
  // The intermediate tier groups adjacent shoots by their crown footprint.
  // Keep the close tier identical. Each intermediate branch has one tapered
  // wood segment and four broader groups instead of seven individual shoots.
  const tiers=near?23:12, arms=near?7:5;
  const first=.085+strength*(.055+.14*leader());
  const crop=1-(.083+.084*leader())*strength;
  for(let i=0;i<tiers;i++)for(let j=0;j<arms;j++){
    const rank=i+"."+j,form=stream(seed,id+".limb."+rank);
    const t=first+(.988-first)*(i+form()*.72)/tiers;
    const a=i*2.399+(j+.59*form())*tau/arms;
    const branch=growth?.branch(t,a,rank);
    const length=crop*rule.width*(1.027-t)**.62*(.67+.62*form())*(branch?.radius??1)*
      (1+.12*sin(a+phase)+.073*sin(31*t+phase));
    // Crown recession and lower limb dieback leave daylight under older trees.
    const broken=snag||branch?.breakage||form()<strength*(.017+.29*Math.exp(-6*(t-first)));
    const reach=broken?length*(.17+.48*form()):length;
    const bow=(form()-.5)*.47;
    const sag=rule.drop*(1-t)+.32*(.62-form())-(branch?.sag??0);
    const anchor=core(t);
    const segments=near?5:1;
    const line=Array.from({length:segments+1},(_,k)=>{
      const f=k/segments;
      return radial(anchor,a+bow*f,reach*f,reach*f*(.07+.19*t-sag+.21*f-.19*sin(PI*f)));
    });
    // Tapered wood sweep orthogonal to the azimuth of each primary limb.
    const sides=near?5:3;
    let prev;
    for(const [k,p] of line.entries()){
      const f=k/segments,r=(.00039+length*.013)*(1-.88*f);
      const ring=[];
      for(let l=0;l<sides;l++){
        const angle=tau*l/sides;
        ring.push(point(wood,radial(p,a+bow*f+PI/2,r*cos(angle),r*sin(angle)),l/sides,f));
      }
      if(prev)for(let l=0;l<sides;l++){
        const n=(l+1)%sides;
        wood.indices.push(prev[l],ring[l],prev[n],prev[n],ring[l],ring[n]);
      }
      prev=ring;
    }
    if(broken)continue;
    const count=near?15:4;
    for(let k=0;k<count;k++){
      const shoot=stream(seed,id+".shoot."+rank+"."+k);
      const f=k===count-1?1:.07+.87*(k+.7*shoot())/count;
      const index=min(segments-1,floor(f*segments));
      const origin=mix(line[index],line[index+1],f*segments-index);
      const bearing=a+bow*f+(k===count-1?0:(k%2?1:-1)*(.54+.79*shoot()));
      const span=length*(.46-.24*f)*(.63+.66*shoot())*(near?1.27:1.83);
      const drop=span*(.29*t-rule.drop-.59*shoot());
      const end=radial(origin,bearing,span,drop);
      const mat=shoot()<.13+.34*t?light:leaves;
      const across=[-sin(bearing),0,cos(bearing)];
      const lift=[-cos(bearing)*drop,span,-sin(bearing)*drop].map(v=>v/hypot(drop,span));
      // Each pinna group and the two adjacent groups share a narrow rachis.
      // The irregular outer boundary has distinct tips at different depths.
      const teeth=near?9+floor(shoot()*5):2;
      const width=span*(near?.256+.112*canopy:.58+.19*canopy);
      let root=point(mat,origin,.5,0);
      for(let n=0;n<teeth;n++){
        const u=n/teeth,v=(n+1)/teeth;
        const axis=mix(origin,end,u),down=.1*span;
        const dest=add(mix(origin,end,v),lift,-down*sin(PI*v));
        const tip=point(mat,dest,.5,v);
        for(const side of [-1,1]){
          const size=width*(.54+.66*shoot())*(1-.73*u);
          const along=min(1.13,u+(.11+.29*shoot())*(1-.68*u));
          const lateral=add(mix(axis,end,(along-u)/(1-u)),across,size*side);
          const offset=size*(.69-1.38*shoot())-down*sin(PI*along);
          const tooth=point(mat,add(lateral,lift,offset),side<0?0:1,along);
          if(side===-1)mat.indices.push(root,tip,tooth);
          else mat.indices.push(tooth,tip,root);
        }
        root=tip;
      }
    }
  }
}
