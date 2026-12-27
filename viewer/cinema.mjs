// A finite, fully deterministic shutter. No history buffer, so a camera cut
// and a seek render exactly like a sequential export. Each sample sees its own
// geometry, light and shadow map, including areas revealed by moving objects.
const radians = Math.PI / 180;
const pixel = [[1,-3],[-1,3],[5,1],[-3,-5],[-5,5],[-7,-1],[3,7],[7,-7]];
const count = pixel.length;
function disk(n) {
  const angle = n * 2.399963229728653;
  const r = Math.sqrt((n + .5) / count);
  return [r * Math.cos(angle), r * Math.sin(angle)];
}

// Translate the camera parallel to its image plane. Off-axis projection
// keeps a point at the focus distance stationary for every aperture sample.
export function lensSample(camera, radius, distance, look, index, width, height) {
  const [u,v] = disk((3 * index) % count);
  const x = u * look.aperture * radius, y = v * look.aperture * radius;
  const focus = radius * (distance + look.focus);
  if (!(focus > 0)) throw Error("Focus plane must lie ahead of the lens");
  camera.translateX(x);
  camera.translateY(y);
  const p = camera.projectionMatrix.elements;
  p[8] -= p[0] * x / focus + pixel[index][0] / (8 * width);
  p[9] -= p[5] * y / focus + pixel[index][1] / (8 * height);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

// Three studio cards and a ceiling diffuser in linear scene-referred RGB.
// PMREM convolves the cards with authored surface roughness and clearcoat.
function cards(T) {
  const w = 512, h = 256, data = new Float32Array(w*h*4);
  function panel(x,y,w,h) {
    return Math.max(0,Math.min(1, 5*(1-Math.max(Math.abs(x/w), Math.abs(y/h)))));
  }
  for(let j=0;j<h;j++) for(let i=0;i<w;i++) {
    const x=i/w, y=j/h;
    const left = 6.8*panel(x-.19,y-.62,.045,.27);
    const edge = 10*panel(x-.68,y-.55,.016,.235);
    const top = 2.8*panel(x-.51,y-.84,.28,.076);
    const gray = .045 + .11*y + .065*Math.exp(-110*(y-.52)**2);
    data.set([gray+left+edge*.62+top,gray*1.07+left*.94+edge*.8+top,
      gray*1.25+left*.82+edge+top,1],(j*w+i)*4);
  }
  const env=new T.DataTexture(data,w,h,T.RGBAFormat,T.FloatType);
  env.mapping=T.EquirectangularReflectionMapping;
  env.needsUpdate=true;
  return env;
}

const vertexShader = `
varying vec2 coord;
void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`;

// The transparent WebGL target contains premultiplied RGB. Composite before
// integration so thin silhouettes and translucent edges stay in linear light.
const integrate = `
uniform sampler2D sampleImage;
uniform float weight;
uniform float warmth;
uniform float angle;
varying vec2 coord;
void main() {
  vec4 c=texture2D(sampleImage,coord);
  vec2 p=(coord-0.5)*vec2(1.777778,1.);
  vec2 spill=p-vec2(.32*sin(angle),.19);
  vec3 hue=mix(vec3(.32,.57,.94),vec3(1.,.65,.38),.21+.20*warmth);
  vec3 bg=vec3(.002,.003,.006)
         + vec3(.008,.015,.029)*exp(-2.75*dot(p,p))
         + hue*.042*exp(-4.4*dot(spill,spill))
         + vec3(.009,.011,.019)*exp(-55.*pow(abs(p.y+.30),2.));
  vec3 radiance=c.rgb + (1.-c.a)*bg;
  gl_FragColor=vec4(clamp(radiance,vec3(0.),vec3(128.))*weight,1.);
}`;

// Preserve the highlight energy above display white and diffuse a small
// fraction in a downsampled separable filter before the final ACES transform.
const blur = `
uniform sampler2D inputImage;
uniform vec2 axis;
uniform float threshold;
varying vec2 coord;
void main() {
  vec3 col=vec3(0.);
  float sum=0.;
  for(int i=-6;i<=6;i++){
    float d=float(i);
    float k=exp(-.075*d*d);
    vec3 c=texture2D(inputImage,coord+d*axis).rgb;
    col+=k*max(vec3(0.),c-vec3(threshold));
    sum+=k;
  }
  gl_FragColor=vec4(col/sum,1.);
}`;
const resolve = `
uniform sampler2D integrated;
uniform sampler2D highlights;
uniform float strength;
varying vec2 coord;
void main() {
  vec3 c=texture2D(integrated,coord).rgb;
  if(strength>0.) c+=strength*.28*texture2D(highlights,coord).rgb;
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createCinema(T,renderer) {
  if (!renderer.extensions.has("EXT_color_buffer_float") && !renderer.extensions.has("EXT_color_buffer_half_float"))
    throw Error("Cinematic delivery requires a floating point color buffer");
  const owned=[];
  const own=value=>{owned.push(value);return value;};
  const env=own(cards(T));
  const buffer=depthBuffer=>own(new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer}));
  const sample=buffer(true), linear=buffer(false), horizontal=buffer(false), glow=buffer(false);
  const quadCamera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  function pass(fragmentShader,values,extra={}) {
    const uniforms=Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}]));
    return own(new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
      depthTest:false,depthWrite:false,toneMapped:false,...extra}));
  }
  const add=pass(integrate,{sampleImage:sample.texture,weight:1/count,warmth:0,angle:0},
    {transparent:true,blending:T.AdditiveBlending,premultipliedAlpha:true});
  const spread=pass(blur,{inputImage:linear.texture,axis:new T.Vector2(),threshold:1});
  const display=pass(resolve,{integrated:linear.texture,highlights:glow.texture,strength:0},{toneMapped:true});
  const quad=new T.Mesh(own(new T.PlaneGeometry(2,2)),add);
  quad.frustumCulled=false;
  const screen=new T.Scene();
  screen.add(quad);
  function draw(model,frame,w,h,cameraFor,check) {
    const {root,key,rim,fill,center,r}=model;
    const old={ exposure:renderer.toneMappingExposure,auto:renderer.autoClear,env:root.environment,
      rotation:root.environmentRotation.y,intensity:root.environmentIntensity,
      key:key.intensity,fill:fill.intensity,rim:rim.intensity,keyColor:key.color.clone(),
      rimColor:rim.color.clone(),keyPos:key.position.clone(),rimPos:rim.position.clone(),
      ground:model.ground.visible,shadow:key.shadow.radius };
    const gw=Math.ceil(w/4),gh=Math.ceil(h/4);
    sample.setSize(w,h);linear.setSize(w,h);
    if(frame.look.bloom>0){horizontal.setSize(gw,gh);glow.setSize(gw,gh);}
    try {
      root.environment=env;
      model.ground.visible=true;
      renderer.setRenderTarget(linear);
      renderer.clear();
      quad.material=add;
      for(let i=0;i<count;i++) {
        const delta=((i+.5)/count-.5)*frame.look.shutter/360;
        const f=delta===0 ? frame : frame.subframe(delta);
        const p=f.look;
        if (i===0 || delta!==0) {
          model.transform(f.pose);
          for (const m of model.parts.values()) m.visible=!m.userData.hidden;
        }
        const lens=cameraFor(f,w,h);
        lensSample(lens,r,f.camera.distance,p,i,w,h);
        const yaw=p.keyYaw*radians, pitch=p.keyPitch*radians;
        const [u,v]=disk((5*i+1)%count);
        const width=p.softness*.27;
        key.position.setFromSphericalCoords(5*r, Math.PI/2-pitch+v*width, yaw+u*width).add(center);
        key.shadow.radius=1+2*p.softness;
        key.color.setRGB(
          1+Math.min(0,p.warmth)*.42,1-.12*Math.abs(p.warmth),1-Math.max(0,p.warmth)*.5);
        key.intensity=p.key*2.45;
        rim.position.setFromSphericalCoords(5*r,1.1,yaw+Math.PI).add(center);
        rim.color.setRGB(.66+.29*p.warmth,.80+.12*p.warmth,1);
        rim.intensity=p.rim*2.1;
        fill.intensity=p.fill*1.18;
        root.environmentIntensity=p.reflections;
        root.environmentRotation.y=yaw+Math.PI/4;
        renderer.setRenderTarget(sample);
        renderer.shadowMap.needsUpdate=true;
        renderer.autoClear=true;
        renderer.render(root,lens);
        check();
        add.uniforms.weight.value=p.exposure/count;
        add.uniforms.warmth.value=p.warmth;
        add.uniforms.angle.value=yaw;
        renderer.setRenderTarget(linear);
        renderer.autoClear=false;
        renderer.render(screen,quadCamera);
      }
      renderer.autoClear=true;
      if(frame.look.bloom>0) {
        quad.material=spread;
        spread.uniforms.inputImage.value=linear.texture;
        spread.uniforms.axis.value.set(1/gw,0);
        spread.uniforms.threshold.value=.7;
        renderer.setRenderTarget(horizontal);
        renderer.render(screen,quadCamera);
        spread.uniforms.inputImage.value=horizontal.texture;
        spread.uniforms.axis.value.set(0,1/gh);
        spread.uniforms.threshold.value=0;
        renderer.setRenderTarget(glow);
        renderer.render(screen,quadCamera);
      }
      renderer.setRenderTarget(null);
      renderer.toneMappingExposure=1;
      quad.material=display;
      display.uniforms.strength.value=frame.look.bloom;
      renderer.render(screen,quadCamera);
      check();
    } finally {
      renderer.setRenderTarget(null);
      renderer.autoClear=old.auto;
      renderer.toneMappingExposure=old.exposure;
      renderer.shadowMap.needsUpdate=true;
      root.environment=old.env;
      root.environmentIntensity=old.intensity;
      root.environmentRotation.y=old.rotation;
      key.intensity=old.key; fill.intensity=old.fill; rim.intensity=old.rim;
      key.position.copy(old.keyPos); rim.position.copy(old.rimPos);
      key.color.copy(old.keyColor); rim.color.copy(old.rimColor);
      key.shadow.radius=old.shadow;
      model.ground.visible=old.ground;
    }
  }
  return {draw,dispose(){for(const item of owned)item.dispose();}};
}
