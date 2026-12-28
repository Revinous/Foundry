// Estimated intrinsic channels for one registered frontal sRGB observation.
// This is a prior, not a measurement of this individual's reflectance.
import {portraitTraits} from "../modeling/character/portrait-traits.mjs";
export {portraitTraits};

function solve4(a){
  for(let k=0;k<4;k++){
    let j=k;
    for(let i=k+1;i<4;i++)if(Math.abs(a[i][k])>Math.abs(a[j][k]))j=i;
    [a[k],a[j]]=[a[j],a[k]];
    const s=a[k][k];
    if(Math.abs(s)<1e-8)throw Error("Degenerate light estimate");
    for(let i=k;i<5;i++)a[k][i]/=s;
    for(let r=0;r<4;r++)if(r!==k){
      const q=a[r][k];
      for(let i=k;i<5;i++)a[r][i]-=q*a[k][i];
    }
  }
  return a.map(row=>row[4]);
}

// Robust first-order diffuse lighting in log-linear luminance. Fit only
// registered bare skin. Reject flat and underconstrained evidence.
export function sourceLight(samples){
  if(samples.length<32)throw Error("Insufficient skin samples");
  let fit=[0,0,0,0];
  for(let pass=0;pass<5;pass++){
    const a=Array.from({length:4},()=>Array(5).fill(0));
    for(const [x,y,z,l] of samples){
      if(![x,y,z,l].every(Number.isFinite)||l<=0||l>1||Math.abs(Math.hypot(x,y,z)-1)>.01)
        throw Error("Invalid source observation");
      const b=[1,x,y,z-1,Math.log(l)];
      const w=pass?1/(1+((b[4]-fit.reduce((s,c,i)=>s+c*b[i],0))/.18)**2):1;
      for(let i=0;i<4;i++)for(let j=0;j<5;j++)a[i][j]+=w*b[i]*b[j];
    }
    for(let i=1;i<4;i++)if(a[i][i]-a[i][0]**2/a[0][0]<.001*a[0][0])throw Error("Insufficient normal coverage");
    solve4(a.map(r=>r.slice()));
    for(let i=1;i<4;i++)a[i][i]+=.0008*a[0][0];
    fit=solve4(a);
  }
  return {samples:samples.length,level:Math.exp(fit[0]),direction:fit.slice(1).map(x=>Math.min(.85,Math.max(-.85,x)))};
}

function estimate({face,uv,rgb,width,height}){
  const samples=[],ratios=[];
  const linear=b=>b<=10?b/3294.6:((b/255+.055)/1.055)**2.4;
  for(let j=0;j<face.positions.length/3;j++){
    const i=3*j,x=Math.abs(face.positions[i]),y=face.positions[i+1],z=face.positions[i+2];
    if(z<.045||x>.055||!(y>.022&&y<.05||y<-.016&&y>-.051&&x>.019||y<-.079&&y>-.092&&x<.023))continue;
    const u=Math.floor(uv[j*2]*width),v=Math.floor((1-uv[j*2+1])*height);
    if(!(u>=0&&v>=0&&u<width&&v<height))continue;
    const k=4*(v*width+u),l=.2126*linear(rgb[k])+.7152*linear(rgb[k+1])+.0722*linear(rgb[k+2]);
    const n=face.normals.slice(i,i+3),d=Math.hypot(...n);
    if(l>.015&&l<.92&&n[2]>.38*d){
      samples.push([n[0]/d,n[1]/d,n[2]/d,l]);
      ratios.push([0,1,2].map(c=>linear(rgb[k+c])/l));
    }
  }
  const light=sourceLight(samples);
  const color=[0,1,2].map(c=>ratios.map(v=>v[c]).sort((a,b)=>a-b)[ratios.length>>1]*light.level);
  return {...light,color};
}

