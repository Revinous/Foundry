// Foundry adaptation of three aggregate wavelength samples from Table 2.
// H. Jonasson et al., Journal of Biomedical Optics 28(11), 115001 (2023).
// https://doi.org/10.1117/1.JBO.28.11.115001 • © The Authors • CC BY 4.0
// https://creativecommons.org/licenses/by/4.0/  Changes: RGB sampling,
// rounded arithmetic in shaders, diffusion kernels and relative layer weights.
// These medians are inverse fits to forearm spectra. They do not identify a face.
export const forearmOptics = Object.freeze({
  wavelengthNm:Object.freeze([625,550,475]),
  upperAbsPerMM:Object.freeze([.016,.18,.094]),
  lowerAbsPerMM:Object.freeze([.0094,.088,.059]),
  reducedScatterPerMM:Object.freeze([1.86,2.32,3.22]),
  epidermisOpticalDepth:Object.freeze([.090,.16,.30]),
  upperDepthMM:.2
});

// The linear light RGB approximation preserves the original albedo under
// uniform illumination. Absolute attenuation would count existing pigment twice.
export function skinTransport(profile=forearmOptics){
  const {upperAbsPerMM:a,lowerAbsPerMM:b,reducedScatterPerMM:s,
         epidermisOpticalDepth:e,upperDepthMM:h,wavelengthNm:nm}=profile;
  if(![a,b,s,e,nm].every(v=>Array.isArray(v)&&v.length===3&&
    v.every(x=>Number.isFinite(x)&&x>0&&x<1e4))||!Number.isFinite(h)||h<=0||h>5||
    !(nm[0]>nm[1]&&nm[1]>nm[2]))throw Error("Invalid optical profile");
  const eff=u=>u.map((x,i)=>Math.sqrt(3*x*(x+s[i])));
  const upper=eff(a),lower=eff(b);
  // In-and-out transport through the superficial layer approximates
  // the relative amount reaching the lower dermis. No facial blood map.
  const reach=a.map((x,i)=>Math.exp(-2*h*(x+s[i])));
  const retention=s.map((x,i)=>x/(x+a[i])*Math.exp(-2*e[i]));
  return {upper,lower,reach,retention};
}

export function installMeasuredSkin(material,profile=forearmOptics){
  const {upper,lower,reach,retention}=skinTransport(profile);
  const vec=v=>"vec3("+v.map(x=>x.toFixed(9)).join(",")+")";
  const original=material.onBeforeCompile;
  const key=material.customProgramCacheKey();
  if(material.userData.measurementSource)throw Error("Duplicate measured skin profile");
  material.userData.measurementSource="10.1117/1.JBO.28.11.115001";
  material.customProgramCacheKey=()=>key+"-optical-v1-"+JSON.stringify(profile);
  material.onBeforeCompile=function(shader,renderer){
    original.call(this,shader,renderer);
    function once(term,replacement){
      const parts=shader.fragmentShader.split(term);
      if(parts.length!==2)throw Error("Incompatible dermal material "+term);
      shader.fragmentShader=parts[0]+replacement+parts[1];
    }
    once("vec3 weighted=centerFlux*vec3(.08,.22,.65);",`
      const vec3 muUpper=${vec(upper)};
      const vec3 muLower=${vec(lower)};
      const vec3 deepShare=${vec(reach)};
      vec3 weighted=centerFlux*.5;`);
    once("vec3 norm=vec3(.08,.22,.65);","vec3 norm=vec3(.5);");
    // Equal radial steps integrate the area-weighted diffusion profile
    // exp(-muEff * r) / r. Correct for pixel separation along steep slopes.
    once("vec3 weights=(exp(-dist*vec3(.67,1.58,2.5))+.42*exp(-dist*vec3(2.9,4.3,6.2)))*float(z<1.)*(1.-smoothstep(2.,5.,abs(dz)));",`
      vec3 shallow=muUpper*exp(-dist*muUpper);
      vec3 deep=muLower*exp(-dist*muLower);
      vec3 weights=mix(shallow,deep,deepShare)*float(z<1.)*
        (1.-smoothstep(2.,5.,abs(dz)))*radius/max(length(vec2(radius,dz)),.001);`);
    once("vec3 scatterWeight=vec3(.77,.49,.34)*unmasked*(1.-.35*lipRegion);",
      "vec3 scatterWeight="+vec(retention)+"*unmasked*(1.-.35*lipRegion);");
    // Local thickness and perfusion are plausible variable fields, not
    // measured attributes. Use relative optical depth only, zero-centered.
    once("diffuseColor.rgb*=exp(unmasked*(vec3(.034,-.079,-.095)*perfusion+vec3(.122,.03,.002)*capillary));",`
      float localBlood=clamp(perfusion-.20,-.45,.78);
      float localDepth=.54*capillary;
      vec3 tau=${vec(profile.epidermisOpticalDepth)}*localDepth+
        2.*${profile.upperDepthMM.toFixed(7)}*${vec(profile.upperAbsPerMM)}*localBlood;
      diffuseColor.rgb*=exp(-tau*unmasked);`);
  };
}
