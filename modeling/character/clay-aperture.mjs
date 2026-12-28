import {areasSafe,withNormals} from "./dense-fit.mjs";
import {inspectContact} from "./clay-contact.mjs";
const smooth=x=>(x=Math.min(1,Math.max(0,x)),x*x*(3-2*x));
// Rotate the surrounding tissue around each globe. Keeping the radius
// invariant preserves closed rim contact while changing aperture curvature.
export function shapeAperture(base,{arch=.037,tilt=.032,lower=.022,asymmetry=.14,relax=.054}={}){
  if(base.aperture||![arch,tilt,lower,asymmetry,relax].every(v=>Number.isFinite(v)&&Math.abs(v)<=.2))
    throw Error("Invalid aperture direction");
  const before=inspectContact(base);
  const candidate=structuredClone(base),face=candidate.scene.meshes[0],p=face.positions.slice();
  for(const center of Object.values(base.landmarks)){
    const [cx,cy,cz]=center,sign=Math.sign(cx),r=.245*base.recipe.eyeSpacing;
    for(let i=0;i<p.length;i+=3){
      const x=sign*(p[i]-cx)/r,y=(p[i+1]-cy)/r,z=(p[i+2]-cz)/r;
      const w=smooth((1.48-Math.abs(x))/.64)*smooth((1.21-Math.abs(y))/.83)*smooth((z-.18)/.51);
      if(!w)continue;
      const upper=smooth((y+.14)/.3);
      const theta=w*(relax*(.26-1.12*upper)*(1-smooth((Math.abs(x)-.32)/.49))+tilt*x+upper*arch*(1+sign*asymmetry)*Math.cos(3.8*(x+.07))-
        (1-upper)*lower*Math.cos(4.1*(x-.06)));
      p[i+1]=cy+r*(y*Math.cos(theta)+z*Math.sin(theta));
      p[i+2]=cz+r*(z*Math.cos(theta)-y*Math.sin(theta));
    }
  }
  if(!areasSafe(face.positions,p,face.indices))throw Error("Unstable aperture");
  candidate.scene.meshes[0]=withNormals(face,p);
  const after=inspectContact(candidate);
  if(after.lids.some((m,i)=>m.rmsMm>before.lids[i].rmsMm+.015)||
     JSON.stringify(after.lips)!==JSON.stringify(before.lips))throw Error("Aperture contact failed");
  candidate.aperture={arch,tilt,lower,asymmetry,relax,before,after};
  delete candidate.contact;delete candidate.denseFit;
  return candidate;
}


// Depth handles on the registered mouth loop. Both lips receive the
// same translation at contact. Profile is an estimate from a single view.
export function shapeLowerFace(base,{upperMm=2.8,lowerMm=1.6,chinMm=3.2}={}){
  if(!base.aperture||base.localVisibility||base.profileEdit||
    ![upperMm,lowerMm,chinMm].every(x=>Number.isFinite(x)&&Math.abs(x)<=5))throw Error("Invalid profile edit");
  const before=inspectContact(base),candidate=structuredClone(base);
  const face=candidate.scene.meshes[0],p=face.positions.slice();
  const [cx,cy,cz]=p.slice(553*3,553*3+3);
  for(let i=0;i<p.length;i+=3){
    const x=Math.abs(p[i]-cx)*1000,y=(p[i+1]-cy)*1000,z=(p[i+2]-cz)*1000;
    const lip=smooth((32-x)/23)*smooth((y+18)/12)*smooth((23-y)/15);
    const chin=smooth((38-x)/27)*smooth((-y-10)/19)*smooth((y+57)/21);
    p[i+2]+=.001*smooth((z+34)/19)*(chin*chinMm-lip*(lowerMm+(upperMm-lowerMm)*smooth((y+4)/10)));
  }
  if(!areasSafe(face.positions,p,face.indices))throw Error("Unstable profile");
  candidate.scene.meshes[0]=withNormals(face,p);
  const after=inspectContact(candidate);
  if(after.lips.minMm<0||after.lips.rmsMm>before.lips.rmsMm+.01||
    after.lips.samples!==before.lips.samples||JSON.stringify(after.lids)!==JSON.stringify(before.lids))
    throw Error("Profile contact failed");
  candidate.profileEdit={upperMm,lowerMm,chinMm,before,after};
  return candidate;
}

