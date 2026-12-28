import {bindPairedSkin,installPairedSkin} from "./paired-skin.mjs";
import {sweater} from "./portrait-sweater.mjs";
import {groom,browFibres,regionalSkin} from "./portrait-groom.mjs";
import * as T from "three";
import {correspondences} from "../modeling/character/dense-fit.mjs";

// Each observation is in the reference camera of inspectBust. Texture
// coordinates stay attached to the bind vertices through camera changes.
export function bindPortrait(character,observation,reference){
  if(observation.width!==720||observation.height!==800||observation.detector!==reference.detector||
    character.scene.units!=="m"||character.scene.up!=="Y")throw Error("Unregistered portrait");
  correspondences(observation,reference);
  const f=400/Math.tan(19*Math.PI/360);
  const points=observation.landmarks.map(([x,y])=>[x*720,y*800]);
  const [ax,ay]=points[468],[bx,by]=points[473];
  const to=i=>[reference.landmarks[i][0]*reference.width,reference.landmarks[i][1]*reference.height];
  const [rx,ry]=to(468),[sx,sy]=to(473);
  const dx=bx-ax,dy=by-ay,d=dx*dx+dy*dy;
  const a=((sx-rx)*dx+(sy-ry)*dy)/d,b=((sy-ry)*dx-(sx-rx)*dy)/d;
  const project=(x,y)=>[rx+a*(x-ax)-b*(y-ay),ry+b*(x-ax)+a*(y-ay)];
  const residual=points.slice(0,468).map(([x,y],i)=>{
    const [u,v]=project(x,y),[s,t]=to(i);
    return [x,y,s-u,t-v];
  });
  const p=character.scene.meshes[0].positions,uv=[];
  for(let i=0;i<p.length;i+=3){
    const z=.97-p[i+2],x=360+f*p[i]/z,y=400-f*(p[i+1]+.024)/z;
    const [u,v]=project(x,y);
    let s=0,t=0,m=.03;
    for(const [j,k,h,l] of residual){
      const d2=(x-j)**2+(y-k)**2;
      if(d2>2800)continue;
      const w=Math.exp(-d2/350);
      s+=w*h;t+=w*l;m+=w;
    }
    // Register the alar shadow to the lower edge of the nasal opening
    // rather than imprinting the source opening across the bridge.
    const offset=Math.exp(-(((Math.abs(p[i])*1000-10)/7)**2+((p[i+1]*1000+43)/7)**2));
    const alarPixels=2.6*Math.hypot(rx-sx,ry-sy)/63;
    uv.push((u+s/m)/reference.width,1-(v+t/m-offset*alarPixels)/reference.height);
  }
  return uv;
}

