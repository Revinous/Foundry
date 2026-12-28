// Radiance RGBE lat-long input. First scanline is the top of the sky.
// A single high-dynamic-range texture drives GGX filtering in Three and
// direct film, corneal and tangent-space lookups in custom materials.
const probeGLSL = `
uniform sampler2D studioMap;
uniform mat3 studioRotation;
uniform float studioScale;
vec3 studioRGB(vec3 cameraRay, float level) {
  vec3 d=normalize(studioRotation*(cameraRay*mat3(viewMatrix)));
  vec2 uv=vec2(atan(d.z,d.x)*.159154943+.5,asin(clamp(d.y,-1.,1.))*.318309886+.5);
  return textureLod(studioMap,uv,level).rgb*studioScale;
}`;

function editEye(shader,glare) {
  const start=shader.indexOf('float filmLight=');
  const end=shader.indexOf('gl_FragColor=vec4(c,1.)',start);
  const shelter=shader.indexOf('float shelter=',start);
  if(start<0||end<0||shelter<0)throw Error('Expected wet corneal interface');
  const coverage=shader.slice(shelter,shader.indexOf(';',shelter)+1);
  return probeGLSL+shader.slice(0,start)+`
      ${coverage}
      vec3 env=studioRGB(R,clamp(log2(max(1.,length(fwidth(R))*83.)),.8,4.5));
      vec3 wet=studioRGB(filmR,3.35);
      float access=footprint*mix(1.,.19+.81*shelter,upper)${shader.includes("float canopy=")?"*(1.-.63*canopy)":""};
      c=c*(1.-fresnel*access)+optics.y*access*fresnel*${(.25+1.5*glare).toFixed(6)}*(env+vec3(1.,.94,.88)*8.*spec+sky*.38);
      c+=optics.x*liquid*(.019*wet+.09*pow(max(dot(filmR,lamp),0.),14.));
      `+shader.slice(end);
}

function editFiber(shader) {
  const token='fiber=vec4(lit,';
  if(!shader.includes(token))throw Error('Expected fiber radiance');
  return probeGLSL+shader.replace(token,`
    // The strongest strand reflection lies on the cone with axial
    // component -dot(V,T). Integrate the lobe with prefiltered radiance.
    vec3 cone=V-2.*dot(V,T)*T;
    vec3 studioLobe=studioRGB(cone,4.7+max(0.,wear));
    float occ=smoothstep(-.26,.48,dot(cone,N));
    vec3 response=color.rgb*studioRGB(N,6.15)+studioLobe*(.007*occ);
    lit=lit*.8+response*.20;
    `+token);
}

export function studioProbe(T,scene,head,key,rim,{bytes,width,height,keyAzimuth,intensity=.34,cornealGlare=.5}){
  if(!Number.isFinite(cornealGlare)||cornealGlare<0||cornealGlare>1)throw Error("Invalid corneal glare");
  if(!(bytes instanceof Uint8Array)||!Number.isInteger(width)||width<16||width>4096||
    height*2!==width||!Number.isInteger(height)||bytes.length!==width*height*4||
    !Number.isFinite(keyAzimuth)||!Number.isFinite(intensity)||intensity<=0||intensity>8)
    throw Error('Invalid studio probe');
  const data=new Uint16Array(bytes.length);
  let integral=0,area=0;
  for(let i=0;i<bytes.length;i+=4){
    const row=Math.floor(i/(width*4));
    const sine=Math.sin(Math.PI*(row+.5)/height);
    const j=((height-row-1)*width*4)+i%(width*4);
    const exp=bytes[i+3];
    const scale=exp===0?0:2**(exp-136);
    for(let k=0;k<3;k++){
      const value=bytes[i+k]*scale;
      if(value>65504)throw Error('Probe exceeds half float');
      data[j+k]=T.DataUtils.toHalfFloat(value);
    }
    data[j+3]=0x3c00;
    integral+=sine*scale*(.2126*bytes[i]+.7152*bytes[i+1]+.0722*bytes[i+2]);
    area+=sine;
  }
  if(integral/area<1e-6)throw Error('Empty HDR radiance');
  const samples=[];
  head.traverse(({material:m})=>{
    if(!m?.isShaderMaterial)return;
    if(m.uniforms?.border&&m.uniforms?.optics)
      samples.push([m,'fragmentShader',editEye(m.fragmentShader,cornealGlare)]);
    if(m.uniforms?.wear&&m.uniforms?.density)
      samples.push([m,'vertexShader',editFiber(m.vertexShader)]);
  });
  if(!samples.some(x=>x[1]==='vertexShader')||samples.filter(x=>x[1]==='fragmentShader').length!==2)
    throw Error('Missing portrait probe consumers');
  const map=new T.DataTexture(data,width,height,T.RGBAFormat,T.HalfFloatType);
  map.mapping=T.EquirectangularReflectionMapping;
  map.colorSpace=T.LinearSRGBColorSpace;
  map.wrapS=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipMapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  const scale=intensity*area/integral;
  const rotation=new T.Matrix3(),matrix=new T.Matrix4();
  const uniforms={studioRotation:{value:rotation},studioMap:{value:map},studioScale:{value:scale}};
  for(const [m,k,code] of samples){
    m[k]=code;
    Object.assign(m.uniforms,uniforms);
    m.needsUpdate=true;
  }
  scene.environment=map;
  scene.environmentIntensity=scale;
  // Keep shadow-casting lights for localized contacts, with the measured
  // environment replacing the unoccluded hemisphere and part of the key.
  key.intensity*=.87;
  rim.intensity*=.73;
  for(const light of scene.children)if(light.isHemisphereLight)light.intensity=0;
  return {
    update(){
      scene.environmentRotation.set(0,keyAzimuth-Math.atan2(key.position.z,key.position.x),0);
      rotation.setFromMatrix4(matrix.makeRotationFromEuler(scene.environmentRotation)).transpose();
    },
    dispose(){scene.environment=null;map.dispose()}
  };
}