// Millimetre relief strokes on the registered level-one auricle. Taper
// through the whole pinna together to avoid separating its two surfaces.
export function sculptEars(base,{fold=1,lobe=1}={}){
  if(!base.profileEdit||base.earEdit||base.localVisibility||
    ![fold,lobe].every(x=>Number.isFinite(x)&&x>=0&&x<=1.25))
    throw Error("Invalid ear edit");
  const candidate=structuredClone(base),face=candidate.scene.meshes[0],p=face.positions.slice();
  const bell=x=>Math.exp(-x*x);
  for(let i=0;i<p.length;i+=3){
    const x=Math.abs(p[i])*1000,y=p[i+1]*1000,z=p[i+2]*1000;
    const w=smooth((x-66)/12)*smooth((z+37)/9)*smooth((12-z)/9)*smooth((10-y)/9)*smooth((y+67)/10);
    if(!w)continue;
    const sign=Math.sign(p[i]),d=(y+21)/16;
    const antihelix=bell((z+17.4-4*d*d)/2.8)*bell((y+21)/15);
    const fork=bell((z+14.5+.65*(y+14))/2.1)*bell((y+12)/6);
    const scapha=bell((z+22-5*d*d)/2.4)*bell((y+16)/14);
    const tragus=bell((z+1.8)/3.3)*bell((y+26)/4.8);
    const bowl=bell((z+10)/6)*bell((y+26)/7);
    const pad=smooth((-y-32)/21);
    p[i]+=sign*w*.001*(fold*(1.92*antihelix+1.65*fork-1.52*scapha+2.25*tragus-1.43*bowl)-lobe*pad*2);
    p[i+1]+=w*.001*(lobe*pad*(1.5+.017*(z+8)**2)+fold*.63*bell((y+3)/6)*sign);
    p[i+2]+=w*.001*(lobe*pad*(-1.7-.16*(z+8))-fold*1.55*tragus);
  }
  if(!areasSafe(face.positions,p,face.indices))throw Error("Unstable ear geometry");
  candidate.scene.meshes[0]=withNormals(face,p);
  candidate.earEdit={fold,lobe};
  return candidate;
}
// Rest-space philtral columns, chin pad and fold relief. Each depth
// stroke tapers to zero before contact, so the lip seal stays editable.
export function shapeExpressionPlanes(base,{philtrumMm=.64,creaseMm=.52,chinFoldMm=.55}={}){
  if(!base.profileEdit||base.localVisibility||base.planes||
    ![philtrumMm,creaseMm,chinFoldMm].every(x=>Number.isFinite(x)&&x>=0&&x<=1))
    throw Error("Invalid plane correction");
  const next=structuredClone(base),face=next.scene.meshes[0],p=face.positions.slice();
  const bell=t=>Math.exp(-t*t);
  for(let i=0;i<p.length;i+=3){
    const x=Math.abs(p[i])*1000,y=p[i+1]*1000,z=p[i+2]*1000;
    if(z<69||y> -39||y< -99||x>43)continue;
    const front=smooth((z-69)/15);
    const col=bell((x-4.7+.11*(y+53))/2.4)-.69*bell(x/2.6);
    const phil=col*bell((y+54)/7)*smooth((-y-43)/5)*smooth((y+63)/3);
    const line=18.1-.38*(y+45)-.005*(y+45)**2;
    const cheek=(.44*bell((x-line-3.9)/4.3)-bell((x-line)/1.9))*
      bell((y+53)/12)*smooth((y+65)/4)*smooth((-y-39)/5);
    const hollow=bell((y+82+.008*x*x)/3.4)*bell(x/12)*smooth((-y-76)/4);
    p[i+2]+=.001*front*(philtrumMm*phil+creaseMm*cheek-chinFoldMm*hollow);
  }
  if(!areasSafe(face.positions,p,face.indices))throw Error("Invalid plane topology");
  next.scene.meshes[0]=withNormals(face,p);
  if(JSON.stringify(inspectContact(next))!==JSON.stringify(inspectContact(base)))throw Error("Plane contact changed");
  next.planes={philtrumMm,creaseMm,chinFoldMm};
  return next;
}

