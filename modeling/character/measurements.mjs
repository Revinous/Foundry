// Sparse frontal measurements (mm) and profile angle (degrees). El Minawi
// et al., Table 3, https://pmc.ncbi.nlm.nih.gov/articles/PMC9116947/.
// One optional cohort prior. It is never a default target or a quality test.
export const reference=Object.freeze({enEn:31.91,exEx:89.74,chCh:44.99,
  goGo:103.94,alAl:39.07,nasofrontal:144.34});
const limits={enEn:[26,40],exEx:[77,104],chCh:[37,56],goGo:[77,129],alAl:[26,51],nasofrontal:[133,153]};
export function checkReference(data){
  if(!data||typeof data!=="object"||Array.isArray(data)||Object.keys(data).length!==6||
     !Object.entries(limits).every(([k,[a,b]])=>Object.hasOwn(data,k)&&Number.isFinite(data[k])&&data[k]>=a&&data[k]<=b)
     ||data.exEx-data.enEn<48||data.exEx-data.enEn>68)
    throw Error("Unsupported neutral face measurements (mm and degrees)");
}

// Solve bilateral canthus positions using a common optical centre and a
// common half-width. Regularize in control space to retain the identity.
// Limit displacement near the moving globe and at the jaw/ear attachments.
// The input remains the master. Never reapply the fitted dimensions on save.
export function reconstruct(source){
  const weight=source.referenceFit;
  if(!weight)return source;
  const r=source.referenceMm??reference;
  checkReference(r);
  const adjust=(start,goal,limit)=>start+weight*Math.max(-limit,Math.min(limit,goal-start));
  const aperture=12.92-.52*source.portraitAnatomy;
  return {...source,
    eyeOffset:adjust(source.eyeOffset,(r.exEx+r.enEn)/4,1.35),
    fittedRim:Math.min(14.22,adjust(aperture,(r.exEx-r.enEn)/4,1.8)),
    mouthWidth:adjust(source.mouthWidth,r.chCh,source.referenceMm?3.7:1.45),
    // The alar crease and jaw rings are soft proxies. These two widths are
    // fitting inputs, never reported as measured output landmarks.
    noseWidth:adjust(source.noseWidth,r.alAl/33.4,source.referenceMm?.125:.06),
    jawWidth:adjust(source.jawWidth,r.goGo/2,2.8)};
}

// Fit the angle at the nasal root between the glabella and tip on the
// actual midsagittal curve. Keep both end points fixed. The basis and its
// first derivative vanish at both ends, including at the animated brow.
export function profileDisplacement(c,depth){
  if(!c.referenceFit)return 0;
  const target=(c.referenceMm??reference).nasofrontal*Math.PI/180;
  const low=depth(-33),high=depth(17),mid=depth(5);
  let a=-4,b=6;
  for(let i=0;i<24;i++){
    const t=(a+b)/2;
    const angle=Math.atan2(12,high-mid+t)+Math.atan2(38,low-mid+t);
    if(angle>target)a=t;else b=t;
  }
  return -c.referenceFit*(a+b)*.5;
}

// Jensen et al., Table 5, https://graphics.stanford.edu/papers/bssrdf/bssrdf.pdf
// Reduced scattering and absorption, inverse millimetres, RGB.
export const skinSamples=Object.freeze({
  Skin1:Object.freeze([.74,.88,1.01,.032,.17,.48]),
  Skin2:Object.freeze([1.09,1.59,1.79,.013,.070,.145])
});

// Trichoscopy in Healthy Adult Egyptian Females, Table 1.
// https://pmc.ncbi.nlm.nih.gov/articles/PMC9672870/
// Regional density per cm², average diameter µm, proportions by shaft
// diameter (<=30 and 30–50 µm), single and paired follicular units.
const frontal=[189.5,62.7,.0756,.21,.2175,.4075];
const temporal=[154,59.8,.088,.238,.226,.438];
const occipital=[180,60.9,.061,.248,.159,.4085];
export function follicle([x,y,z],random){
  const side=Math.min(1,Math.max(0,(Math.abs(x)-.037)/.028))*Math.min(1,Math.max(0,(.104-y)/.038));
  const rear=Math.max(0,Math.min(1,(.012-z)/.062));
  const [density,diameter,thin,mid,one,two]=frontal.map((v,i)=>
    (1-side)*(v*(1-rear)+rear*occipital[i])+side*temporal[i]);
  // Split the reported 3+ group between triples and quadruples. Select
  // a second nearby unit with probability proportional to local density.
  const size=()=>{const p=random();return p<one?1:p<one+two?2:random()<.84?3:4;};
  const count=size(),extra=random()<.48*density/189.5?size():0;
  const thick=(diameter-26*thin-41*mid)/(1-thin-mid);
  return {count,extra,density,radius(){
    const p=random();
    const um=p<thin?24+4*random():p<thin+mid?33+16*random():thick+26*(random()-.5);
    return um*.0000005;
  }};
}

// Optional measured samples, registered to the neutral head-local coordinate
// system. Never read files, photographs or untrusted code from a recipe.
// Each cheek, forehead, chin or nasal sample is [x,y,z] in millimetres.
const ranges={forehead:[-32,32,24,43],leftCheek:[-48,-23,-40,-19],
  rightCheek:[23,48,-40,-19],chin:[-11,11,-89,-78],ridge:[-3,3,-20,-8]};
export function checkDepth(data){
  if(!data||typeof data!=="object"||Array.isArray(data)||!Object.keys(data).length)
    throw Error("Expected registered face depth samples");
  for(const [name,value] of Object.entries(data)){
    if(!Object.hasOwn(ranges,name)||!Array.isArray(value)||value.length!==3||
       ![0,1,2].every(k=>Number.isFinite(value[k])))throw Error("Invalid depth correspondence");
    const [a,b,d,e]=ranges[name], [x,y,z]=value;
    if(x<a||x>b||y<d||y>e||z<22||z>120)throw Error("Misregistered depth landmark");
  }
}
export function fitDepth(c,z){
  if(!c.depthMm||!c.referenceFit)return null;
  const anchors=Object.entries(c.depthMm).map(([name,[x,y,measured]])=>{
    const radius=name==="ridge"?9:name==="forehead"?23:18;
    const delta=measured-z(x,y);
    if(!Number.isFinite(delta)||Math.abs(delta)>4)throw Error("Check neutral head registration");
    return {x,y,radius,shift:c.referenceFit*delta};
  });
  // Disjoint compact kernels reach the measured depth at their centres.
  // Slope and curvature decay at the boundary, away from the joint pivots.
  return (x,y)=>{
    let change=0;
    for(const a of anchors){
      const r2=((x-a.x)**2+(y-a.y)**2)/a.radius**2;
      if(r2<1)change+=a.shift*(1-r2)**3;
    }
    return change;
  };
}