const noiseGLSL=`
float hash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float grain(vec2 p){
 vec2 i=floor(p), f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
`;
// Scattered pigment in rest space, used only outside reliable camera coverage.
const pigmentGLSL=`
// Exact derivative of the same cubic value field as grain(). Evaluating
// it at the rest point avoids screen-quad derivative checkerboarding.
vec2 slopeOfGrain(vec2 uv){
  vec2 ij=floor(uv),f=fract(uv),u=f*f*(3.-2.*f);
  float a=hash(ij),b=hash(ij+vec2(1.,0.)),c=hash(ij+vec2(0.,1.)),d=hash(ij+1.);
  return 6.*f*(1.-f)*vec2(mix(b-a,d-c,u.y),mix(c-a,d-b,u.x));
}

float sunSpots(vec2 cell,float rate){
 vec2 tile=floor(cell);
 float spots=0.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
   vec2 id=tile+vec2(i,j);
   float density=hash(id+19.);
   vec2 center=id+vec2(hash(id),hash(id+31.));
   vec2 d=(center-cell)*vec2(1.,.74+.8*hash(id+11.));
   float radius=.04+.14*pow(hash(id+55.),2.);
   spots+=step(1.-rate,density)*(.21+.79*hash(id+2.))*
          (1.-smoothstep(.12*radius,1.37*radius,length(d)));
 }
 return spots;
}
`;
function skin(texture,lids){
  const m=new T.MeshStandardMaterial({map:texture,roughness:.61});
  m.userData.lidPoints={value:lids.flatMap(l=>l.ring.map(p=>new T.Vector3(...p)))};
  m.onBeforeCompile=shader=>{
    shader.uniforms.lidPoints=m.userData.lidPoints;
    const vars="varying vec2 lashMask;varying float shelter;varying float visibility;varying vec3 localP; varying vec3 restN;\n";
    shader.vertexShader=vars+"attribute vec2 rootsLocal;attribute float mouthShade;attribute float exposureLocal;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\n localP=position;restN=normal;visibility=exposureLocal;shelter=mouthShade;lashMask=rootsLocal;");
    // Surface gradients in millimetres. Keep pigment and relief separate,
    // and attenuate subpixel features near the silhouette.
    shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_maps>",`
      #include <normal_fragment_maps>
      float footprint=max(length(dFdx(p)),length(dFdy(p)));
      float pores=1.-smoothstep(.10,.29,footprint);
      float vermilion=(1.-smoothstep(5.,11.,abs(y+68.)))*(1.-smoothstep(14.,24.,x))*smoothstep(80.,93.,p.z);
      vec2 grad=.024*1.35*slopeOfGrain(skinUV*1.35)+pores*.009*3.4*slopeOfGrain(skinUV*3.4);
      vec3 slope=vec3(grad,-.9*grad.x+.34*grad.y);
      vec2 ridge=.039*1.8*slopeOfGrain(vec2(p.x+.3*p.z,y*.25)*1.8);
      slope+=vermilion*vec3(ridge.x,.25*ridge.y,.3*ridge.x);
      vec3 delta=normalMatrix*slope;
      float amplitude=(1.-smoothstep(.28,.64,footprint))*(1.-cap);
      normal=normalize(normal-amplitude*(delta-normal*dot(normal,delta)));
    `);
    shader.fragmentShader=shader.fragmentShader.replace("#include <aomap_fragment>",`
      #include <aomap_fragment>
      float access=clamp(visibility,0.,1.);
      vec3 diffuseAccess=pow(vec3(access),vec3(1.13,1.48,1.55));
      reflectedLight.indirectDiffuse*=diffuseAccess;
      reflectedLight.indirectSpecular*=access;
      reflectedLight.directDiffuse*=mix(vec3(1.),diffuseAccess,.42);
      reflectedLight.directSpecular*=access*access*(1.-.79*ear)*(1.-.68*cavity);
    `);
    shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
      outgoingLight*=1.-vec3(.51,.64,.68)*smoothstep(.21,.95,shelter);
      #include <opaque_fragment>
    `);
    shader.fragmentShader=vars+"uniform mat3 normalMatrix;uniform vec3 lidPoints[112];\n"+noiseGLSL+pigmentGLSL+shader.fragmentShader.replace("#include <map_fragment>",`
      vec3 p=localP*1000.;
      float x=abs(p.x),y=p.y;
      vec2 skinUV=vec2(p.x-p.z*.9,p.y+.34*p.z);
      float noise=grain(skinUV*1.35);
      float flush=grain(skinUV*.17);
      vec3 tex=texture2D(map,vMapUv).rgb;
      vec3 low=textureLod(map,vMapUv,5.2).rgb;
      vec3 skinColor=vec3(.54,.259,.158);
            // Approximate broad lighting removal while keeping high-frequency
      // detail. Preserve the natural chroma of lips and eyebrows.
      float luma=dot(low,vec3(.27,.58,.15));
      float shade=clamp(pow(.293/max(luma,.045),.58),.72,1.62);
      float chroma=clamp((low.r-low.g)*4.,0.,1.);
      vec3 observed=tex*mix(1.,shade,.35+.65*chroma);
      observed*=1.-.19*smoothstep(.55,.92,tex.r)*exp(-x*x/360.);
      // Fade reference lash marks under the independently attached hairs.
      float lowerBed=exp(-pow(abs(y+6.5)/1.9,2.))*(1.-smoothstep(8.,14.,abs(x-31.5)));
      vec3 baseLid=textureLod(map,vMapUv,3.).rgb*mix(1.,shade,.35+.65*chroma);
      observed=mix(observed,baseLid,lowerBed*.88);
      float coverage=smoothstep(.045,.61,restN.z)*smoothstep(9.,49.,p.z)
       *(1.-smoothstep(43.,70.,x))*(1.-smoothstep(57.,72.,y))*smoothstep(-112.,-97.,y);
      // Do not duplicate sclera, iris or catchlights on lid geometry.
      float eye=length(vec2((x-31.5)/14.,(y+.9)/5.2));
      coverage*=smoothstep(.75,1.18,eye);
      float ear=smoothstep(64.,78.,x)*(1.-smoothstep(-5.,8.,y))*(1.-smoothstep(-3.,8.,p.z))
        *smoothstep(-42.,-26.,p.z)*smoothstep(-66.,-51.,y);
      vec3 fallback=mix(skinColor,vec3(.54,.24,.15),ear);
      vec2 patchUV=vec2(x-.79*p.z,y+.31*p.z);
      vec2 flow=vec2(grain(.08*patchUV),grain(.083*patchUV.yx+16.));
      vec2 sampleP=vec2(.391,.492)+.048*(2.*abs(fract(patchUV*.031+flow*.085+vec2(flush,noise)*.021)*2.-1.)-1.);
      vec3 variation=texture2D(map,sampleP).rgb/max(textureLod(map,sampleP,3.9).rgb,vec3(.06));
      fallback*=clamp(variation,vec3(.91),vec3(1.09))*(.789+.12*flush+.075*grain(p.yz*.56)+.07*flow.y);
      fallback*=.956+.088*grain(patchUV*1.94);
      fallback*=mix(vec3(1.),vec3(1.01,.969,.91),ear);
      vec2 dermis=vec2(p.z+.31*p.x,y-.19*p.z)+.62*flow;
      float marks=sunSpots(dermis*.214,.47)+.55*sunSpots(dermis*.53,.56);
      marks*=.39+.61*smoothstep(-86.,-36.,y);
      fallback*=exp(-vec3(.52,.86,.92)*marks);
      float cheek=smoothstep(29.,61.,x)*(1.-smoothstep(61.,81.,x))
        *smoothstep(3.,37.,p.z)*smoothstep(-99.,-52.,y)*(1.-smoothstep(5.,46.,y));
      fallback*=mix(vec3(1.),vec3(.75,.68,.63),cheek);
      vec3 pigment=mix(fallback,observed,coverage);
      float hairline=76.-.006*x*x-14.*smoothstep(45.,66.,x)-58.*(1.-smoothstep(-42.,43.,p.z));
      float cap=smoothstep(hairline-8.,hairline+9.,y+3.*flush+4.*noise)*(1.-smoothstep(74.,81.,x)) *smoothstep(-6.,10.,y);
      cap=max(cap,(1.-smoothstep(-74.,-40.,p.z))*smoothstep(-53.,-28.,y));
      pigment=mix(pigment,vec3(.024,.011,.007)*(.8+.3*noise),cap);
      pigment*=1.-.32*smoothstep(58.,85.,x)*smoothstep(-46.,16.,y);
      pigment*=1.-.33*(1.-smoothstep(-132.,-107.,y));
      pigment*=1.-.24*(1.-smoothstep(-124.,-96.,y))*smoothstep(-16.,49.,p.z);
      float cavity=(1.-smoothstep(.0,3.,abs(p.y+68.)))*(1.-smoothstep(16.,26.,x))*smoothstep(66.,88.,p.z);
      pigment*=1.-.25*cavity;
      pigment*=1.-.28*smoothstep(55.,80.,x)*(1.-smoothstep(-16.,0.,p.z))*smoothstep(-62.,-34.,y);
      pigment*=1.-.39*exp(-abs(y+41.)*.34)*(1.-smoothstep(11.,19.,x))*smoothstep(84.,95.,p.z);
      if(eye<1.85&&p.z>60.){
        int start=p.x<0.?0:56;
        float rimDistance=100.;
        for(int i=0;i<56;i++){
          vec3 a=lidPoints[start+i]*1000.,edge=lidPoints[start+(i+1)%56]*1000.-a,w=p-a;
          float t=clamp(dot(w,edge)/max(1.e-9,dot(edge,edge)),0.,1.);
          rimDistance=min(rimDistance,length(w-t*edge));
        }
        float upper=smoothstep(-2.,.3,y);
        float edgeColor=exp(-rimDistance*rimDistance*mix(.34,.207,upper));
        pigment=mix(pigment,mix(vec3(.214,.073,.051),vec3(.022,.011,.008),upper),edgeColor*.88);
      }
      pigment*=1.-.61*smoothstep(.14,.97,lashMask.x);
      pigment*=1.-.26*smoothstep(.025,.94,lashMask.y);
      diffuseColor.rgb=pigment*(.95+.09*noise);
    `).replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
      roughnessFactor=clamp(.61+.13*(noise-.5)+.1*(flush-.5)-.038*exp(-x*x/260.),.46,.76)+cap*.28+.17*ear;`);
  };
  return m;
}

export function eyeFrame(lid,fixation=[0,-.045,1.18]){
  if(!Array.isArray(fixation)||fixation.length!==3||!fixation.every(Number.isFinite)||
     !Array.isArray(lid?.center)||lid.center.length!==3||!lid.center.every(Number.isFinite)||
     fixation[2]<=lid.center[2])throw Error("Expected forward fixation in head space");
  const axis=new T.Vector3(...fixation).sub(new T.Vector3(...lid.center)).normalize();
  if(axis.z<.82)throw Error("Fixation exceeds neutral lid range");
  const right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),axis).normalize();
  const up=new T.Vector3().crossVectors(axis,right);
  return new T.Matrix3().set(...right.toArray(),...up.toArray(),...axis.toArray());
}

// Recessed iris in a virtual curved refracting shell. Surface geometry
// stays registered to the fitted rim. All optics use the same view ray.
function globe(lid,fixation,{wetness=1,reflectance=1,irisContrast=1}={},lidContact=0){
  return new T.ShaderMaterial({
    uniforms:{lidContact:{value:lidContact},optics:{value:new T.Vector3(wetness,reflectance,irisContrast)},light:{value:new T.Vector3()},side:{value:Math.sign(lid.center[0])},
      frame:{value:eyeFrame(lid,fixation)},
      border:{value:lid.ring.map(p=>new T.Vector3(...p).sub(new T.Vector3(...lid.center)).normalize())}},
    vertexShader:`varying vec3 e;varying vec3 localView;
    void main(){
      e=normal;
      vec4 p=modelViewMatrix*vec4(position,1.);
      localView=-p.xyz*normalMatrix;
      gl_Position=projectionMatrix*p;
    }`,
    fragmentShader:noiseGLSL+`
    varying vec3 e;varying vec3 localView;
    uniform vec3 light,optics;uniform float side,lidContact;uniform vec3 border[56];uniform mat3 frame;
    uniform mat3 normalMatrix;
    void main(){
      vec3 E=normalize(e),V=normalize(localView),L=normalize(light*normalMatrix);
      vec3 P=frame*E;
      vec2 uv=E.xy;
      float d=1.,rimY=0.,mass=0.;vec3 margin=vec3(0.);
      for(int i=0;i<56;i++){
        vec3 a=border[i],edge=border[(i+1)%56]-a,w=E-a;
        vec3 nearest=a+edge*clamp(dot(w,edge)/max(1.e-9,dot(edge,edge)),0.,1.);
        float gap=length(E-nearest);
        // Nearest-edge identity changes abruptly at the aperture
        // midline. Integrate rim height while preserving the true gap.
        d=min(d,gap);
        float weight=length(edge)/pow(.00018+gap*gap,2.);
        rimY+=weight*nearest.y;mass+=weight;margin+=nearest*weight;
      }
      float upper=smoothstep(-.137,.038,rimY/max(mass,.00001));
      float bulge=smoothstep(.74,.965,P.z);
      vec3 cornea=normalize(E+bulge*(transpose(frame)*vec3(P.xy*.94,0.)));
      vec3 ray=frame*refract(-V,cornea,1./1.336);
      float hit=clamp((P.z-.844)/max(.16,-ray.z),0.,.38);
      vec2 q=(P.xy+ray.xy*hit)/.369;
      float r=length(q),angle=atan(q.y,q.x);
      angle+=.019*grain(q*10.)+.008*sin(33.*angle+r*4.);
      vec2 spoke=vec2(cos(angle),sin(angle));
      float fibers=.38*grain(spoke*54.+r*4.+side*14.)+.37*grain(spoke*18.+r*7.-side*5.)+.25*grain(spoke*82.+r*9.);
      float crypt=grain(q*13.+side*4.);
      float ring=r+.062*(crypt-.5)+.04*(fibers-.5);
      fibers=clamp(.5+(fibers-.5)*optics.z,0.,1.);
      vec3 iris=mix(vec3(.032,.048,.041),vec3(.244,.255,.144),fibers);
      iris+=vec3(.118,.055,.009)*exp(-abs(ring-.51)*12.);
      iris*=1.-.78*smoothstep(.77,1.,ring);
      iris*=.58+.71*crypt;
      iris+=vec3(.117,.068,.009)*smoothstep(.5,.91,grain(spoke*5.+side*12.+r*2.))*(1.-smoothstep(.48,.84,r));
      iris=mix(vec3(.002,.001,.001),iris,smoothstep(.36,.457,r+.035*crypt));
      float inner=-uv.x*side;
      float corner=smoothstep(.39,.81,abs(uv.x));
      vec3 sclera=mix(vec3(.608,.545,.49),vec3(.452,.233,.178),corner);
      // Branching episcleral capillaries approach the limbus from the canthi.
      float veins=0.;
      for(int j=0;j<8;j++){
        float k=float(j)+11.*side+39.*sign(uv.x);
        float t=.77-abs(uv.x);
        float slope=hash(vec2(k,1.))-.52;
        float curve=.024*sin(38.*t+k)+.024*(grain(vec2(74.*t,k))-.5);
        float branch=uv.y+.107-.27*(hash(vec2(k,3.))-.5)-slope*t*1.3-curve;
        float twig=branch+(.22+.3*slope)*max(0.,t-.11);
        float width=.003+.006*smoothstep(.32,.73,abs(uv.x));
        veins+=exp(-abs(branch)/width)+.55*exp(-abs(twig)*172.);
      }
      sclera*=exp(-vec3(.05,.32,.33)*min(1.5,veins)*smoothstep(.32,.68,abs(uv.x)));
      float tear=smoothstep(.502,.747,inner+.026*grain(uv*27.)+.23*abs(uv.y+.12));
      vec3 c=mix(iris,sclera,smoothstep(.814,1.172,ring));
      float key=max(0.,dot(E,L));
      // Warm light reflected by the lower lid, with extra extinction at the upper fold.
      c*=.26+.295*key;
      c*=mix(vec3(1.,.84,.77),vec3(1.),smoothstep(.0,.156,d));
      c*=1.-.17*smoothstep(-.18,.095,uv.y);
      c*=1.-.63*smoothstep(-.08,.26,uv.y);
      c*=.42+.58*smoothstep(0.,mix(.117,.218,upper),d);
      c*=1.-.36*exp(-7.*d)*upper;
      c*=1.-.25*exp(-18.*abs(uv.y-.157));
      c*=.91+.14*grain(vec2(uv.x*18.+side,uv.y*15.));
      c*=1.-.35*corner;
      c=mix(c,vec3(.237,.081,.062)*(.47+.37*grain(uv*30.)),tear);
      c=mix(mix(vec3(.16,.044,.029),vec3(.028,.009,.005),upper),c,smoothstep(.0,.066,d));
      float waterEdge=.021+.014*grain(uv*19.+side);
      float wet=exp(-abs(d-waterEdge)*92.)*(1.-upper)*(.48+.89*tear);
      c+=optics.x*wet*vec3(.31,.235,.179)*(.24+1.13*key)*(.49+.42*grain(uv*28.));
      vec3 R=normalMatrix*reflect(-V,cornea);
      // Finite emitter and sky, in the same space as the moving key.
      // Integrate the panel footprint at subpixel scales, including profile.
      vec3 lamp=normalize(light+vec3(-side*.022,-.072,.14));
      vec3 U=normalize(cross(vec3(0.,1.,0.),lamp));
      vec3 W=cross(lamp,U);
      vec2 panel=vec2(dot(R,U),dot(R,W))/vec2(.177,.122);
      vec2 aa=max(fwidth(panel)*.53,vec2(.13));
      vec2 window=1.-smoothstep(1.-aa,1.+aa,abs(panel));
      // Feather a diffused softbox towards the corners rather than a square clipping mask.
      float spec=window.x*window.y*max(0.,dot(R,lamp))*(1.-smoothstep(.57,1.32,length(panel)));
      spec*=.64+.36*smoothstep(0.,aa.x+.07,abs(panel.x+.23));
      float fresnel=.021+.979*pow(1.-clamp(dot(V,cornea),0.,1.),5.);
      float cloud=smoothstep(-.12,.51,R.y)*(.62+.38*grain(R.xy*7.));
      float horizon=exp(-abs(R.y-.11)*12.);
      float footprint=smoothstep(.006,.089,d);
      vec3 sky=vec3(.53,.68,.9)*(cloud*1.38+.29*horizon);
      vec3 fill=normalize(vec3(-lamp.x,.11,.96));
      float bounce=pow(max(0.,dot(R,fill)),34.);
      // Broad secondary bounce reflected from the fill side. Preserve
      // the dependence on view, side of the key and corneal curvature.
      vec3 reflector=normalize(vec3(-lamp.x*1.5,.21,.76));
      float card=pow(max(0.,dot(R,reflector)),95.);
      // A diffuse side return remains visible when the key is occluded at oblique angles.
      vec3 returnLight=normalize(vec3(-lamp.x*2.2,.145,.52));
      float secondary=pow(max(0.,dot(R,returnLight)),164.);
      sky+=vec3(.94,.96,1.)*secondary*19.;
      sky+=vec3(.82,.9,1.)*(card*5.7+.72*bounce);
      float rEdge=length(q);
      float limbal=1.-smoothstep(.86,1.10,rEdge);
      // Upper daylight reflected in the dome, filtered by eyelid coverage.
      float strip=exp(-pow(abs(R.y-.22-.053*R.x)*9.,2.));
      float band=smoothstep(-.8,-.5,R.x)*(1.-smoothstep(.45,.84,R.x));
      sky+=vec3(1.5,1.82,2.02)*strip*band*(.53+.47*grain(R.xy*13.))*limbal;
      c*=1.-.18*upper*exp(-abs(d)*5.);
      float film=exp(-abs(d-waterEdge)*118.)*(1.-upper)*smoothstep(.1,.8,key);
      c+=optics.x*vec3(.76,.83,.88)*film*(.11+.25*grain(uv*24.));
      // A concave tear meniscus at the lower rim follows the posed eyelid.
      // Its reflected light changes with both the view and emitter direction.
      vec3 bridge=margin/max(mass,1.e-8)-E;
      bridge-=E*dot(E,bridge);
      vec3 strand=bridge/max(.0001,length(bridge));
      float wetWidth=mix(.018,.036,grain(vec2(uv.x*11.,side)));
      float roll=clamp(d/wetWidth,0.,1.);
      vec3 filmN=normalize(E+(roll-.47)*strand*1.23);
      vec3 filmR=normalMatrix*reflect(-V,filmN);
      float span=max(fwidth(d)*.58,.001);
      float liquid=(1.-smoothstep(wetWidth-span,wetWidth+span,d))*(1.-upper);
      // Soft contact follows the posed lid boundary. Keep the exposed pupil
      // and central corneal reflection intact even during a partial blink.
      float canopy=upper*exp(-d*4.2)*lidContact;
      c*=vec3(1.)-vec3(.58,.63,.66)*canopy;
      float filmLight=pow(max(dot(filmR,lamp),0.),14.)+.47*pow(max(dot(filmR,returnLight),0.),9.);
      c+=vec3(.88,.93,1.)*optics.x*liquid*(.019+.48*filmLight);
      // The upper lid and lashes interrupt the image of the softbox.
      float shelter=smoothstep(.015,.19,d+.016*grain(vec2(uv.x*39.+side*5.,uv.y*9.)));
      c+=optics.y*footprint*mix(1.,.28+.72*shelter,upper)*fresnel*(sky+vec3(1.,.96,.89)*(spec*11.+bounce*1.6));
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
}
function layeredGlobe(lid,fixation,{wetness=1,reflectance=1,irisContrast=1}={},lidContact=0,irisStructure=0){
  return new T.ShaderMaterial({
    uniforms:{irisStructure:{value:irisStructure},lidContact:{value:lidContact},eyeMM:{value:lid.radius*1000},optics:{value:new T.Vector3(wetness,reflectance,irisContrast)},light:{value:new T.Vector3()},side:{value:Math.sign(lid.center[0])},
      frame:{value:eyeFrame(lid,fixation)},
      border:{value:lid.ring.map(p=>new T.Vector3(...p).sub(new T.Vector3(...lid.center)).normalize())}},
    vertexShader:`varying vec3 e;varying vec3 localView;
    void main(){
      e=normal;
      vec4 p=modelViewMatrix*vec4(position,1.);
      localView=-p.xyz*normalMatrix;
      gl_Position=projectionMatrix*p;
    }`,
    fragmentShader:noiseGLSL+`
    varying vec3 e;varying vec3 localView;
    uniform vec3 light,optics;uniform float side;uniform vec3 border[56];uniform mat3 frame;
    uniform mat3 normalMatrix;
uniform float eyeMM,lidContact,irisStructure;
// Unpolarized, angle-dependent interface reflectance.
float interfaceR(vec3 I,vec3 N,float a,float b) {
 float ci=clamp(-dot(I,N),0.,1.);
 float ct=sqrt(max(0.,1.-(a*a)/(b*b)*(1.-ci*ci)));
 vec2 num=vec2(a,b)*ci-vec2(b,a)*ct, den=vec2(a,b)*ci+vec2(b,a)*ct;
 vec2 amp=num/max(den,vec2(.0001));
 return dot(amp,amp)*.5;
}
// Nearest intersection measured from the registered aperture, in mm.
float enterSurface(vec3 p,vec3 dir,vec3 center,float radius,out float discr) {
 vec3 offset=p-center;
 float b=dot(dir,offset);
 discr=b*b-dot(offset,offset)+radius*radius;
 return -b-sqrt(max(discr,0.));
}

    void main(){
      vec3 E=normalize(e),V=normalize(localView),L=normalize(light*normalMatrix);
      vec3 P=frame*E;
      vec2 uv=E.xy;
      float d=1.,rimY=0.,mass=0.;vec3 margin=vec3(0.);
      for(int i=0;i<56;i++){
        vec3 a=border[i],edge=border[(i+1)%56]-a,w=E-a;
        vec3 nearest=a+edge*clamp(dot(w,edge)/max(1.e-9,dot(edge,edge)),0.,1.);
        float gap=length(E-nearest);
        // Nearest-edge identity changes abruptly at the aperture
        // midline. Integrate rim height while preserving the true gap.
        d=min(d,gap);
        float weight=length(edge)/pow(.00018+gap*gap,2.);
        rimY+=weight*nearest.y;mass+=weight;margin+=nearest*weight;
      }
      float upper=smoothstep(-.137,.038,rimY/max(mass,.00001));
      vec3 inc=frame*(-V);
      vec3 pos=P*eyeMM;
      vec3 antCenter=vec3(0.,0.,eyeMM-6.43);
      vec3 postCenter=vec3(0.,0.,eyeMM-5.68);
      float antD,postD;
      vec3 entry=pos+inc*enterSurface(pos,inc,antCenter,7.80,antD);
      vec3 A=normalize(entry-antCenter);
      float dome=smoothstep(.0,7.,antD)*smoothstep(.0,1.25,entry.z-eyeMM+2.21)
                  *smoothstep(-.04,.055,dot(A,-inc)) * smoothstep(.64,.83,P.z);
      vec3 cornea=normalize(mix(E,transpose(frame)*A,dome));
      vec3 filmRay=refract(inc,A,1./1.336);
      vec3 stromaRay=refract(filmRay,A,1.336/1.376);
      vec3 exitP=entry+stromaRay*enterSurface(entry,stromaRay,postCenter,6.50,postD);
      vec3 B=normalize(exitP-postCenter);
      vec3 aqRay=refract(stromaRay,B,1.376/1.336);
      float valid=dome*smoothstep(0.,3.,postD)*smoothstep(.005,.10,-aqRay.z);
      float through=(1.-interfaceR(inc,A,1.,1.336))*(1.-interfaceR(filmRay,A,1.336,1.376))
                  *(1.-interfaceR(stromaRay,B,1.376,1.336));
      float t=clamp((exitP.z-eyeMM+1.93)/max(.005,-aqRay.z),0.,14.);
      vec2 q=(exitP.xy+t*aqRay.xy)/5.37;
      float r=length(q),angle=atan(q.y,q.x+.000001);
      vec2 spoke=vec2(cos(angle),sin(angle));
      vec2 pattern=spoke*(1.+.05*grain(q*6.));
      float fibers=.55*grain(pattern*19.+side*6.+r*.9)+.30*grain(pattern*39.-side*23.+r*2.)+.15*grain(pattern*68.+r*3.);
      float crypt=grain(q*8.+side*4.);
      float ring=r+.046*(crypt-.5)+.052*(fibers-.5);
      fibers=clamp(.5+(fibers-.5)*optics.z,0.,1.);
      vec3 iris=mix(vec3(.029,.045,.032),vec3(.238,.227,.13),fibers);
      float collar=.56+.13*(grain(spoke*9.+side)-.5);
      iris+=vec3(.139,.067,.021)*exp(-abs(ring-collar)*12.);
      iris*=.64+.65*crypt;
      if(irisStructure>0.){
        // Keep irregularity fixed in the refracted iris plane across views.
        float arc=grain(spoke*3.3+side*14.2);
        float fleck=grain(q*5.2+spoke*2.2+side*15.);
        float pigmentMask=smoothstep(.38,.51,r)*(1.-smoothstep(.78,.96,r));
        float gaps=smoothstep(.54,.82,fleck)*smoothstep(.27,.63,arc);
        iris*=mix(vec3(1.),vec3(.64+.53*arc,.70+.42*arc,.83+.28*arc)*(1.-.54*gaps),
          irisStructure*pigmentMask);
        iris+=irisStructure*pigmentMask*vec3(.105,.049,.008)*smoothstep(.53,.79,arc)*crypt;
        ring+=irisStructure*(.097*(arc-.5)+.064*(fleck-.5))*smoothstep(.63,1.,r);
      }
      iris*=1.-.76*smoothstep(.73,1.046,ring);
      float edge=max(.028,min(.086,fwidth(r)*.54));
      iris=mix(vec3(.0018,.0011,.001),iris,smoothstep(.366-edge,.366+edge,r+.011*crypt));
      // Iris scatters back through the aqueous and stroma. Incident angle
      // follows the refracted key and the posterior planar iris normal.
      vec3 into=refract(-frame*L,A,1./1.336);
      float lidShade=1.-.77*smoothstep(-.11,.19,uv.y+L.y*.19);
      float incident=lidShade*max(0.,-into.z)*smoothstep(-.08,.35,dot(frame*L,A));
      vec3 extinction=vec3(.008,.011,.019)*length(entry-exitP)+vec3(.004,.005,.006)*t;
      iris*=through*exp(-extinction)*(.23+.64*incident);

      float inner=-uv.x*side;
      float corner=smoothstep(.39,.81,abs(uv.x));
      vec3 sclera=mix(vec3(.608,.545,.49),vec3(.452,.233,.178),corner);
      // Branching episcleral capillaries approach the limbus from the canthi.
      float veins=0.;
      for(int j=0;j<8;j++){
        float k=float(j)+11.*side+39.*sign(uv.x);
        float t=.77-abs(uv.x);
        float slope=hash(vec2(k,1.))-.52;
        float curve=.024*sin(38.*t+k)+.024*(grain(vec2(74.*t,k))-.5);
        float branch=uv.y+.107-.27*(hash(vec2(k,3.))-.5)-slope*t*1.3-curve;
        float twig=branch+(.22+.3*slope)*max(0.,t-.11);
        float width=.003+.006*smoothstep(.32,.73,abs(uv.x));
        veins+=exp(-abs(branch)/width)+.55*exp(-abs(twig)*172.);
      }
      sclera*=exp(-vec3(.05,.32,.33)*min(1.5,veins)*smoothstep(.32,.68,abs(uv.x)));
      float tear=smoothstep(.502,.747,inner+.026*grain(uv*27.)+.23*abs(uv.y+.12));
      float key=max(0.,dot(E,L));
      float limbal=valid*(1.-smoothstep(.812,1.156,ring));
      sclera*=vec3(.37,.382,.396)+key*.38;
      sclera*=1.-.36*smoothstep(-.19,.19,uv.y);
      sclera*=1.-.42*corner;
      sclera*=.93+.115*grain(vec2(uv.x*29.+side,uv.y*32.));
      vec3 c=mix(sclera,iris,limbal);
      c*=mix(vec3(1.,.79,.72),vec3(1.),smoothstep(.0,.19,d));
      c*=.47+.53*smoothstep(0.,mix(.122,.216,upper),d);
      c*=1.-.39*exp(-8.*d)*upper;
      c=mix(c,vec3(.24,.085,.065)*(.47+.37*grain(uv*30.)),tear);
      c=mix(mix(vec3(.17,.055,.041),vec3(.024,.009,.004),upper),c,smoothstep(.0,.055,d));
      float waterEdge=.021+.014*grain(uv*19.+side);

      vec3 R=normalMatrix*reflect(-V,cornea);
      // Finite emitter and sky, in the same space as the moving key.
      // Integrate the panel footprint at subpixel scales, including profile.
      vec3 lamp=normalize(light+vec3(-side*.022,-.072,.14));
      vec3 U=normalize(cross(vec3(0.,1.,0.),lamp));
      vec3 W=cross(lamp,U);
      vec2 panel=vec2(dot(R,U),dot(R,W))/vec2(.177,.122);
      vec2 aa=max(fwidth(panel)*.53,vec2(.13));
      vec2 window=1.-smoothstep(1.-aa,1.+aa,abs(panel));
      // Feather a diffused softbox towards the corners rather than a square clipping mask.
      float spec=window.x*window.y*max(0.,dot(R,lamp))*(1.-smoothstep(.57,1.32,length(panel)));
      spec*=.64+.36*smoothstep(0.,aa.x+.07,abs(panel.x+.23));
      float fresnel=interfaceR(-V,cornea,1.,1.336);
      float cloud=smoothstep(-.12,.51,R.y)*(.62+.38*grain(R.xy*7.));
      float horizon=exp(-abs(R.y-.11)*12.);
      float footprint=smoothstep(.006,.089,d);
      vec3 sky=vec3(.53,.68,.9)*(cloud*1.38+.29*horizon);
      vec3 fill=normalize(vec3(-lamp.x,.11,.96));
      float bounce=pow(max(0.,dot(R,fill)),34.);
      // Broad secondary bounce reflected from the fill side. Preserve
      // the dependence on view, side of the key and corneal curvature.
      vec3 reflector=normalize(vec3(-lamp.x*1.5,.21,.76));
      float card=pow(max(0.,dot(R,reflector)),95.);
      // A diffuse side return remains visible when the key is occluded at oblique angles.
      vec3 returnLight=normalize(vec3(-lamp.x*2.2,.145,.52));
      float secondary=pow(max(0.,dot(R,returnLight)),164.);
      sky+=vec3(.94,.96,1.)*secondary*mix(2.5,19.,limbal);
      sky+=vec3(.82,.9,1.)*(card*mix(1.,5.7,limbal)+.72*bounce);
      // Upper daylight reflected in the dome, filtered by eyelid coverage.
      float strip=exp(-pow(abs(R.y-.22-.053*R.x)*9.,2.));
      float band=smoothstep(-.8,-.5,R.x)*(1.-smoothstep(.45,.84,R.x));
      sky+=vec3(1.5,1.82,2.02)*strip*band*(.53+.47*grain(R.xy*13.))*limbal;
      c*=1.-.18*upper*exp(-abs(d)*5.);
      float film=exp(-abs(d-waterEdge)*118.)*(1.-upper)*smoothstep(.1,.8,key);
      c+=optics.x*vec3(.76,.83,.88)*film*(.11+.25*grain(uv*24.));
      // A concave tear meniscus at the lower rim follows the posed eyelid.
      // Its reflected light changes with both the view and emitter direction.
      vec3 bridge=margin/max(mass,1.e-8)-E;
      bridge-=E*dot(E,bridge);
      vec3 strand=bridge/max(.0001,length(bridge));
      float wetWidth=mix(.018,.036,grain(vec2(uv.x*11.,side)));
      float roll=clamp(d/wetWidth,0.,1.);
      vec3 filmN=normalize(E+(roll-.47)*strand*1.23);
      vec3 filmR=normalMatrix*reflect(-V,filmN);
      float span=max(fwidth(d)*.58,.001);
      float liquid=(1.-smoothstep(wetWidth-span,wetWidth+span,d))*(1.-upper);
      // Soft contact follows the posed lid boundary. Keep the exposed pupil
      // and central corneal reflection intact even during a partial blink.
      float canopy=upper*exp(-d*4.2)*lidContact;
      c*=vec3(1.)-vec3(.58,.63,.66)*canopy;
      float filmLight=pow(max(dot(filmR,lamp),0.),14.)+.47*pow(max(dot(filmR,returnLight),0.),9.);
      float filmF=interfaceR(-V,filmN,1.,1.336);
      c+=vec3(.88,.93,1.)*optics.x*liquid*filmF*(.67+14.*filmLight);
      float shelter=smoothstep(.005,.135,d+.013*grain(vec2(uv.x*39.+side*5.,uv.y*9.)));
      c*=1.-fresnel*(1.-limbal);
      c+=optics.y*footprint*(1.-.63*canopy)*mix(1.,.15+.85*shelter,upper)*fresnel*(sky+vec3(1.,.96,.89)*spec*20.);

      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
}
export function follicleMask(face,follicles){
  const weights=new Float32Array(face.positions.length/3*2);
  const a=new T.Vector3();
  for(let i=0;i<face.positions.length;i+=3){
    a.fromArray(face.positions,i);
    if(Math.abs(a.y)>.014||a.z<.061||Math.abs(a.x)>.051)continue;
    let upper=1,lower=1;
    for(const {root,top} of follicles){
      const d=a.distanceToSquared(root);
      if(top)upper=Math.min(upper,d);else lower=Math.min(lower,d);
    }
    weights[i/3*2]=Math.exp(-upper/.00000145);
    weights[i/3*2+1]=Math.exp(-lower/.00000095);
  }
  return weights;
}
// Calculate a sparse rest-space field from the superior rim in metres.
export function upperLidFold(points,lids,amount){
  if(!Number.isFinite(amount)||amount<0||amount>1)throw Error("Invalid lid fold");
  if(!amount)return null;
  const field=[];
  for(const {center:[x,y,z],ring,radius} of lids){
    const upper=ring.filter(q=>q[1]>y);
    if(upper.length<3)continue;
    for(let i=0;i<points.length;i+=3){
      const u=(points[i]-x)/radius,v=points[i+1]-y,w=points[i+2]-z;
      if(Math.abs(u)>.82||v<=0||v>radius||w<radius*.5)continue;
      const q=upper.reduce((a,b)=>Math.abs(a[0]-points[i])<Math.abs(b[0]-points[i])?a:b);
      const h=(points[i+1]-q[1])/radius;
      if(h<=.11||h>=.75)continue;
      const roll=Math.exp(-(((h-.23)/.09)**2));
      const line=Math.exp(-(((h-.39-.065*u*Math.sign(x))/.09)**2));
      const dz=amount*radius*(.022*roll-.037*line)*(1-(u/.82)**2)**2;
      const clearance=Math.hypot(u*radius,v,w)-radius;
      if(clearance>.001)field.push([i+2,Math.max(-.45*clearance,dz)]);
    }
  }
  return (posed,blink)=>{for(const [i,d] of field)posed[i]+=d*(1-blink)**2};
}
export function portraitStage(canvas,character,uv,texture,{size=1100,flyawayControl=0,lids,fixation,volumeHair=false,lockVariation=.5,irisStructure=0,lidFold=0,fibreRoughness=0,lidContact=0,strandDispersion=0,layeredEyes=false,skinDiffusion=false,groomBind,refineSurface,physicalStage,groomControls=character.anatomy?.groom,skinControls=character.anatomy?.skin}={}){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(size,size,false);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.localClippingEnabled=true;
  const scene=new T.Scene(),head=new T.Group();
  scene.add(head);
  scene.background=new T.Color(0x4e5055);
  const wall=new T.Mesh(new T.PlaneGeometry(1.2,1.2),new T.ShaderMaterial({
    vertexShader:"varying vec2 t;void main(){t=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:noiseGLSL+`
      varying vec2 t;
      void main(){
        float light=.07+.164*exp(-16.*dot(t-vec2(.29,.58),t-vec2(.29,.58)))+.012*grain(t*35.)+.009*hash(gl_FragCoord.xy);
        gl_FragColor=vec4(light*vec3(1.,1.015,1.025),1.);
        #include <colorspace_fragment>
      }`
  }));
  wall.position.z=-.55;
  scene.add(wall);
  const camera=new T.PerspectiveCamera(19,1,.1,3);
  camera.position.set(0,-.016,1.055);
  const face=character.scene.meshes[0],geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(face.positions,3));
  geometry.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  const exposure=character.localVisibility??new Float32Array(face.positions.length/3).fill(1);
  if(exposure.length!==face.positions.length/3||!exposure.every(x=>Number.isFinite(x)&&x>=0&&x<=1))
    throw Error("Invalid local visibility");
  geometry.setAttribute("exposureLocal",new T.Float32BufferAttribute(exposure,1));
  const shade=character.shelter??new Float32Array(exposure.length);
  if(shade.length!==exposure.length||!shade.every(x=>Number.isFinite(x)&&x>=0&&x<=1))
    throw Error("Invalid oral shelter");
  geometry.setAttribute("mouthShade",new T.Float32BufferAttribute(shade,1));
  geometry.setIndex(face.indices);geometry.computeVertexNormals();
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  const surface=new T.Mesh(geometry,regionalSkin(skin(texture,lids),face,geometry,skinControls));
  surface.castShadow=surface.receiveShadow=true;
  if(character.oralLining){
    const {positions,indices}=character.oralLining;
    const lining=new T.BufferGeometry();
    lining.setAttribute("position",new T.Float32BufferAttribute(positions,3));
    lining.setIndex(indices);
    const backing=new T.Mesh(lining,new T.MeshBasicMaterial({color:0x260e0d,side:T.DoubleSide}));backing.name="restMucosa";head.add(backing);
  }
  // Clip only the underlying shoulder mesh inside the turned collar.
  const neckPlane=new T.Plane(new T.Vector3(0,1,.125),.141).normalize();
  const clip=neckPlane.clone();
  surface.material.clippingPlanes=[clip];
  surface.material.clipShadows=true;
  head.add(surface);
  sweater(head,{loft:character.anatomy?.body?.knitLoft,fold:character.anatomy?.body?.compression});
  const photo=texture.image,lookup=document.createElement("canvas");
  lookup.width=photo.width;lookup.height=photo.height;
  const ctx=lookup.getContext("2d");
  ctx.drawImage(photo,0,0);
  const rgb=ctx.getImageData(0,0,photo.width,photo.height).data;
  const brows=browFibres(face,uv,(u,v)=>{
    const k=4*(Math.floor((1-v)*photo.height)*photo.width+Math.floor(u*photo.width));
    if(!(u>=0&&u<1&&v>0&&v<=1))return 0;
    // Normalize against the nearby forehead to avoid growing more hairs
    // on the side in shadow in the frontal source.
    const above=k-4*photo.width*Math.round(.028*photo.height);
    const base=Math.max(86,rgb[Math.max(0,above)]);
    return Math.min(1,Math.max(0,(.75-rgb[k]/base)*2.28));
  });
  const jawRig=character.jaw&&oralRig(head,character.oralLining,character.jaw);
  // Reuse the sampling surface for small facial edits so triangle area
  // changes cannot advance the random stream for unrelated follicles.
  const sampling=groomBind?{...face,positions:groomBind}:face;
  if(groomBind&&(!Array.isArray(groomBind)||groomBind.length!==face.positions.length||
     !groomBind.every((v,i)=>Number.isFinite(v)&&Math.abs(v-face.positions[i])<=.005)))
    throw Error("Incompatible groom binding");
  const strands=groom(head,sampling,lids,321,brows,groomControls,volumeHair,lockVariation,strandDispersion,fibreRoughness,character.lashProfile==="tapered-v1",flyawayControl);
  // The shadow lives on the same triangle surface as the follicles.
  geometry.setAttribute("rootsLocal",new T.Float32BufferAttribute(follicleMask(face,strands.follicles),2));
  const materials=[];
  for(const lid of lids){
    const pos=lid.center,eyes=(layeredEyes?layeredGlobe:globe)(lid,fixation,character.anatomy?.contact,lidContact,irisStructure);
    materials.push(eyes);
    const ball=new T.Mesh(new T.SphereGeometry(.245*character.recipe.eyeSpacing,64,48),eyes);
    ball.position.fromArray(pos);
    head.add(ball);
  }
  const key=new T.DirectionalLight(0xfff7e9,2.15);
  key.castShadow=true;
  Object.assign(key.shadow.camera,{left:-.23,right:.23,top:.23,bottom:-.23,near:.1,far:2});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.radius=11;
  key.shadow.intensity=.78;
  key.shadow.normalBias=.00038;key.shadow.mapSize.set(2048,2048);
  const rim=new T.DirectionalLight(0xe3edff,1.65);
  rim.position.set(.6,.45,-.74);
  scene.add(key,rim,new T.HemisphereLight(0xfffaff,0xfbd2bc,1.54));
  if(character.pairedSkin!==undefined)bindPairedSkin(T,geometry,character.pairedSkin);
  const refreshSurface=refineSurface?.(T,geometry);
  const painted=surface.material;
  const dermal=skinDiffusion?installDermalPass(T,geometry,painted,size,clip):null;
  // Only trusted application code supplies a stage factory. Scene data
  // cannot name modules, paths or executable callbacks.
  const studio=physicalStage?.({T,scene,head,key,rim,painted,source:{face,uv,rgb,width:photo.width,height:photo.height}});
  if(character.pairedSkin!==undefined)installPairedSkin(painted);
  const clay=new T.MeshStandardMaterial({color:0xb29b86,roughness:.81,clippingPlanes:[clip],clipShadows:true});
  // Only geometric accessibility enters this diagnostic. No photo,
  // displacement noise, skin color, or hand-painted cavity darkening.
  clay.onBeforeCompile=shader=>{
    shader.vertexShader="attribute float exposureLocal;varying float accessClay;\n"+
      shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\n accessClay=exposureLocal;");
    shader.fragmentShader="varying float accessClay;\n"+shader.fragmentShader.replace("#include <aomap_fragment>",
      "#include <aomap_fragment>\n reflectedLight.indirectDiffuse*=accessClay;reflectedLight.directDiffuse*=mix(1.,accessClay,.4);");
  };
  const lashAttr=strands.lashMesh.geometry.attributes.position,restLashes=lashAttr.array.slice();
  const lashBinds=strands.lashGroups.map(({root,triangle})=>{
    const [a,b,c]=triangle.map(i=>new T.Vector3().fromArray(face.positions,i*3));
    return new T.Triangle(a,b,c).getBarycoord(root,new T.Vector3()).toArray();
  });
  const crease=upperLidFold(face.positions,lids,lidFold);
  function setPose({blink=0,closure=0,jaw=0,tongue=0,fixation:target=fixation}={}){
    const frames=lids.map(lid=>eyeFrame(lid,target));
    const posed=contactPose(face,lids,character.oralLining,{blink,closure,fixation:target,jaw,tongue,attachment:character.jaw});
    if(jawRig)jawRig(jaw*(1-closure),tongue);
    if(crease)crease(posed.positions,blink);
    if(refreshSurface)refreshSurface(posed.positions);
    else {
      geometry.attributes.position.array.set(posed.positions);
      geometry.attributes.position.needsUpdate=true;
      geometry.computeVertexNormals();
    }
    const offset=new T.Vector3(),pt=new T.Vector3();
    for(const [i,{root,triangle,first,count,top}] of strands.lashGroups.entries()){
      offset.copy(root).negate();
      triangle.forEach((id,j)=>offset.addScaledVector(pt.fromArray(posed.positions,id*3),lashBinds[i][j]));
      const r=top?blink*.91:0;
      for(let j=first;j<first+count;j++){
        pt.fromArray(restLashes,j*3).sub(root);
        const y=pt.y*Math.cos(r)-pt.z*Math.sin(r),z=pt.z*Math.cos(r)+pt.y*Math.sin(r);
        pt.set(pt.x,y,z).add(root).add(offset);
        lashAttr.setXYZ(j,pt.x,pt.y,pt.z);
      }
    }
    if(!blink&&!target)lashAttr.array.set(restLashes);
    lashAttr.needsUpdate=true;
    for(const [i,lid] of posed.lids.entries()){
      const path=new T.CatmullRomCurve3(lid.ring.map(p=>new T.Vector3(...p)),true);
      const line=strands.lidLines[i];
      line.geometry.dispose();
      line.geometry=new T.TubeGeometry(path,112,.00014,6,true);
      const u=materials[i].uniforms,origin=new T.Vector3(...lid.center);
      u.frame.value.copy(frames[i]);
      lid.ring.forEach((p,j)=>{
        painted.userData.lidPoints.value[i*56+j].fromArray(p);
        u.border.value[j].fromArray(p).sub(origin).normalize();
      });
    }
    activePose={blink,closure,jaw,tongue};return activePose;
  }
  let activePose={};
  return {head,renderer,...(painted.setPortraitTraits?{setPortraitTraits:painted.setPortraitTraits}:{}),browCount:brows.length,setPose,resetPose:()=>setPose(),setClay(enabled){
    surface.material=enabled?clay:painted;
  },setFixation(target){
    setPose({...activePose,fixation:target});
  },draw(angle,side=-1,zoom=1){
    camera.zoom=zoom;camera.updateProjectionMatrix();
    head.rotation.y=angle*Math.PI/180;
    head.updateMatrixWorld(true);
    clip.copy(neckPlane).applyMatrix4(head.matrixWorld);
    rim.position.x=-side*.6;
    key.position.set(side*.56,.42,.75);
    studio?.update();
    strands.illuminate(key.position,rim.position);
    for(const eyes of materials)eyes.uniforms.light.value.copy(key.position).normalize();
    if(surface.material===painted)dermal?.draw(renderer,camera,head,key,rim);
    renderer.render(scene,camera);
  },dispose(){
    studio?.dispose();
    dermal?.dispose();surface.material=painted;clay.dispose();
    head.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});
    wall.geometry.dispose();wall.material.dispose();key.shadow.dispose();texture.dispose();renderer.dispose();
  }};
}














// Deform in head coordinates. Slide each margin over its own sphere and
// extend the displacement into surrounding skin, tapering before the brow.
export function contactPose(face,lids,lining,{blink=0,closure=0,fixation,jaw=0,tongue=0,attachment}={}){
  if(![blink,closure,jaw,tongue].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error("Invalid contact pose");
  if(closure&&!lining)throw Error("Missing registered lip sections");
  const positions=face.positions.slice();
  const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  const posed=lids.map(({center,radius,ring})=>{
    const [cx,cy,cz]=center;
    const axis=fixation?eyeFrame({center},fixation).elements:null;
    const follow=axis?radius*(axis[5]+.038)*.49*(1-blink):0;
    const xs=ring.map(p=>p[0]),min=Math.min(...xs),max=Math.max(...xs);
    function move(x,y,z){
      if((!blink&&!follow)||x<=min||x>=max||z<cz||Math.abs(y-cy)>.016)return [x,y,z];
      const edges=[];
      for(let j=0;j<ring.length;j++){
        const a=ring[j],b=ring[(j+1)%ring.length];
        if((x<=a[0])!==(x<=b[0]))edges.push(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]));
      }
      if(edges.length!==2)return [x,y,z];
      const lo=Math.min(...edges),hi=Math.max(...edges);
      const span=hi-lo;
      if(span<=1e-10)return [x,y,z];
      const rel=Math.min(1,Math.max(0,(y-lo)/span));
      const dy=((.2-rel)*span*blink+follow*(.3+.7*rel*(1-blink))*smooth(span/.008)*smooth(Math.min(x-min,max-x)/.003))*smooth((z-cz)/.008)*
        (1-smooth((Math.max(0,y-hi,lo-y)-.0007)/.010));
      if(!dy)return [x,y,z];
      const d2=(y-cy)**2+(z-cz)**2;
      return [x,y+dy,cz+Math.sqrt(Math.max(0,d2-(y+dy-cy)**2))];
    }
    const seam=ring.map(p=>move(...p));
    // Equalize the compressed arc along each margin. Keeping all rest x
    // coordinates would collapse perpendicular edges at both canthi.
    if(face.indices&&(blink||follow)){
      const a=xs.indexOf(min),b=xs.indexOf(max);
      for(const dir of [-1,1]){
        const path=[{j:a,len:0}];
        for(let k=a;k!==b;){
          const j=(k+dir+ring.length)%ring.length;
          path.push({j,len:path.at(-1).len+Math.hypot(...ring[j].map((v,i)=>v-ring[k][i]))});
          k=j;
        }
        for(const {j,len} of path.slice(1,-1)){
          const [x,y,z]=ring[j];
          const xx=x+blink*(min+(max-min)*len/path.at(-1).len-x)*1.75;
          const corner=smooth(Math.min(len,path.at(-1).len-len)/(.052*radius));
          const yy=y+corner*(move(xx,y,z)[1]-y);
          seam[j]=[xx,yy,cz+Math.sqrt(Math.max(0,(x-cx)**2+(y-cy)**2+(z-cz)**2-(xx-cx)**2-(yy-cy)**2))];
        }
      }
    }
    if(blink||follow)for(let i=0;i<positions.length;i+=3){
      const x=positions[i];
      if(x>=min&&x<=max){
        const j=ring.findIndex(v=>Math.abs(x-v[0])<1e-9&&Math.abs(positions[i+1]-v[1])<1e-9&&Math.abs(positions[i+2]-v[2])<1e-9);
        const [xx,y,z]=j<0?move(x,positions[i+1],positions[i+2]):seam[j];
        positions[i]=xx;positions[i+1]=y;positions[i+2]=z;
      }
    }
    return {center,radius,ring:seam};
  });
  // The inner rim follows the globe exactly. Nearby creases can share the
  // same projected y, so the displacement field alone can fold a triangle
  // behind its neighbour. Hold the rim fixed and project only affected
  // tissue against signed area in the rest triangle's own tangent plane.
  if(face.indices&&(blink||fixation)){
    const p=face.positions,q=positions,index=face.indices;
    const free=new Set();
    for(const {center,ring,radius} of lids){
      const [x,y,z]=center;
      for(let i=0;i<p.length;i+=3){
        if(Math.abs(p[i]-x)>radius*1.4||Math.abs(p[i+1]-y)>radius*1.45||
           p[i+2]<z-.002)continue;
        if(!ring.some(v=>Math.abs(p[i]-v[0])<1e-9&&Math.abs(p[i+1]-v[1])<1e-9&&Math.abs(p[i+2]-v[2])<1e-9))
          free.add(i);
      }
    }
    const constraints=[],neighbours=new Map();
    for(const i of free)neighbours.set(i,[]);
    for(let n=0;n<index.length;n+=3){
      const i=3*index[n],j=3*index[n+1],k=3*index[n+2];
      const a=+free.has(i),b=+free.has(j),c=+free.has(k);
      if(!a&&!b&&!c)continue;
      for(const [r,s] of [[i,j],[j,k],[k,i]]){
        const d=1/Math.max(1e-10,(p[r]-p[s])**2+(p[r+1]-p[s+1])**2+(p[r+2]-p[s+2])**2);
        if(free.has(r))neighbours.get(r).push({s,d});
        if(free.has(s))neighbours.get(s).push({s:r,d});
      }
      const x=p[j]-p[i],y=p[j+1]-p[i+1],z=p[j+2]-p[i+2];
      const u=p[k]-p[i],v=p[k+1]-p[i+1],w=p[k+2]-p[i+2];
      const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
      const area=nx*nx+ny*ny+nz*nz;
      if(area>=1e-22)constraints.push({i,j,k,a,b,c,nx,ny,nz,area});
    }
    for(let pass=0;pass<28;pass++)for(const [r,links] of neighbours){
      let x=0,y=0,z=0,sum=0;
      for(const {s,d} of links){
        sum+=d;
        x+=d*(q[s]-p[s]);y+=d*(q[s+1]-p[s+1]);z+=d*(q[s+2]-p[s+2]);
      }
      if(sum){
        q[r]=p[r]+x/sum;q[r+1]=p[r+1]+y/sum;q[r+2]=p[r+2]+z/sum;
      }
    }
    for(let pass=0;pass<600;pass++){
      let worst=1;
      for(const {i,j,k,a,b,c,nx,ny,nz,area} of constraints){
        const x=q[j]-q[i],y=q[j+1]-q[i+1],z=q[j+2]-q[i+2];
        const u=q[k]-q[i],v=q[k+1]-q[i+1],w=q[k+2]-q[i+2];
        const dot=nx*(y*w-z*v)+ny*(z*u-x*w)+nz*(x*v-y*u);
        if(dot>=.28*area)continue;
        worst=Math.min(worst,dot/area);
        const jx=v*nz-w*ny,jy=w*nx-u*nz,jz=u*ny-v*nx;
        const kx=ny*z-nz*y,ky=nz*x-nx*z,kz=nx*y-ny*x;
        const ix=-jx-kx,iy=-jy-ky,iz=-jz-kz;
        const denom=a*(ix*ix+iy*iy+iz*iz)+b*(jx*jx+jy*jy+jz*jz)+c*(kx*kx+ky*ky+kz*kz);
        if(denom<=0)throw Error("Degenerate lid neighbourhood");
        const gain=(.28*area-dot)/denom;
        if(a){q[i]+=gain*ix;q[i+1]+=gain*iy;q[i+2]+=gain*iz;}
        if(b){q[j]+=gain*jx;q[j+1]+=gain*jy;q[j+2]+=gain*jz;}
        if(c){q[k]+=gain*kx;q[k+1]+=gain*ky;q[k+2]+=gain*kz;}
      }
      if(worst>.23)break;
    }
  }
  // This is compression from registered rest, never a speech solution.
  if(closure){
    const q=lining.positions;
    if(q.length!==714||!q.every(Number.isFinite))throw Error("Invalid oral strip");
    for(let i=0;i<positions.length;i+=3){
      const x=positions[i],y=positions[i+1],z=positions[i+2];
      if(x<q[0]-.003||x>q.at(-3)+.003||Math.abs(y-q[1])>.011)continue;
      const u=Math.max(0,Math.min(118,(x-q[0])*118/(q.at(-3)-q[0]))),k=Math.min(117,Math.floor(u)),j=k*6,t=u-k;
      const depth=z-((1-t)*q[j+2]+t*q[j+8]+lining.recessMm*.001);
      const offset=y-((1-u/118)*(q[1]+q[4])+u/118*(q[709]+q[712]))*.5;
      const w=closure*(1-smooth((Math.abs(offset)-.0025)/.005))*
        (1-smooth((Math.abs(depth)-.0035)/.005))*(1-smooth(Math.max(q[0]-x,x-q.at(-3))/.003));
      positions[i+1]-=.90*w*offset;
    }
  }
  if(jaw||tongue){
    if(!attachment||attachment.weights.length*3!==positions.length)throw Error("Missing jaw attachment");
    const [,cy,cz]=attachment.pivot;
    for(let i=0;i<positions.length;i+=3){
      if(attachment.response)for(let n=i;n<i+3;n++)positions[n]+=attachment.response[n]*jaw*(1-closure);
      const theta=jaw*(1-closure)*.122*attachment.weights[i/3];
      const lift=.0023*jaw*(1-closure)*Math.exp(-((positions[i]/.021)**2)-(((positions[i+1]-cy+.041)/.010)**2))*smooth((positions[i+2]-cz-.07)/.012);
      positions[i+1]+=lift*(1-attachment.weights[i/3]);
      if(!theta)continue;
      const y=positions[i+1]-cy,z=positions[i+2]-cz;
      positions[i+1]=cy+Math.cos(theta)*y-Math.sin(theta)*z;
      positions[i+2]=cz+Math.sin(theta)*y+Math.cos(theta)*z;
    }
  }
  if(!positions.every(Number.isFinite))throw Error("Invalid pose positions");
  return {positions,lids:posed};
}


// An estimated dental arcade for the registered portrait. Coordinates derive
// from the resting commissures. Keep upper arch stationary through opening.
export function oralRig(head,lining,attachment){
  const q=lining.positions;
  const dx=(q.at(-3)-q[0])/2;
  const x=(q.at(-3)+q[0])/2,y=(q[355]+q[358])/2,z=q[356]+lining.recessMm*.001;
  const cavity=new T.Group(),jaw=new T.Group();
  cavity.position.set(x,y,z);
  head.add(cavity);cavity.add(jaw);
  jaw.position.fromArray(attachment.pivot).sub(cavity.position);
  const color=(base,roughness)=>new T.MeshStandardMaterial({color:base,roughness,side:T.DoubleSide});
  const enamel=color(0x998671,.39),gum=color(0x803d37,.52),muscle=color(0x763335,.45);
  function part(parent,geometry,material,center){
    const obj=new T.Mesh(geometry,material);obj.position.set(...center);
    if(parent===jaw)obj.position.sub(jaw.position);
    parent.add(obj);return obj;
  }
  function oval(parent,mat,center,size){
    const ob=part(parent,new T.SphereGeometry(1,36,20),mat,center);
    ob.scale.set(...size);return ob;
  }
  // Occlusion falls with distance from the lip opening. A narrow opening
  // admits less diffuse light. Keep translucency gradients on the geometry.
  const aperture={value:0};
  for(const mat of [enamel,gum,muscle]){
    mat.onBeforeCompile=shader=>{
      shader.uniforms.mouthOpen=aperture;
      shader.vertexShader="varying vec3 bite;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\n bite=position;");
      shader.fragmentShader="uniform float mouthOpen;varying vec3 bite;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
        float facing=clamp(normal.z,0.,1.);
        float relief=.61+.39*smoothstep(-.002,.002,bite.z);
        float scatter=.74+.24*max(0.,normal.z);
        outgoingLight*=relief*scatter*(.16+.67*mouthOpen)*(.61+.39*facing);
        #include <opaque_fragment>`);
    };
  }
  const wall=oval(cavity,new T.MeshBasicMaterial({color:0x180807,side:T.DoubleSide}),[0,-.006,-.03],[dx*1.17,.021,.019]);
  wall.material.side=T.BackSide;
  oval(cavity,gum,[0,.008,-.024],[dx*.9,.005,.013]);
  for(const lower of [false,true]){
    const group=lower?jaw:cavity,sign=lower?-1:1;
    const path=t=>[dx*.94*Math.sin(t),sign*.009,-.011-dx*.92*(1-Math.cos(t))-(lower?.0017:0)];
    const arch=new T.CatmullRomCurve3(Array.from({length:17},(_,i)=>new T.Vector3(...path((i-8)*.18))));
    part(group,new T.TubeGeometry(arch,64,.0034,10,false),gum,[0,0,0]);
    for(const dir of [-1,1]){
      let a=0;
      for(const w of (lower?[.26,.27,.30,.29,.29]:[.34,.29,.29,.27,.27])){
        const angle=dir*(a+w*.5);a+=w;
        const [tx,,tz]=path(angle);
        const height=(lower?.007:.009)*(1-.1*Math.sin(angle*angle));
        const g=new T.BoxGeometry(w*dx*.92,height,.0046,8,8,6),p=g.attributes.position;
        for(let i=0;i<p.count;i++){
          const half=[w*dx*.46,height/2,.0023],v=new T.Vector3().fromBufferAttribute(p,i),base=v.clone();
          for(let j=0;j<3;j++)base.setComponent(j,T.MathUtils.clamp(v.getComponent(j),-half[j]+.00094,half[j]-.00094));
          const u=v.sub(base).setLength(.00094).add(base);
          p.setXYZ(i,u.x*(1-.14*sign*u.y/height),u.y,u.z-.00058*(u.x/half[0])**2);
        }
        g.computeVertexNormals();
        const tooth=part(group,g,enamel,[tx,sign*height*.5+(lower?-.00325:-.0019)+.00055*Math.sin(6*angle)*dir+.00016*Math.cos(12*angle),tz]);
        // Fade diffuse light along the curved arcade into the oral cavity.
        const access=.98-.63*Math.sin(angle)**2;
        const rgb=[];
        for(let i=0;i<p.count;i++){
          const surface=access*(.85+.16*Math.cos(4*p.getX(i)/w/dx))*(.89-.16*sign*p.getY(i)/height);
          rgb.push(surface,surface*.98,surface*.95);
        }
        enamel.vertexColors=true;
        g.setAttribute("color",new T.Float32BufferAttribute(rgb,3));
        tooth.receiveShadow=true;
        tooth.rotation.y=angle;tooth.rotation.z=.018*Math.sin(9*angle);
      }
    }
  }
  const tongue=oval(jaw,muscle,[0,-.009,-.031],[dx*.69,.006,.014]);
  const coords=tongue.geometry.attributes.position;
  for(let i=0;i<coords.count;i++){
    const x=coords.getX(i),y=coords.getY(i),z=coords.getZ(i);
    coords.setY(i,y*(1-.09*Math.exp(-110*x*x)+.011*Math.sin(x*65)*Math.cos(z*39)));
  }
  tongue.geometry.computeVertexNormals();
  const rest=tongue.position.clone();
  const backing=head.children.find(o=>o.name==="restMucosa");
  cavity.visible=false;
  return (open,lift)=>{
    aperture.value=Math.sqrt(open);cavity.visible=open>0;
    if(backing)backing.visible=!cavity.visible;
    jaw.rotation.x=.122*open;
    tongue.position.copy(rest);tongue.position.y+=.004*open*lift;
    tongue.rotation.x=-.23*open*lift;
  };
}