// Signed local depth handles in the canonical eye-centered frame. These
// represent estimated support, not recovered bone depth or fat measurements.
// Compact kernels leave the lids, lips, jaw seam and ear attachment fixed.
export function shapeSupport(base,options={}){
  if(!base.planes||base.support||base.localVisibility||!options||
    Object.keys(options).some(key=>!["cheekMm","templeMm","alarMm"].includes(key)))
    throw Error("Invalid support stage");
  const {cheekMm=0,templeMm=0,alarMm=0}=options;
  if(![cheekMm,templeMm,alarMm].every(x=>Number.isFinite(x)&&Math.abs(x)<=2))
    throw Error("Invalid support displacement");
  const next=structuredClone(base);
  if(!cheekMm&&!templeMm&&!alarMm)return next;
  const before=inspectContact(base),face=next.scene.meshes[0],p=face.positions.slice();
  const unit=base.recipe.eyeSpacing/.063;
  if(!Number.isFinite(unit)||unit<=0)throw Error("Unknown support scale");
  const kernel=(u,v)=>Math.max(0,1-u*u-v*v)**2;
  let peakMm=0,changed=0;
  for(let i=0;i<p.length;i+=3){
    const x=Math.abs(p[i])*1000/unit,y=p[i+1]*1000/unit,z=p[i+2]*1000/unit;
    const cheek=kernel((x-41+.18*(y+34))/25,(y+34)/19)*smooth((z-27)/26);
    const temple=kernel((x-61)/11,(y-13)/22)*smooth((z-5)/23);
    const alar=kernel((x-15)/10,(y+39)/11)*smooth((z-70)/17);
    const dz=cheekMm*cheek+templeMm*temple+alarMm*alar;
    if(!dz)continue;
    changed++;peakMm=Math.max(peakMm,Math.abs(dz));
    p[i+2]+=.001*dz;
  }
  if(!changed||!areasSafe(face.positions,p,face.indices))throw Error("Unstable support");
  next.scene.meshes[0]=withNormals(face,p);
  if(JSON.stringify(inspectContact(next))!==JSON.stringify(before))throw Error("Support changed contact");
  next.support={cheekMm,templeMm,alarMm,changed,peakMm,basis:"estimated"};
  return next;
}