export function installIntrinsicSkin(material,source,options){
  const breakup=options?.sheenVariation??0;
  if(!Number.isFinite(breakup)||breakup<0||breakup>1)throw Error("Invalid sheen variation");
  const response=options?.dermalResponse??0;
  if(!Number.isFinite(response)||response<0||response>1)throw Error("Invalid dermal response");
  const controls=["poreRelief","pigmentVariation","perfusion","tissueScatter","lipTransition","edgeRecovery","browBlend"];
  const levels=controls.map(k=>options[k]??0);
  if(!levels.every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error("Invalid regional skin controls");
  const [pit,mel,blood,soft,border,blend,brow]=levels.map(x=>x.toFixed(7));
  const t=portraitTraits(options),light=estimate(source);
  const key=material.customProgramCacheKey(),prior=material.onBeforeCompile;
  material.customProgramCacheKey=()=>key+"-intrinsic-v1-"+levels.join(",")+response+(breakup?"-sheen-"+breakup:"");
  material.userData.intrinsics={light,traits:t,kind:"single-view estimate"};
  const editable={};
  function update(next){
    const u=portraitTraits(next);
    const values={markShift:u.offset,spotCenter:u.spot,skinTraits:[u.freckles,u.birthmark,u.weathering,u.oil],recoverAmount:u.strength};
    for(const [name,value] of Object.entries(values)){
      editable[name]??={value};
      editable[name].value=value;
    }
    material.userData.intrinsics.traits=u;
    return structuredClone(u);
  }
  update(t);
  material.setPortraitTraits=update;
  material.onBeforeCompile=function(shader,...args){
    prior.call(this,shader,...args);
    const fields={cheekTone:light.color,captureLight:light.direction,captureLevel:light.level};
    Object.assign(shader.uniforms,editable);
    for(const [k,value] of Object.entries(fields))shader.uniforms[k]={value};
    let s=shader.fragmentShader;
    function insert(anchor,code){
      if(s.split(anchor).length!==2)throw Error("Missing intrinsic shader hook "+anchor);
      s=s.replace(anchor,code+anchor);
    }
    insert("float coverage=smoothstep(.045",`
      vec3 captureN=normalize(restN);
      float gain=exp(clamp(dot(captureN-vec3(0.,0.,1.),captureLight),-.52,.52));
      float captureLuma=clamp(captureLevel,.025,.88)*gain;
      vec3 lumaW=vec3(.2126,.7152,.0722);
      vec3 mid=textureLod(map,vMapUv,2.4).rgb;
      float lum=max(.001,dot(tex,lumaW));
      float smoothLum=max(.001,dot(low,lumaW));
      float blotch=log(lum/max(.005,dot(mid,lumaW)));
      float bare=smoothstep(.28,.72,captureN.z)*(1.-smoothstep(47.,65.,x));
      bare*=1.-(1.-smoothstep(9.,20.,abs(x-31.5)))*(1.-smoothstep(9.,23.,abs(y-3.)));
      bare*=1.-(1.-smoothstep(16.,26.,x))*(1.-smoothstep(6.,16.,abs(y+67.)));
      float region=bare*recoverAmount;
      float glint=smoothstep(1.,1.55,lum/captureLuma)*(1.-smoothstep(.12,.68,(tex.r-tex.b)/lum));
      float neutral=min(min(tex.r,tex.g),tex.b);
      vec3 matte=max(tex-vec3(neutral*.65*glint),vec3(0.));
      float residual=clamp(pow(captureLuma/smoothLum,.32),.81,1.23);
      vec3 albedo=matte*residual/gain*exp(.11*clamp(blotch,-.115,.115));
      observed=mix(observed,albedo,region);
    `);
    insert("vec3 pigment=mix(fallback,observed,coverage);",`
      // Unobserved regions inherit a chromatic prior, never a claimed scan.
      vec2 flowUV=vec2(p.z+.31*p.x,p.y+.27*p.x)+markShift;
      float mottling=grain(flowUV*.074)-.5;
      float capillaries=grain(flowUV*.32+flow*1.25)-.5;
      float agePigment=sunSpots(flowUV*.113,.16)*skinTraits.z;

      float sides=recoverAmount*(1.-coverage)*smoothstep(-124.,-60.,y)*smoothstep(21.,60.,x);
      vec3 unlit=cheekTone*exp(vec3(-.17,-.38,-.45)*(mottling+.34*capillaries+agePigment)
        -vec3(.02,.16,.18)*ear);
      unlit*=.91+.09*flush+.055*(noise-.5);
      float tintLuma=dot(fallback,lumaW);
      vec3 priorTone=unlit/max(.012,dot(unlit,lumaW));
      fallback=mix(fallback,priorTone*tintLuma,.38*sides);
      // Replace mirrored repeats with overlapping, rotated skin samples.
      // Coordinates stay attached to the head and never depend on screen UV.
      vec2 fieldUV=(flowUV+flow*.74)*.058;
      vec2 cell=floor(fieldUV);
      vec3 band=vec3(0.);
      float sumSq=0.;
      for(int a=0;a<=1;a++)for(int b=0;b<=1;b++){
        vec2 anchor=cell+vec2(float(a),float(b));
        vec2 q=fieldUV-anchor;
        vec2 kernel=1.-smoothstep(vec2(0.),vec2(1.),abs(q));
        float w=kernel.x*kernel.y;
        float phi=6.2831853*hash(anchor);
        mat2 turn=mat2(cos(phi),sin(phi),-sin(phi),cos(phi));
        vec2 center=vec2(.391,.492)+.024*(vec2(hash(anchor+3.),hash(anchor+8.))-.5);
        vec2 uvPatch=center+.026*turn*q;
        vec3 detail=textureLod(map,uvPatch,.65).rgb/max(textureLod(map,uvPatch,3.45).rgb,vec3(.025));
        band+=w*clamp(log(max(detail,vec3(.01))),vec3(-.15),vec3(.10));
        sumSq+=w*w;
      }
      vec3 organicBand=band/sqrt(max(.24,sumSq));
      float patchBlend=.56;
      fallback*=exp(sides*(patchBlend*(1.24*organicBand-log(clamp(variation,vec3(.91),vec3(1.09))))+
        vec3(.22,.39,.43)*marks-
        vec3(.064,.115,.125)*(capillaries*.38+agePigment+.54*mottling)));
    `);
    if(response)insert("float hairline=76.",`
      // Rest-space chromophore variation, separate from the illumination estimate.
      float exposed=bare*smoothstep(20.,60.,p.z)+.65*ear;
      float dermal=${response.toFixed(8)}*min(1.,exposed);
      float sunDose=dermal*skinTraits.z;
      float temple=exp(-(x-42.)*(x-42.)/289.-(y+14.)*(y+14.)/841.);
      float portraitOilMask=clamp(exp(-x*x/196.)+.72*smoothstep(9.,32.,y),0.,1.);
      float portraitSheen=dermal*sqrt(skinTraits.w)*(.42+.58*portraitOilMask);
      float exposureBand=grain(flowUV*.047+.32*flow);
      float stainField=sunSpots(flowUV*.142,.35)*(.35+.65*exposureBand);
      float localRed=grain(flowUV*.21+flow)-.5;
      pigment*=exp(-sunDose*(vec3(.18,.38,.47)*(.23+stainField+.59*mottling)
        +vec3(.015,.21,.24)*(.38*temple+.65*localRed)));
    `);
    insert("float hairline=76.",`
      vec2 chart=vec2(p.x,y)+vec2(.2,.12)*p.z;
      float stain=sunSpots(chart*.205+markShift,skinTraits.x);
      float contour=length((vec2(p.x,y)-spotCenter.xy)/spotCenter.z*vec2(.82,1.17));
      float patchMark=1.-smoothstep(.65,1.1,contour+.38*(flush-.5)+.22*(noise-.5));
      pigment*=exp(-vec3(.32,.59,.72)*bare*smoothstep(15.,50.,p.z)*
        (stain*(.44+.31*skinTraits.z)+patchMark*skinTraits.y));
    `);
    insert("#include <normal_fragment_maps>",`
      roughnessFactor=clamp(roughnessFactor+sides*(.11*mottling+.062*capillaries-.12*ear-.07*skinTraits.w)+region*(.11*abs(blotch)-.08*glint-.085*skinTraits.w
        +.045*skinTraits.z),.28,1.);
    `);
    if(response)insert("#include <normal_fragment_maps>",`
      roughnessFactor=clamp(roughnessFactor-.5*portraitSheen*(.93+.28*mottling)+.082*sunDose*(1.-portraitOilMask),.25,1.);
    `);
    if(breakup)insert("#include <normal_fragment_maps>",`
      // Vary the microfacet lobe over the cheek plane independently of
      // pigment, skin ageing, and the source photograph's diffuse colour.
      float cheekPlane=exp(-pow(abs(x-37.)/21.,2.)-pow(abs(y+18.)/24.,2.));
      float foreheadMask=smoothstep(12.,30.,y)*(1.-smoothstep(45.,68.,y));
      float sheenWeight=${breakup.toFixed(8)}*bare*smoothstep(18.,52.,p.z)*
        clamp(.24+.76*cheekPlane+.32*foreheadMask,0.,1.);
      float lobeVariation=(grain(p.xy*.22+p.z*.026)-.5)*.19+(grain(p.zy*.076)-.5)*.15;
      roughnessFactor=clamp(roughnessFactor+sheenWeight*(.128+lobeVariation),.26,1.);
    `);
    if(response)insert("vec3 delta=normalMatrix*slope;",`
      vec2 creaseUV=vec2(p.x+.28*p.z,y+.003*x*x+1.7*flow.x);
      vec2 furrows=slopeOfGrain(creaseUV*vec2(.094,.54))*vec2(.094,.54);
      float wearMask=clamp(temple+.63*smoothstep(10.,26.,y)+.25,0.,1.);
      slope+=sunDose*wearMask*vec3(furrows*.14,0.);
    `);
    insert("vec3 delta=normalMatrix*slope;",`
      slope*=1.+sides*(.49*skinTraits.z+.7*mottling)+region*(skinTraits.z*.37-.09);
      float micro=clamp(blotch,-.16,.16)*(1.-glint);
      vec2 dh=vec2(dFdx(micro),dFdy(micro));
      vec3 dx=dFdx(p),dy=dFdy(p);
      vec3 b1=cross(dy,captureN),b2=cross(captureN,dx);
      float area=dot(dx,b1);
      slope+=region*.018*sign(area)*(dh.x*b1+dh.y*b2)/max(.012,abs(area));
    `);
    if(levels.some(Boolean)){
      insert("vec3 pigment=mix(fallback,observed,coverage);",`
        // Suppress the second, baked-in light field along the atlas rim.
        float margin=(1.-smoothstep(.1,.89,coverage))*smoothstep(2.,48.,x);
        float flesh=smoothstep(-106.,-74.,y)*(1.-smoothstep(58.,81.,y));
        vec3 sideBase=cheekTone*exp(.62*organicBand+vec3(.04,.07,.09)*mottling);
        fallback=mix(fallback,sideBase,${blend}*margin*flesh*(1.-ear)*.87);
        vec3 clean=max(vec3(.03),observed*clamp(cheekTone/max(low,vec3(.055)),vec3(.68),vec3(1.68)));
        observed=mix(observed,clean,${blend}*smoothstep(27.,51.,x)*flesh*(1.-smoothstep(0.,15.,y))*.62);
        float browEdge=(1.-smoothstep(12.,27.,abs(x-32.)))*(1.-smoothstep(3.,10.,abs(y-16.)));
        observed=mix(observed,baseLid,${brow}*browEdge*.47);
      `);
      insert("float hairline=76.",`
        // Match only the low frequencies at the oblique projection boundary.
        // Keep the original high band on visible skin and taper to neighboring
        // skin detail on unseen parts. Exclude the eyes, lips, ears and neck.
        float cheekJoin=smoothstep(25.,47.,x)*(1.-smoothstep(5.,22.,y))
          *smoothstep(-97.,-68.,y)*smoothstep(-8.,29.,p.z);
        vec3 frequency=clamp(tex/max(textureLod(map,vMapUv,3.8).rgb,vec3(.025)),.86,1.13);
        vec3 matchedTone=cheekTone*mix(exp(.8*organicBand),frequency,coverage)
          *exp(.09*mottling+vec3(.014,-.018,-.025));
        pigment=mix(pigment,matchedTone,(1.-pow(1.-${blend},3.5))*cheekJoin);
        float poreForehead=exp(-pow(abs(y-32.)/21.,2.));
        float cheekArea=exp(-pow(abs(x-37.)/19.,2.)-pow(abs(y+21.)/21.,2.));
        float noseArea=exp(-x*x/133.-pow(abs(y+30.)/18.,2.));
        float tissueZone=max(ear,clamp(cheekArea+.63*noseArea,0.,1.));
        float toneMask=max(ear,bare)*flesh;
        float undertone=clamp(.64*mottling+.31*capillaries+.23*(grain(skinUV*.72)-.5),-.4,.4);
        pigment*=exp(-${mel}*toneMask*vec3(.29,.59,.83)*undertone);
        pigment*=exp(${blood}*tissueZone*(.7+.6*capillaries)*vec3(.104,-.062,-.041));
        float lipArea=(1.-smoothstep(20.,29.,x))*(1.-smoothstep(7.,15.,abs(y+66.)))*smoothstep(51.,79.,p.z);
        float seamProtect=1.-smoothstep(.35,2.4,abs(y+68.));
        float lipSoft=${border}*lipArea*(1.-.8*seamProtect*(1.-smoothstep(13.,22.,x)));
        pigment=mix(pigment,baseLid,lipSoft*(.28+.47*smoothstep(14.,23.,x)));
        pigment=mix(pigment,cheekTone,lipSoft*.38*smoothstep(17.,26.,x));
      `);
      insert("vec3 delta=normalMatrix*slope;",`
        // Jittered pores in millimetres. Filter before projecting to avoid sparkle.
        vec2 poreCoord=skinUV*2.25;
        vec2 root=floor(poreCoord);
        vec2 poreSlope=vec2(0.);
        for(int ix=-1;ix<=1;ix++)for(int iy=-1;iy<=1;iy++){
          vec2 cellId=root+vec2(float(ix),float(iy));
          vec2 shift=vec2(hash(cellId),hash(cellId+41.));
          vec2 offset=(poreCoord-cellId-.12-.76*shift)*vec2(1.,.84);
          float radius=.105+.114*hash(cellId+19.);
          float d2=dot(offset,offset)/(radius*radius);
          poreSlope+=offset/radius*exp(-1.35*d2)*(.48+.52*shift.y);
        }
        float poreZone=clamp(.31*poreForehead+.95*cheekArea+noseArea+.16,0.,1.)*bare;
        slope+=${pit}*poreZone*(1.-smoothstep(.17,.49,footprint))*vec3(poreSlope,.0)*.44;
        slope*=1.-.45*lipSoft;
        roughnessFactor=clamp(roughnessFactor-.085*lipSoft+.043*${pit}*poreZone,.22,1.);
      `);
      insert("#include <opaque_fragment>",`
        float cushion=${soft}*tissueZone;
        outgoingLight+=cushion*diffuseColor.rgb*vec3(.056,.032,.022)*(1.-.6*visibility);
      `);
      s=s.replace("smoothstep(.21,.95,shelter)","smoothstep(.21,.95,shelter)*(1.-.72*lipSoft)");
    }
    shader.fragmentShader="uniform vec3 cheekTone,captureLight,spotCenter; uniform float captureLevel,recoverAmount; uniform vec2 markShift; uniform vec4 skinTraits;\n"+s;
  };
  return light;
}