// Diffuse-only transport in view space. The buffer stores the directional
// cosines for the two lamps plus visibility. Depth is in the separate Z map.
// No color from the camera or other mesh is ever diffused into the skin.
function installDermalPass(T,geometry,painted,size,clip){
  const target=new T.WebGLRenderTarget(size,size,{depthTexture:new T.DepthTexture(size,size),minFilter:T.NearestFilter,magFilter:T.NearestFilter});
  const light0={value:new T.Vector3()},light1={value:new T.Vector3()};
  const field=new T.ShaderMaterial({
    uniforms:{light0,light1},clipping:true,clippingPlanes:[clip],
    vertexShader:`
      #include <clipping_planes_pars_vertex>
      varying vec3 outward;
      varying float acc;
      attribute float exposureLocal;
      void main(){
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        outward=normalMatrix*normal;
        acc=exposureLocal;
        gl_Position=projectionMatrix*mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader:`
      #include <clipping_planes_pars_fragment>
      varying vec3 outward;
      varying float acc;
      uniform vec3 light0,light1;
      void main(){
        #include <clipping_planes_fragment>
        vec3 n=normalize(outward);
        gl_FragColor=vec4(max(0.,dot(n,light0)),max(0.,dot(n,light1)),acc,1.);
      }`
  });
  const skinOnly=new T.Scene(),specimen=new T.Mesh(geometry,field);
  specimen.matrixAutoUpdate=false;
  skinOnly.add(specimen);
  const prior=painted.onBeforeCompile;
  const depthParams={value:new T.Vector4()};
  const energy0={value:new T.Color()},energy1={value:new T.Color()};
  painted.onBeforeCompile=function(shader,r){
    prior.call(this,shader,r);
    Object.assign(shader.uniforms,{depthParams,energy0,energy1,light0,light1,fluxMap:{value:target.texture},dermalDepth:{value:target.depthTexture}});
    shader.fragmentShader=`
      uniform sampler2D fluxMap,dermalDepth;
      uniform vec4 depthParams;
      uniform vec3 energy0,energy1,light0,light1;
      vec3 flux(vec3 v){return (energy0*v.r+energy1*v.g)*(.58+.42*v.b);}
      // Integrate an RGB diffusion profile over the visible surface.
      // Reject distant depth layers instead of wrapping highlights over edges.
      vec3 scatterSkin(float viewDepth,float spread){
        vec2 center=gl_FragCoord.xy*depthParams.w;
        vec3 centerFlux=flux(texture2D(fluxMap,center).rgb);
        vec3 weighted=centerFlux*vec3(.08,.22,.65);
        vec3 norm=vec3(.08,.22,.65);
        for(int j=0;j<24;j++){
          float stepIndex=float(j)+.5;
          float radius=.24*stepIndex*spread;
          float phase=2.39996323*stepIndex;
          vec2 uv=center+vec2(cos(phase),sin(phase))*(.001*radius*depthParams.z/viewDepth);
          float z=texture2D(dermalDepth,uv).x;
          float depth=depthParams.x*depthParams.y/(depthParams.y-z*(depthParams.y-depthParams.x));
          float dz=(depth-viewDepth)*1000.;
          float dist=length(vec2(radius,dz))/spread;
          vec3 weights=(exp(-dist*vec3(.67,1.58,2.5))+.42*exp(-dist*vec3(2.9,4.3,6.2)))*float(z<1.)*(1.-smoothstep(2.,5.,abs(dz)));
          weighted+=weights*flux(texture2D(fluxMap,uv).rgb);
          norm+=weights;
        }
        return weighted/norm;
      }
    `+shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      vec2 tissueUV=vec2(bindPoint.x+.49*bindPoint.z,bindPoint.y-.24*bindPoint.z);
      float capillary=grain(tissueUV*.088+2.1*flow)-.5;
      float oilField=grain(tissueUV*.42+3.*field)-.5;
      float unmasked=(1.-cap)*(1.-cavity)*(1.-browZone)*(1.-smoothstep(.15,.9,lashMask.x));
      float malar=exp(-pow(abs(x-38.)/21.,2.)-pow(abs(y+25.)/18.,2.))*smoothstep(15.,52.,p.z);
      float moisture=clamp(.17+.56*sebaceous+.24*eyeArea+.31*lipRegion+.38*oilField+.21*capillary,.0,1.);
      roughnessFactor=mix(roughnessFactor,clamp(.676-.263*moisture-.078*noise+.055*flush+.067*ear,.37,.82),unmasked*(.32+.23*(1.-moisture)));
      float perfusion=.12+.56*malar+.27*ear+.14*sebaceous+.37*capillary;
      diffuseColor.rgb*=exp(unmasked*(vec3(.034,-.079,-.095)*perfusion+vec3(.122,.03,.002)*capillary));
    `).replace('#include <lights_physical_fragment>',`
      #include <lights_physical_fragment>
      material.specularColor=mix(material.specularColor,vec3(.035+.006*moisture),unmasked);
    `).replace('#include <aomap_fragment>',`
      #include <aomap_fragment>
      float spread=clamp(.9+.24*perfusion-.26*eyeArea+.25*ear,.55,1.4);
      vec3 remote=scatterSkin(vViewPosition.z,spread);
      vec3 expected=energy0*max(0.,dot(normal,light0))+energy1*max(0.,dot(normal,light1));
      vec3 trueFlux=reflectedLight.directDiffuse*3.14159265/max(diffuseColor.rgb,vec3(.01));
      // Preserve shadow caster occlusion including the groom.
      vec3 visibilityRatio=clamp((trueFlux+.12)/(expected+.12),vec3(.0),vec3(1.));
      vec3 filtered=remote*visibilityRatio/max(.58+.42*visibility,.58);
      vec3 scatterWeight=vec3(.77,.49,.34)*unmasked*(1.-.35*lipRegion);
      reflectedLight.directDiffuse=mix(reflectedLight.directDiffuse,filtered*diffuseColor.rgb*.318309886,scatterWeight);
    `);
  };
  return {draw(renderer,camera,head,key,rim){
    specimen.matrix.copy(head.matrixWorld);specimen.matrixWorldNeedsUpdate=true;
    camera.updateMatrixWorld(true);
    light0.value.copy(key.position).transformDirection(camera.matrixWorldInverse);
    light1.value.copy(rim.position).transformDirection(camera.matrixWorldInverse);
    energy0.value.copy(key.color).multiplyScalar(key.intensity);
    energy1.value.copy(rim.color).multiplyScalar(rim.intensity);
    depthParams.value.set(camera.near,camera.far,camera.projectionMatrix.elements[5]*.5,1/size);
    const prev=renderer.getRenderTarget();
    try{renderer.setRenderTarget(target);renderer.render(skinOnly,camera)}
    finally{renderer.setRenderTarget(prev)}
  },dispose(){target.dispose();field.dispose()}};
}
