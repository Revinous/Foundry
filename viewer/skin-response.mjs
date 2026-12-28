import {skinSamples} from "../modeling/character/measurements.mjs";
import {sequence} from "../modeling/character/surface.mjs";

const clamp=x=>Math.max(0,Math.min(1,x));
const inRange=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi;
const regions=["face","neck","dermis","ear","lid","lower","lip","blush"];
const thin={ear:.24,dermis:.15,lid:.065,lower:.055,lip:.05,blush:.05};
const diffuse="reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );";
const include="#include <lights_physical_pars_fragment>";

// Same UV convention as the offline adapter. 128 means unchanged roughness.
// The four octave field preserves the recipe seed and frequency, but does
// not require the offline renderer's NumPy random number generator.
function checkChart(chart){
  if(!chart||![chart.width,chart.height].every(n=>Number.isInteger(n)&&inRange(n,2,1024))
    ||!Array.isArray(chart.values)||chart.width*chart.height!==chart.values.length)
    throw Error("Invalid skin response chart");
  for(const v of chart.values)if(!Number.isInteger(v)||!inRange(v,0,255))throw Error("Invalid skin texel");
}
function variation(spec,w,h){
  const {seed,cycles,strength=0}=spec;
  if(!inRange(strength,0,1)||(strength&&(!Number.isInteger(seed)||!Number.isInteger(cycles)||!inRange(cycles,1,256))))
    throw Error("Invalid skin field");
  const field=new Float32Array(w*h),rng=sequence(seed);
  const ease=x=>x*x*(3-2*x);
  for(let n=cycles,i=0;strength&&i<4&&n<=Math.max(cycles,Math.min(w,h)/2);i++,n*=2){
    const lattice=Float32Array.from({length:n*n},()=>Math.sqrt(-2*Math.log(1-rng()))*Math.cos(2*Math.PI*rng()));
    for(let y=0;y<h;y++){
      const v=(y+.5)*n/h,b=Math.floor(v),row=b*n,next=((b+1)%n)*n,fy=ease(v-b);
      for(let x=0;x<w;x++){
        const u=(x+.5)*n/w,a=Math.floor(u),right=(a+1)%n,fx=ease(u-a);
        const top=lattice[row+a]*(1-fx)+lattice[row+right]*fx;
        const bottom=lattice[next+a]*(1-fx)+lattice[next+right]*fx;
        field[y*w+x]+=(top*(1-fy)+bottom*fy)*(.48**i);
      }
    }
  }
  return i=>1+strength*Math.max(-1,Math.min(1,.52*field[i]));
}
function roughnessTexture(T,spec,pigment){
  const {response}=spec;
  if(response!==undefined)checkChart(response);
  const w=response?.width??256,h=response?.height??256;
  const noise=variation(spec,w,h),tint=variation(pigment??{},w,h);
  // Encode the multiplier over [0,2], including the regions rougher than
  // the base. Three reads roughness from G. Leave pigment and bump alone.
  const data=new Uint8Array(w*h*2);
  for(let i=0;i<w*h;i++){
    const multiplier=(response?.values[i]??128)*noise(i);
    data[2*i]=Math.min(255,Math.round(128*tint(i)));
    data[2*i+1]=Math.min(255,Math.round(multiplier));
  }
  const tex=new T.DataTexture(data,w,h,T.RGFormat);
  tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.magFilter=T.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

// Approximate a depth-dependent diffuse lobe under the actual shadowed
// direct light. Integral of max(dotNL + w,0) on the sphere is pi*(1+w)^2.
// The back hemisphere lobe integrates to pi as well. Mix, never add light.
// Specular, environmental light, authored pigment and contact colours keep
// Three's normal paths. This is not a spatial diffusion or thickness solve.
const responseGLSL=`
  float foundryCos=dot(geometryNormal,directLight.direction);
  vec3 foundryNorm=vec3(1.0)+foundryWrap;
  vec3 foundryLobe=max(vec3(0.0),vec3(foundryCos)+foundryWrap)/(foundryNorm*foundryNorm);
  float foundryBack=2.0*pow(max(0.0,-foundryCos),3.0);
  foundryLobe=mix(foundryLobe,vec3(foundryBack),foundryTransmission);
  reflectedLight.directDiffuse+=directLight.color*foundryLobe*diffuseBRDF*(1.0-F);
`;
function response(shader,T,wrap,transmission,mapped){
  const chunk=T.ShaderChunk.lights_physical_pars_fragment;
  if(!shader.fragmentShader.includes(include)||!chunk.includes(diffuse))
    throw Error("Unsupported Three physical lighting shader");
  shader.uniforms.foundryWrap={value:new T.Vector3(...wrap)};
  shader.uniforms.foundryTransmission={value:new T.Vector3(...transmission)};
  shader.fragmentShader=shader.fragmentShader.replace(include,
    "uniform vec3 foundryWrap;\nuniform vec3 foundryTransmission;\n"+chunk.replace(diffuse,responseGLSL));
  if(mapped){
    const marker="#include <roughnessmap_fragment>";
    if(!shader.fragmentShader.includes(marker))throw Error("Missing roughness chart input");
    shader.fragmentShader=shader.fragmentShader.replace(marker,
      marker+"\nroughnessFactor=clamp(roughnessFactor*(255.0/128.0),roughness*0.72,1.0);"+
      "\ndiffuseColor.rgb*=texelRoughness.r*(255.0/128.0);");
    // Three normalizes the pixel tangents by default. Our height and view
    // positions use metres, so keep both gradients in metres per pixel.
    const bump=T.ShaderChunk.bumpmap_pars_fragment;
    const metric=bump.replace(/normalize\( (dFd[xy]\( surf_pos.xyz \)) \)/g,"$1");
    if(bump===metric)throw Error("Unsupported Three bump gradients");
    shader.fragmentShader=shader.fragmentShader.replace("#include <bumpmap_pars_fragment>",metric);
  }
}

export function applyPortraitSkin(T,model,character,params={}){
  const {world,controls}=character;
  const report={mode:"legacy",regions:{},unsupported:[]};
  if(!world)return {report,dispose(){}};
  const face=model.parts.get("face");
  const path=world.skin?.face;
  const spec=world.roughnessMap?.face;
  const optics=world.skinOptics?.face;
  if(!face||!inRange(path,0,4)||!inRange(face.material.roughness,.01,1)||
    (params.skinRoughness!==undefined&&!inRange(params.skinRoughness,.01,1)))throw Error("Invalid portrait skin");
  if(controls?.skinResponse>0&&!spec?.response)throw Error("Missing regional face roughness");
  if(controls?.skinTransport>0&&!optics)throw Error("Missing skin optics");
  if(optics&&(!Object.hasOwn(skinSamples,optics.sample)||!inRange(optics.weight,0,1)))throw Error("Invalid skin optics");
  const coefficients=optics&&skinSamples[optics.sample];
  const profile=[0,1,2].map(i=>{
    if(!coefficients)return path;
    // Approximate effective diffusion length from reduced scattering and
    // absorption in inverse millimetres. Weight is the authored blend.
    const a=coefficients[i+3],s=coefficients[i];
    return path*(1-optics.weight)+optics.weight/Math.sqrt(3*a*(a+s));
  });
  const wrap=profile.map(mm=>mm/(mm+3));
  report.mode="direct-wrap";
  report.scatterMm=profile;
  report.sample=optics?.sample??null;
  for(const k of ["regions","entry","reflection","scalp"])if(optics?.[k])report.unsupported.push("skinOptics.face."+k);
  if(world.relief?.face?.response)report.unsupported.push("relief.face.response (using viewer rest-space bake)");
  if(!spec&&world.pigment?.face)report.unsupported.push("pigment.face requires a roughness atlas");
  const scale=(params.skinRoughness??face.material.roughness)/face.material.roughness;
  if(spec&&!face.geometry.getAttribute("uv"))throw Error("Roughness chart requires UVs");
  const texture=spec?roughnessTexture(T,spec,world.pigment?.face):null;
  report.roughness=texture?{width:texture.image.width,height:texture.image.height,regional:!!spec.response}:null;
  const undo=[];
  for(const id of regions){
    const part=model.parts.get(id);
    if(!part)continue;
    const mat=part.material,mapped=id==="face"&&!!texture;
    const saved={roughness:mat.roughness,roughnessMap:mat.roughnessMap,
      onBeforeCompile:mat.onBeforeCompile,customProgramCacheKey:mat.customProgramCacheKey};
    // Preserve regional ratios. Lip roughness is independently authored.
    if(id!=="lip"&&id!=="blush")mat.roughness=clamp(mat.roughness*scale);
    if(mapped)mat.roughnessMap=texture;
    const transmission=profile.map((mm,i)=>(thin[id]??0)*[1,.36,.18][i]*mm/(.5+mm));
    const key=saved.customProgramCacheKey.call(mat);
    mat.customProgramCacheKey=()=>key+"|portrait-skin-v1-"+Number(mapped);
    mat.onBeforeCompile=function(shader,renderer){
      saved.onBeforeCompile.call(this,shader,renderer);
      response(shader,T,wrap,transmission,mapped);
    };
    mat.needsUpdate=true;
    report.regions[id]={roughness:mat.roughness,wrap,transmission};
    undo.push(()=>{Object.assign(mat,saved);mat.needsUpdate=true;});
  }
  return {report,dispose(){
    if(!undo.length)return;
    undo.forEach(fn=>fn());undo.length=0;
    texture?.dispose();
  }};
}
