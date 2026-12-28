// Original WebGL implementation. The groom's connected scalp cap is a
// deformation proxy. A separate bun is styled hair, not another scalp.
import {Vector2,Vector3,InstancedBufferAttribute,InstancedBufferGeometry,
  Float32BufferAttribute,DoubleSide,Mesh,ShaderMaterial} from "three";
import {sequence} from "./surface.mjs";

function scalp(character){
  const cap=character.scene.meshes.find(m=>m.id==="locks");
  if(!cap||cap.indices.length%3||cap.positions.length%3||
    cap.uv.length*3!==cap.positions.length*2||
    !cap.positions.every(Number.isFinite)||!cap.uv.every(Number.isFinite)||
    !cap.indices.every(i=>Number.isInteger(i)&&i>=0&&i<cap.positions.length/3))
    throw Error("Invalid scalp");
  return cap;
}

// Area-weighted rest sampling. Keep the exact original triangle, even if
// sculpting changes its area later. Prefixes also survive density changes.
function follicles({indices:I,positions:P,uv},count,seed){
  const labels=Int32Array.from({length:P.length/3},(_,i)=>i);
  function label(i){
    while(labels[i]!==i)i=labels[i]=labels[labels[i]];
    return i;
  }
  for(let i=0;i<I.length;i+=3){
    const main=label(I[i]);
    labels[label(I[i+1])]=main; labels[label(I[i+2])]=main;
  }
  const ids=[],areas=[],a=new Vector3(),b=new Vector3(),c=new Vector3();
  let area=0;
  for(let i=0;i<I.length;i+=3){
    if(label(I[i])!==label(0))continue;
    a.fromArray(P,I[i]*3);
    b.fromArray(P,I[i+1]*3).sub(a);
    c.fromArray(P,I[i+2]*3).sub(a);
    const weight=b.cross(c).length();
    // Follow guide tension and the receding temples while keeping the
    // irregularity continuous across the periodic scalp seam.
    const v=(uv[I[i]*2+1]+uv[I[i+1]*2+1]+uv[I[i+2]*2+1])/3;
    const angle=Math.atan2(a.x,a.z);
    const fringe=Math.exp(-v*18);
    const density=(1-.46*fringe)*(.94+.17*Math.sin(8*angle+7*v+seed%53)
      +.09*Math.cos(19*angle-11*v));
    if(weight>1e-14){area+=weight*density;ids.push(i);areas.push(area);}
  }
  if(!(area>0&&Number.isFinite(area)))throw Error("No usable scalp");
  const rng=sequence(seed^0x9713);
  return Array.from({length:count},()=>{
    const key=rng()*area;
    let lo=0,hi=areas.length-1;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(key<areas[mid])hi=mid;else lo=mid+1;
    }
    const r=Math.sqrt(rng()),s=rng();
    return {offset:ids[lo],b:r*(1-s),c:r*s};
  });
}

function frame(cap,bindings){
  const {positions:P,indices:I,uv}=cap;
  const basis=Array.from({length:3},()=>new Float32Array(3*bindings.length));
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3(),d=new Vector3();
  bindings.forEach(({offset,b:u,c:v},i)=>{
    const j=I[offset],k=I[offset+1],l=I[offset+2];
    a.fromArray(P,3*j);b.fromArray(P,3*k).sub(a);c.fromArray(P,3*l).sub(a);
    n.crossVectors(b,c).normalize();
    // Surface gradient of V points up the scalp even across the U seam.
    const dv1=uv[2*k+1]-uv[2*j+1],dv2=uv[2*l+1]-uv[2*j+1];
    d.copy(b).multiplyScalar(dv2).addScaledVector(c,-dv1).cross(n).normalize();
    if(!n.lengthSq()||!d.lengthSq())throw Error("Collapsed follicle triangle");
    a.addScaledVector(b,u).addScaledVector(c,v).toArray(basis[0],3*i);
    n.toArray(basis[1],3*i);d.toArray(basis[2],3*i);
  });
  return basis;
}