// Regional soft-tissue support over the existing registered, eye-centred cage.
// These are artistic offsets in a canonical frame. The hidden surface is an
// estimate. Keep vertex correspondence and move both sides of the ear together.
export function shapeTissue(base,options={}){
  if(!base.planes||!base.earEdit||base.tissue||base.localVisibility||
     !options||Object.getPrototypeOf(options)!==Object.prototype||
     Object.keys(options).some(key=>!["ear","cheek","nose"].includes(key)))
    throw Error("Invalid tissue stage");
  const {ear=1,cheek=1,nose=1}=options;
  if(![ear,cheek,nose].every(v=>Number.isFinite(v)&&v>=0&&v<=1.5))
    throw Error("Invalid tissue controls");
  const unit=base.recipe.eyeSpacing/63;
  if(!Number.isFinite(unit)||unit<=0||base.scene.units!=="m"||base.scene.up!=="Y")
    throw Error("Unknown tissue frame");
  const next=structuredClone(base);
  if(!ear&&!cheek&&!nose)return next;
  const before=inspectContact(base),face=next.scene.meshes[0],p=face.positions.slice();
  const bell=t=>Math.exp(-t*t);
  // Locate the dependent part of each lobule separately. A sharp corner at
  // the jaw attachment comes from the flat underside of the coarse cage.
  const poles=[-1,1].map(side=>{
    let bottom=Infinity;
    const pts=[];
    for(let i=0;i<p.length;i+=3){
      const x=side*p[i]/unit,y=p[i+1]/unit,z=p[i+2]/unit;
      if(x<70||x>96||y< -65||y> -35||z< -24||z>1)continue;
      bottom=Math.min(bottom,y);
      pts.push([x,y,z]);
    }
    if(ear&&(!Number.isFinite(bottom)||pts.length<10))throw Error("Unregistered lobule");
    const cloud=pts.filter(q=>q[1]<bottom+2.5);
    const mean=k=>cloud.reduce((s,q)=>s+q[k],0)/cloud.length;
    return {x:mean(0),y:bottom,z:mean(2)};
  });
  let changed=0,peakMm=0;
  for(let i=0;i<p.length;i+=3){
    const sign=Math.sign(p[i]),x=Math.abs(p[i])/unit,y=p[i+1]/unit,z=p[i+2]/unit;
    let dx=0,dy=0,dz=0;
    if(ear&&x>65&&y<4&&y> -70&&z> -35&&z<6){
      const pole=poles[sign>0?1:0];
      const lobe=smooth((x-65)/6)*smooth((6-z)/7)*smooth((z+24)/8)*
        smooth((pole.y+18-y)/14)*smooth((y-pole.y+10)/9);
      const u=x-pole.x,v=z-pole.z;
      const pad=bell((u-.6)/6.9)*bell((v+.5)/7.6);
      dy+=ear*lobe*(.77-3.31*pad);
      dx+=ear*lobe*(.68*bell((y-pole.y-5)/4.3)-.26*pad);
      dz-=ear*lobe*pad*.83;
      // Curved ridge and fossa follow the antihelix to the lower notch.
      const support=smooth((x-68)/12)*smooth((4-y)/8)*smooth((y+47)/9)*
        smooth((3-z)/5)*smooth((z+35)/5);
      const center=-19+.012*(y+22)**2;
      const ridge=bell((z-center)/2.7)*bell((y+22)/15);
      const hollow=bell((z-center+4)/2.1)*bell((y+20)/12);
      const fork=bell((z+12+.42*(y+12))/2.1)*bell((y+11)/5.6);
      const notch=bell((z+6)/2.9)*bell((y+33)/3.2);
      const antitragus=bell((z+10.8)/3.1)*bell((y+35)/3.3);
      dx+=ear*support*(.92*ridge-.98*hollow+.87*fork-.82*notch+1.18*antitragus);
      dz+=ear*support*(.54*ridge-.37*fork);
      // A rolled helix around the antihelix. Resolve the two crura around
      // the triangular fossa and continue the root across the bowl. Move
      // the paired surfaces with one continuous field in the local frame.
      const rim=bell((z+27-.014*(y+18)**2)/2.8)*bell((y+18)/15);
      const trench=bell((z+22.5-.009*(y+18)**2)/2.1)*bell((y+20)/14);
      const fossa=bell((z+13.7+.23*(y+12))/3.1)*bell((y+12.5)/4.2);
      const lowerCrus=bell((y+17.2-.34*(z+15))/2.65)*bell((z+13)/5.6);
      const root=bell((y+20.3-.23*(z+6))/2.4)*bell((z+6.9)/5.1);
      const tragus=bell((z+3.5+.18*(y+28))/4.9)*bell((y+28)/5.8);
      const cartilage=ear*support;
      dx+=cartilage*(1.54*rim-1.19*trench-1.71*fossa+1.24*lowerCrus+
        1.73*root+2.32*tragus+.61*antitragus-.18*notch);
      dz+=cartilage*(.83*rim+.41*lowerCrus-.88*root-.47*tragus);
      dy+=cartilage*(-.53*root+.42*antitragus);
    }
    if(cheek&&x>16&&x<64&&z>39&&y< -14&&y> -61){
      const w=cheek*smooth((x-16)/10)*smooth((64-x)/11)*smooth((z-39)/30)*
        smooth((-14-y)/9)*smooth((y+61)/12);
      const malar=bell((x-39)/15)*bell((y+29-.21*(x-39))/10);
      const buccal=bell((x-34)/12)*bell((y+46)/10);
      const recess=bell((x-50)/10)*bell((y+47)/10);
      dz+=w*(1.27*malar+.54*buccal-.69*recess);
      dx+=w*(.36*malar-.31*recess);
      dy-=w*.32*buccal;
    }
    if(nose&&x<25&&z>83&&y< -14&&y> -50){
      const w=nose*smooth((-14-y)/10)*smooth((y+50)/6)*smooth((25-x)/6)*smooth((z-83)/10);
      const wing=bell((x-15.8)/3.5)*bell((y+38)/4.8);
      const sulcus=bell((x-18.7+.18*(y+37))/2.4)*bell((y+35)/6.8);
      const dome=bell((x-4.3)/3.8)*bell((y+36)/4.6);
      const bridge=bell((x-6.1)/3.8)*bell((y+24)/6.7);
      dx+=w*(.39*wing-.28*sulcus);
      dz+=w*(.48*wing-.62*sulcus+.36*dome-.21*bridge);
      dy+=w*(.21*dome-.19*wing);
    }
    if(!(dx||dy||dz))continue;
    p[i]+=sign*unit*dx;p[i+1]+=unit*dy;p[i+2]+=unit*dz;
    if(p[i]===face.positions[i]&&p[i+1]===face.positions[i+1]&&p[i+2]===face.positions[i+2])continue;
    changed++;
    peakMm=Math.max(peakMm,Math.hypot(dx,dy,dz)*unit*1000);
  }
  if(ear){
    // Relax the sharpest bends of the sculpted tragus without moving
    // isolated vertices across the gap to the opposite wall of the bowl.
    const adj=new Map();
    for(let i=0;i<face.indices.length;i+=3){
      for(let k=0;k<3;k++){
        const j=face.indices[i+k]*3;
        if(Math.abs(p[j])<.068||Math.abs(p[j+1]+.029)>.014||Math.abs(p[j+2]+.004)>.01)continue;
        if(!adj.has(j))adj.set(j,new Set());
        for(let q=1;q<=2;q++)adj.get(j).add(face.indices[i+(k+q)%3]*3);
      }
    }
    for(let step=0;step<3;step++){
      const prior=p.slice();
      for(const [i,neighbors] of adj){
        const blend=.46*Math.min(ear,1)*smooth((Math.abs(prior[i])-.068)/.005)*
          smooth((.014-Math.abs(prior[i+1]+.029))/.008)*smooth((.01-Math.abs(prior[i+2]+.004))/.006);
        for(let axis=0;axis<3;axis++){
          let sum=0;for(const j of neighbors)sum+=prior[j+axis]-prior[i+axis];
          p[i+axis]+=blend*sum/neighbors.size;
        }
      }
    }
    changed=0;peakMm=0;
    for(let i=0;i<p.length;i+=3){
      const d=Math.hypot(p[i]-face.positions[i],p[i+1]-face.positions[i+1],p[i+2]-face.positions[i+2]);
      if(d>0)changed++;
      peakMm=Math.max(peakMm,d*1000);
    }
  }
  if(!changed||!areasSafe(face.positions,p,face.indices))throw Error("Unstable tissue geometry");
  next.scene.meshes[0]=withNormals(face,p);
  if(JSON.stringify(inspectContact(next))!==JSON.stringify(before))throw Error("Tissue changed contact");
  delete next.oralLining;delete next.shelter;
  next.tissue={ear,cheek,nose,changed,peakMm,basis:"estimated"};
  return next;
}