const vertexShader=`
attribute vec3 follicle, outward, growth;
attribute vec4 variation;
attribute vec2 habit;
uniform vec2 pixels;
uniform float curl;
uniform vec3 keyDir,rimDir,hemiDir,keyColor,rimColor,skyColor,groundColor;
varying float edge, radius;
varying vec3 tint;
uniform vec3 pigment;
vec3 curve(float t){
  float len=variation.x;
  vec3 side=cross(outward,growth);
  float phase=variation.y;
  float wave=sin(phase+t*(3.+curl*5.));
  float arc=(.18+variation.z*.11+habit.y)*t-(.24+habit.y*.52)*t*t;
  return follicle+len*(growth*t+outward*arc+
    side*t*(habit.x+.08*sin(phase)+wave*(.035+curl*.14+.11*habit.y)));
}
vec3 scatter(vec3 dir,vec3 radiance,vec3 base,vec3 tangent,vec3 n,vec3 eye){
  vec3 l=mat3(viewMatrix)*dir;
  vec3 h=l+eye;
  h*=inversesqrt(max(dot(h,h),1e-7));
  float alignment=dot(h,tangent);
  float incidence=dot(tangent,l);
  float lightWrap=clamp((dot(l,n)+.2)/1.2,0.,1.);
  float diffuse=sqrt(max(0.,1.-incidence*incidence));
  float gloss=.022*pow(max(0.,1.-alignment*alignment),23.);
  return radiance*lightWrap*(base*diffuse+gloss);
}
void main(){
  float t=position.y;
  vec4 view=modelViewMatrix*vec4(curve(t),1.);
  vec4 clip=projectionMatrix*view;
  vec3 tangent=normalize(mat3(modelViewMatrix)*(curve(t+.001)-curve(t-.001)));
  vec4 dt=projectionMatrix*vec4(tangent,0.);
  vec2 dir=(dt.xy*clip.w-clip.xy*dt.w)*pixels;
  vec2 lateral=dot(dir,dir)>1e-14?normalize(vec2(-dir.y,dir.x)):vec2(1.,0.);
  float scale=length(modelViewMatrix[0].xyz);
  radius=(1.-t*t)*variation.w*scale*projectionMatrix[1][1]*.5*pixels.y/max(clip.w,.00001);
  edge=position.x*(radius+1.);
  clip.xy+=lateral*edge*2.*clip.w/pixels;
  gl_Position=clip;
  vec3 n=normalize(normalMatrix*outward);
  vec3 base=pigment*(.72+.7*variation.z);
  vec3 eye=normalize(-view.xyz);
  float hemi=.5+.5*dot(n,mat3(viewMatrix)*hemiDir);
  tint=base*mix(groundColor,skyColor,hemi)
    +scatter(keyDir,keyColor,base,tangent,n,eye)
    +scatter(rimDir,rimColor,base,tangent,n,eye);
}
`;
const fragmentShader=`
varying float edge, radius;
varying vec3 tint;
void main(){
  // Integral of the projected strand cross-section in a pixel footprint.
  float w=max(1.,fwidth(edge));
  float coverage=clamp((min(radius,edge+.5*w)-max(-radius,edge-.5*w))/w,0.,1.);
  if(coverage<.001)discard;
  gl_FragColor=vec4(tint,coverage);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// Attach to the head, alongside the opaque groom. The original character
// remains renderable and serializable without this optional GPU detail pass.
export function createStrands(character,{count=24000}={}){
  if(!Number.isSafeInteger(count)||count<1||count>250000)throw Error("Invalid strand count");
  const cap=scalp(character),{seed,hairColor,groom}=character.controls;
  const topology=cap.indices.slice(),size=cap.positions.length;
  const bindings=follicles(cap,count,seed);
  const basis=frame(cap,bindings);
  const geometry=new InstancedBufferGeometry(),steps=10;
  const points=[],indices=[];
  for(let i=0;i<=steps;i++){
    points.push(-1,i/steps,0,1,i/steps,0);
    const j=2*i;
    if(i<steps)indices.push(j,j+1,j+2,j+1,j+3,j+2);
  }
  geometry.setAttribute("position",new Float32BufferAttribute(points,3));
  geometry.setIndex(indices);geometry.instanceCount=count;
  const names=["follicle","outward","growth"];
  names.forEach((name,i)=>geometry.setAttribute(name,new InstancedBufferAttribute(basis[i],3)));
  const rand=sequence(seed^0xa9d5),variation=new Float32Array(count*4);
  const habit=new Float32Array(count*2);
  for(let i=0;i<count;i++){
    const {offset,b,c}=bindings[i],v=j=>cap.uv[2*cap.indices[offset+j]+1];
    const height=v(0)*(1-b-c)+v(1)*b+v(2)*c;
    const az=Math.atan2(basis[0][3*i],basis[0][3*i+2]);
    const fringe=Math.exp(-height*21);
    const bundle=az*15+height*6+Math.sin(az*6+seed%13);
    const fine=rand()<.11+.78*fringe;
    const wisp=rand()<.012+.06*fringe;
    const len=(wisp?.018+.014*rand():fine?.003+.008*rand():.007+.013*rand());
    const width=(fine||wisp?.000011:.000023)+rand()*(fine?.000013:.000023);
    variation.set([len*(groom==="crop"?.72:1),2*Math.PI*rand(),rand(),width],4*i);
    habit.set([.15*Math.sin(bundle)+.06*Math.cos(3*bundle)+.36*fringe*(rand()-.5),
      wisp?.27+.36*rand():.04*rand()],2*i);
  }
  geometry.setAttribute("variation",new InstancedBufferAttribute(variation,4));
  geometry.setAttribute("habit",new InstancedBufferAttribute(habit,2));
  const pixels=new Vector2(1,1);
  const lighting=Object.fromEntries(["keyDir","rimDir","hemiDir","keyColor","rimColor",
    "skyColor","groundColor"].map(name=>[name,{value:new Vector3()}]));
  const target=new Vector3();
  function updateLighting(key,rim,fill){
    if(!key&&!rim&&!fill){
      // Isolated geometry viewers can still inspect unlit albedo.
      lighting.skyColor.value.setScalar(1);lighting.groundColor.value.setScalar(1);
      lighting.keyColor.value.setScalar(0);lighting.rimColor.value.setScalar(0);
      return;
    }
    if(!key?.isDirectionalLight||!rim?.isDirectionalLight||!fill?.isHemisphereLight)
      throw Error("Expected both directional lights and hemisphere fill");
    const radiance=(vector,light,color=light.color)=>{
      const value=light.visible?light.intensity/Math.PI:0;
      vector.set(color.r,color.g,color.b).multiplyScalar(value);
    };
    for(const [light,dir,rgb] of [[key,lighting.keyDir,lighting.keyColor],
      [rim,lighting.rimDir,lighting.rimColor]]){
      light.getWorldPosition(dir.value).sub(light.target.getWorldPosition(target)).normalize();
      radiance(rgb.value,light);
    }
    fill.getWorldPosition(lighting.hemiDir.value).normalize();
    radiance(lighting.skyColor.value,fill);
    radiance(lighting.groundColor.value,fill,fill.groundColor);
  }
  const material=new ShaderMaterial({vertexShader,fragmentShader,transparent:true,
    side:DoubleSide,depthTest:true,depthWrite:false,
    uniforms:{...lighting,pixels:{value:pixels},pigment:{value:new Vector3(...hairColor)},curl:{value:groom==="crop"?1:0}}});
  material.forceSinglePass=true;
  const mesh=new Mesh(geometry,material);
  mesh.name="portrait-strands";mesh.frustumCulled=false;
  mesh.raycast=()=>{}; // pick the actual head geometry, never the template quad
  let closed=false;
  return {mesh,bindings,
    update(camera,width,height,key,rim,fill){
      if(closed||!camera?.isCamera||![width,height].every(v=>Number.isFinite(v)&&v>0))
        throw Error("Invalid strand viewport");
      updateLighting(key,rim,fill);
      pixels.set(width,height);
    },
    rebind(next){
      const other=scalp(next);
      if(closed||next.controls.seed!==seed||next.controls.groom!==groom||
        other.positions.length!==size||other.indices.length!==topology.length||
        topology.some((id,i)=>id!==other.indices[i]))throw Error("Different scalp topology or seed");
      const rebound=frame(other,bindings);
      names.forEach((name,i)=>{
        const attr=geometry.getAttribute(name);
        attr.array.set(rebound[i]);attr.needsUpdate=true;
      });
      material.uniforms.pigment.value.fromArray(next.controls.hairColor);
    },
    dispose(){
      if(closed)return;
      closed=true;mesh.removeFromParent();geometry.dispose();material.dispose();
    }
  };
}
