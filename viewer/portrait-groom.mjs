import * as T from "three";
const V=T.Vector3;
const clamp=t=>Math.min(1,Math.max(0,t));
function generator(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
// Sample actual posterior triangles in proportion to their surface area.
// The taper at the mastoid avoids seeding ear lobes and exposed neck.
export function posteriorRoots(face,count,rand,sites){
  const candidates=[];
  let area=0;
  for(let i=0;i<face.indices.length;i+=3){
    const tri=face.indices.slice(i,i+3).map(k=>new V().fromArray(face.positions,k*3));
    if(tri.some(q=>q.z>-.032||q.y>.028||q.y<-.085||Math.abs(q.x)>.075))continue;
    const size=new T.Triangle(...tri).getArea();
    if(size>0)candidates.push({tri,limit:area+=size,triangle:i/3});
  }
  if(!area)throw Error("Missing posterior scalp");
  const ears=earClearance(face);
  const roots=[];
  for(let i=0;i<count*35&&roots.length<count;i++){
    let lo=0,hi=candidates.length-1;
    const target=area*rand();
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(candidates[mid].limit<target)lo=mid+1;
      else hi=mid;
    }
    const [a,b,c]=candidates[lo].tri;
    const u=Math.sqrt(rand()),v=rand();
    const p=a.clone().multiplyScalar(1-u).addScaledVector(b,u*(1-v)).addScaledVector(c,u*v);
    const margin=p.y+.054-7.3*p.x*p.x-.004*Math.cos(126*p.x+.3)-.003*Math.cos(239*p.x);
    if(margin<.014*rand()-.006||p.z>-.047&&p.y<-.018)continue;
    if(sites)sites.push({id:"nape-"+roots.length,triangle:candidates[lo].triangle,mesh:face.id,weights:[1-u,u*(1-v),u*v]});
    roots.push(p);
  }
  if(roots.length!==count)throw Error("Insufficient posterior scalp coverage");
  return roots;
}

// Two longitudinal lobes on the strand tangent. Use camera-space light
// vectors so a change of key or orbit moves the highlights independently.

// Longitudinal reflection, direct transmission and internal reflection.
// Coefficients use the existing shaft pigment as a broadband absorption
// estimate, not measured optical constants. No screen-space coordinates.
const fiberLighting=`
  uniform highp sampler3D volume;
  uniform float fibreRoughness;
  uniform vec3 low,span;
  uniform float stepM;
  float escapeFiber(vec3 ray){
    vec3 dir=normalize(ray*normalMatrix);
    vec3 start=(position-low)/span;
    vec3 stepUV=stepM*dir/span;
    float depth=0.;
    for(int i=0;i<7;i++){
      vec3 uv=start+(float(i)+.51)*stepUV;
      if(any(lessThan(uv,vec3(0.)))||any(greaterThan(uv,vec3(1.))))break;
      depth+=texture(volume,uv).r;
    }
    return .16+.84*exp(-depth*.88);
  }

  attribute vec3 axis;
  uniform vec3 key,rim;
  uniform float density,wear;
  varying vec4 fiber;
  float peak(float d,float width){
    float x=d/width;
    return exp(-0.5*x*x);
  }
  vec3 scatter(vec3 V,vec3 L,vec3 T,vec3 N,float width,vec3 pigment){
    float u=clamp(dot(T,L),-.999,.999);
    float v=clamp(dot(T,V),-.999,.999);
    float a=sqrt(1.-u*u), b=sqrt(1.-v*v);
    float phi=clamp((dot(V,L)-u*v)/(a*b),-1.,1.);
    float halfangle=.5*(asin(u)+asin(v));
    float crossAngle=max(.24,cos(.5*(asin(u)-asin(v))));
    float same=sqrt(.5+.5*phi);
    // Schlick at the air-keratin interface, IOR 1.55
    float F=.04652+.95348*pow(max(0.,1.-crossAngle*same),5.);
    vec3 sigma=-log(clamp(pigment*3.4,vec3(.0001),vec3(.91)))*.5;
    vec3 attenuation=exp(-sigma/crossAngle);
    vec3 reflection=vec3(F*same*peak(halfangle+.083,width)*.105/width);
    vec3 transmission=(1.-F)*(1.-F)*attenuation*peak(halfangle-.041,width*.65)*exp(-5.*(1.+phi));
    vec3 internal=(1.-F)*(1.-F)*F*attenuation*attenuation*peak(halfangle-.124,width*1.86)*same;
    float exposure=smoothstep(-.23,.98,dot(N,L));
    return a*(exposure*(pigment+.60*reflection+2.5*internal)+(.24+.76*exposure)*transmission);
  }
  void main(){
    vec4 mv=modelViewMatrix*vec4(position,1.);
    vec3 T=normalize(normalMatrix*axis);
    vec3 N=normalize(normalMatrix*(position-vec3(0.,.018,-.006)));
    vec3 V=normalize(-mv.xyz);
    float width=.111+.073*wear+.027*sin(dot(position,vec3(199.,97.,174.)));
    float bundle=sin(dot(position,vec3(184.,-73.,129.))+2.2*sin(position.x*98.));
    width+=fibreRoughness*(.076+.054*bundle+.022*sin(41.*color.r+position.z*197.));
    vec3 lit=color.rgb*.43+escapeFiber(key)*scatter(V,key,T,N,width,color.rgb)*vec3(1.14,1.06,1.)+
      escapeFiber(rim)*scatter(V,rim,T,N,width,color.rgb)*vec3(.65,.74,.83);
    fiber=vec4(lit,color.a*density);
    gl_Position=projectionMatrix*mv;
  }
`;

function fiberVolume(geo,profile){
  geo.computeBoundingBox();
  const bounds=geo.boundingBox.clone().expandByScalar(.004);
  const dims=bounds.getSize(new V()), cell=Math.max(dims.x,dims.y,dims.z)/80;
  const low=bounds.min;
  const size=dims.clone().divideScalar(cell).ceil();
  const X=size.x,Y=size.y,Z=size.z;
  const a=new Float32Array(X*Y*Z);
  const data=geo.attributes.position.array;
  const w=geo.attributes.color.array;
  const dia=(profile.diameter||55)*1e-6;
  const start=new V(),delta=new V(),pt=new V();
  for(let i=0;i<data.length;i+=6){
    start.fromArray(data,i);delta.fromArray(data,i+3).sub(start);
    const len=delta.length(),n=Math.max(1,Math.ceil(len/cell*1.6));
    const amount=Math.min(1,w[i/3*4+3])*dia*len/(n*cell*cell);
    for(let j=0;j<n;j++){
      pt.copy(start).addScaledVector(delta,(j+.5)/n).sub(low).divideScalar(cell).floor();
      a[pt.x+X*(pt.y+Y*pt.z)]+=amount;
    }
  }
  const bytes=Uint8Array.from(a,t=>Math.round(255*Math.min(1,t)));
  const volume=new T.Data3DTexture(bytes,X,Y,Z);
  volume.format=T.RedFormat;volume.minFilter=volume.magFilter=T.LinearFilter;
  volume.unpackAlignment=1;volume.needsUpdate=true;
  geo.addEventListener('dispose',()=>volume.dispose());
  return {volume:{value:volume},low:{value:low},span:{value:size.multiplyScalar(cell)},stepM:{value:cell}};
}
function fiberMaterial(geo,opacity,key,rim,profile){
  const p=geo.attributes.position.array,tangent=new Float32Array(p.length);
  const a=new V(),b=new V(),t=new V();
  for(let j=0;j<p.length;j+=6){
    a.fromArray(p,j);b.fromArray(p,j+3);
    if(j>=6&&a.equals(t.fromArray(p,j-3)))a.fromArray(p,j-6);
    if(j+6<p.length&&b.equals(t.fromArray(p,j+6)))b.fromArray(p,j+9);
    t.subVectors(b,a).normalize();
    t.toArray(tangent,j);t.toArray(tangent,j+3);
  }
  geo.setAttribute("axis",new T.BufferAttribute(tangent,3));
  return new T.ShaderMaterial({
    transparent:true,depthWrite:opacity>.5,vertexColors:true,
    uniforms:{...(profile?.volumeHair?{...fiberVolume(geo,profile),fibreRoughness:{value:profile.fibreRoughness??0}}:{}),key:{value:key},rim:{value:rim},density:{value:opacity},wear:{value:profile?profile.weathering:-1}},
    vertexShader:profile?.volumeHair?fiberLighting:`
      attribute vec3 axis;
      uniform vec3 key,rim;
      uniform float density,wear;
      varying vec4 fiber;
      float lobe(vec3 T,vec3 H,float offset,float width){
        float x=dot(T,H)+offset;
        return exp(-x*x*width);
      }
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        vec3 T=normalize(normalMatrix*axis);
        vec3 N=normalize(normalMatrix*(position-vec3(0.,.018,-.006)));
        vec3 V=normalize(-mv.xyz);
        float k=smoothstep(-.35,.91,dot(N,key));
        float r=smoothstep(-.19,.94,dot(N,rim));
        float diff=sqrt(max(0.,1.-dot(T,key)*dot(T,key)));
        vec3 H=normalize(V+key);
        vec3 lit=color.rgb*(.4+.79*k*diff+.55*r);
        // Broader highlights on weathered regions. Tie variation to the
        // local lock in object space so highlights do not glitter on orbit.
        float spread=wear<0.?1.:.76-.32*wear+.13*sin(dot(position,vec3(184.,78.,132.)));
        lit+=spread*k*(vec3(.037,.032,.028)*lobe(T,H,.078,95.*spread)+color.rgb*1.1*lobe(T,H,-.16,26.*spread));
        lit+=spread*r*vec3(.055,.061,.071)*lobe(T,normalize(V+rim),.056,49.*spread);
        fiber=vec4(lit,color.a*density);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`varying vec4 fiber;
      void main(){
        if(fiber.a<.015)discard;
        gl_FragColor=fiber;
        #include <colorspace_fragment>
      }`
  });
}
function batch(key,rim,profile){
  const points=[],colors=[];
  return {
    segment(a,b,c,d=c,alpha=1,end=alpha){
      points.push(...a.toArray(),...b.toArray());
      colors.push(...c.toArray(),alpha,...d.toArray(),end);
    },
    object(opacity){
      const geo=new T.BufferGeometry();
      geo.setAttribute("position",new T.Float32BufferAttribute(points,3));
      geo.setAttribute("color",new T.Float32BufferAttribute(colors,4));
      const mat=key?fiberMaterial(geo,opacity,key,rim,profile):new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity,depthWrite:opacity>.5});
      return new T.LineSegments(geo,mat);
    }
  };
}
// Infer a swept clearance envelope from the widest lateral helix vertices.
// Elevate guides smoothly across it rather than cutting individual fibers.
export function earClearance(face){
  const ears=[[],[]],p=face.positions;
  let halfWidth=0;
  for(let i=0;i<p.length;i+=3)if(Math.abs(p[i+1])<.07)halfWidth=Math.max(halfWidth,Math.abs(p[i]));
  for(let i=0;i<p.length;i+=3){
    if(Math.abs(p[i+1])<.07&&Math.abs(p[i])>halfWidth*.925)ears[Number(p[i]>0)].push([p[i+1],p[i+2]]);
  }
  return ears.map(samples=>{
    if(!samples.length)throw Error("Unregistered lateral envelope");
    const z=samples.map(q=>q[1]),min=Math.min(...z),max=Math.max(...z);
    return {top:Math.max(...samples.map(q=>q[0]))+halfWidth*.12,
      z:(min+max)/2,radius:(max-min)/2+halfWidth*.3,inner:halfWidth*.68};
  });
}
function clearGuide(point,envelopes,fringe=0){
  const {top,z,radius,inner}=envelopes[Number(point.x>0)];
  const h=clamp(1-((point.z-z)/radius)**2);
  const w=clamp((Math.abs(point.x)-inner)/.012)*h;
  const dy=top-point.y-fringe;
  point.y+=w*w*(3-2*w)*.5*(dy+Math.sqrt(dy*dy+.000016));
}
// Project to a smooth vertical envelope fitted to the outer rim. A uniform
// ceiling crushes every nearby lock onto the same shelf. Instead keep room
// between layers and follow the rounded helix as the hair falls behind it.
export function sweepHelix(point,ears,phase,layer){
  const ear=ears[Number(point.x>0)],r=ear.radius;
  const f=(point.z-ear.z)/r;
  if(Math.abs(f)>1.65||Math.abs(point.x)<=ear.inner)return;
  const floor=ear.top-r*(.205+.42*(f-.075)**2);
  const lock=r*(.028+.19*layer+.021*Math.sin(f*3+phase));
  const dy=floor+lock-point.y;
  const span=r*(.105+.18*layer);
  const shape=t=>t*t*(3-2*t);
  const gate=shape(clamp((1.65-Math.abs(f))/.86))*shape(clamp((Math.abs(point.x)-ear.inner)/.009));
  point.y+=gate*.5*(dy+Math.hypot(dy,span));
}
// Fine down ahead of each helix grows from its own small scalp strip.
// Keep the random sequence independent of the swept crown and bun.
export function templeRoots(face,seed=87){
  const rand=generator(seed),roots=[],ears=earClearance(face);
  const p=face.positions;
  for(let i=0;i<face.indices.length;i+=3){
    const [a,b,c]=face.indices.slice(i,i+3).map(k=>new V().fromArray(p,k*3));
    const ear=ears[Number(a.x>0)];
    if(Math.abs(a.x)<ear.inner-.01||Math.abs(a.y)>.05||Math.abs(a.z-ear.z)>.065)continue;
    const count=Math.floor(new T.Triangle(a,b,c).getArea()*1580000+rand());
    for(let k=0;k<count;k++){
      const u=Math.sqrt(rand()),v=rand();
      const r=a.clone().multiplyScalar(1-u).addScaledVector(b,u*(1-v)).addScaledVector(c,u*v);
      const f=(r.z-ear.z)/ear.radius;
      if(Math.abs(r.x)<ear.inner||f<.39||f>1.08)continue;
      const h=(r.y-ear.top+.005)/.018;
      if(Math.abs(h)>.94||rand()>Math.exp(-(((f-.69-.15*h)/.24)**2+((h-.31)/.62)**2)))continue;
      roots.push(r);
    }
  }
  return roots;
}
// Short swept locks start on the scalp immediately above each helix. They
// occupy the space between the skin and the bulk of the combed-back hair.
// Keep them on a separate stream so the part and silhouette remain stable.
export function temporalLocks(face,seed,density,sites){
  const rng=generator(seed^0x7127),ears=earClearance(face),locks=[];
  for(let i=0;i<face.indices.length;i+=3){
    const tri=face.indices.slice(i,i+3).map(k=>new V().fromArray(face.positions,k*3));
    const [a,b,c]=tri,ear=ears[Number(a.x>0)];
    if(Math.abs(a.x)<ear.inner-.011||Math.abs(a.y-ear.top)>.029||Math.abs(a.z-ear.z)>ear.radius*1.55)continue;
    const count=Math.ceil(new T.Triangle(a,b,c).getArea()*1450000);
    for(let k=0;k<count;k++){
      const u=Math.sqrt(rng()),v=rng(),w=[1-u,u*(1-v),u*v];
      const p=a.clone().multiplyScalar(w[0]).addScaledVector(b,w[1]).addScaledVector(c,w[2]);
      const depth=(p.z-ear.z)/ear.radius,along=(p.y-ear.top)/ear.radius;
      if(Math.abs(p.x)<ear.inner||depth<-.91||depth>1.19||along<-.21||along>.38)continue;
      const height=along+.058*Math.cos(7*depth)+.034*Math.cos(17*depth);
      const taper=clamp((depth+.91)*3)*clamp((1.19-depth)*3)*clamp((.38-along)*7)*clamp((height+.26)*6);
      const choose=rng(),id="temple-"+i/3+"-"+k;
      if(choose>=taper*density)continue;
      const path=generator(seed^Math.imul(63997,i+1)^Math.imul(k+1,95173));
      const side=Math.sign(p.x),length=ear.radius*(.31+.84*path());
      const lift=ear.radius*(.09+.26*path()),bend=ear.radius*(.12*path()-.055);
      const s=side*(.006+.009*path());
      const start=p.clone().add(new V(s*.68,-lift*.64,-length*.19));
      const mid=p.clone().add(new V(s,-lift*.92+bend,-length*.65));
      const end=p.clone().add(new V(s*.68,-lift,-length));
      end.x*=1-.11*clamp((ear.z-end.z)/ear.radius-.55);
      const curve=new T.CubicBezierCurve3(p,start,mid,end);
      const points=[p];
      const phase=path()*6.28,layer=path()**2*.77;
      for(let j=1;j<=19;j++){
        const t=j/19,q=curve.getPoint(t);
        q.y+=.0011*Math.sin(t*8+depth*7+phase)*Math.sin(t*Math.PI);
        sweepHelix(q,ears,phase,layer);
        if(j<4)q.lerp(p,(4-j)*.22);
        points.push(q);
      }
      sites?.push({id,triangle:i/3,mesh:face.id,weights:w});
      locks.push({id,points,tone:.008+.023*path()**2,alpha:.16+.67*path()});
    }
  }
  return locks;
}
// The medial canthus follows the fitted rim, independent of iris gaze.
// The outer tip tucks into the corner. The short axis points outwards.
export function canthusFrame({center,ring}){
  if(!Array.isArray(ring)||ring.length!==56||!ring.every(p=>p.length===3&&p.every(Number.isFinite)))throw Error("Invalid medial rim");
  const sign=Math.sign(center[0]);
  const origin=new V(...center);
  const point=ring.reduce((a,b)=>sign*a[0]<sign*b[0]?a:b);
  const radial=new V(...point).sub(origin),radius=radial.length();
  if(!(radius>0&&Number.isFinite(radius)&&sign*radial.x<0&&radial.z>0))throw Error("Invalid medial rim");
  const normal=radial.normalize();
  const tangent=new V(normal.z,0,-normal.x).normalize();
  normal.addScaledVector(tangent,sign*.044).addScaledVector(new V(0,1,0),.004).normalize();
  tangent.set(normal.z,0,-normal.x).normalize();
  const vertical=new V().crossVectors(normal,tangent);
  const rotation=new T.Matrix4().makeBasis(tangent,vertical,normal);
  return {position:origin.addScaledVector(normal,radius*.992),rotation,radius};
}
// Locate the anterior lid ridge on the actual fitted triangles. The
// globe contact loop sits several mm behind the eyelash follicles.
export function eyelashAnchors(face,{center,ring},count=244){
  if(!Number.isSafeInteger(count)||count<=0||!Number.isFinite(center[0])||ring.length!==56)
    throw Error("Invalid eyelash sampling");
  const side=Math.sign(center[0]);
  const {positions:p,indices:idx}=face;
  const verts=[];
  for(let i=0;i<p.length;i+=3)verts.push(new V().fromArray(p,i));
  const strip=[];
  for(let i=0;i<idx.length;i+=3){
    const ids=[idx[i],idx[i+1],idx[i+2]];
    if(ids.some(j=>Math.abs(verts[j].x-center[0])<.017&&Math.abs(verts[j].y-center[1])<.01&&verts[j].z>center[2]))strip.push(ids);
  }
  const anchors=[],rand=generator(side>0?133:237);
  const points=ring.map(pt=>new V(...pt));
  const left=Math.min(...points.map(a=>a.x)),right=Math.max(...points.map(a=>a.x));
  for(const top of [true,false]){
    const n=top?count:Math.round(count*.55);
    for(let i=0;i<n;i++){
      const x=left+(right-left)*(.053+.894*(i+rand())/n);
      const lateral=side*(x-center[0])/.013;
      if(lateral<-.68)continue;
      const cut=[];
      for(let j=0;j<points.length;j++){
        const a=points[j],b=points[(j+1)%points.length];
        if((a.x<=x)!==(b.x<=x))cut.push(a.clone().lerp(b,(x-a.x)/(b.x-a.x)));
      }
      if(cut.length!==2)continue;
      cut.sort((a,b)=>a.y-b.y);
      const mid=(cut[0].y+cut[1].y)/2;
      let lo=Infinity,hi=-Infinity;
      const segments=[];
      for(const ids of strip){
        const hits=[];
        for(let k=0;k<3;k++){
          const a=verts[ids[k]],b=verts[ids[(k+1)%3]];
          if((a.x<=x)!==(b.x<=x))hits.push(a.clone().lerp(b,(x-a.x)/(b.x-a.x)));
        }
        if(hits.length!==2)continue;
        for(const v of hits){
          if(v.z<cut[+top].z-.0005)continue;
          if(v.y>mid)lo=Math.min(lo,v.y);
          else hi=Math.max(hi,v.y);
        }
        segments.push({ids,hits});
      }
      const inset=.00016+.00039*rand();
      const y=top?lo+inset:hi-inset;
      let root,triangle;
      for(const {ids,hits:[a,b]} of segments){
        if((a.y<=y)===(b.y<=y))continue;
        const v=a.clone().lerp(b,(y-a.y)/(b.y-a.y));
        if(v.z>cut[+top].z&&(!root||v.z>root.z)){root=v;triangle=ids;}
      }
      if(root)anchors.push({root,triangle,top,lateral,u:i/n});
    }
  }
  return anchors;
}
// Sample actual eyebrow follicles inside the registered brow bands.
// UV darkness only determines density. Each root moves with a triangle.
export function browFibres(face,uv,darkness,seed=378){
  const rand=generator(seed),out=[],idx=face.indices,p=face.positions;
  for(let i=0;i<idx.length;i+=3){
    const ids=[idx[i],idx[i+1],idx[i+2]];
    if(!ids.some(j=>p[j*3+2]>.043&&p[j*3+1]>.005&&p[j*3+1]<.029))continue;
    const tri=new T.Triangle(...ids.map(j=>new V().fromArray(p,3*j)));
    const normal=tri.getNormal(new V());
    if(normal.z<.28)continue;
    const n=Math.floor(tri.getArea()*4700000+rand());
    for(let j=0;j<n;j++){
      const a=Math.sqrt(rand()),b=rand(),weights=[1-a,a*(1-b),a*b];
      const interp=(arr,stride,k)=>ids.reduce((x,id,h)=>x+weights[h]*arr[id*stride+k],0);
      const root=new V(...[0,1,2].map(k=>interp(p,3,k)));
      const x=Math.abs(root.x),height=root.y;
      const band=.017-.005*((x-.031)/.021)**2;
      if(x<.012||x>.055||height<.007||Math.abs(height-band)>.006)continue;
      const ink=darkness(interp(uv,2,0),interp(uv,2,1));
      if(!(ink>0)||rand()>ink*clamp((.006-Math.abs(height-band))/.003))continue;
      const u=clamp((x-.012)/.043),sign=Math.sign(root.x);
      const slope=.28+.69*Math.exp(-u*9)-1.01*u*u+(rand()-.5)*.64;
      const tangent=new V(sign,slope,0).projectOnPlane(normal).normalize();
      const length=.0021+.0037*rand();
      const control=root.clone().addScaledVector(tangent,length*.45).addScaledVector(normal,.0011);
      control.y+=.00056;
      const end=root.clone().addScaledVector(tangent,length).addScaledVector(normal,.00052);
      out.push({root,control,end,ids});
    }
  }
  return out;
}
export function groomProfile(options={}){
  return profile({density:[1,.5,1.5],diameter:[70,30,120],curl:[1,0,2],
    cluster:[.55,0,1],weathering:[.32,0,1],gray:[.035,0,1]},options);
}
// Caliber modulates projected subpixel coverage. A single line is still
// a rendering guide, not a measured individual fiber. Keep independent
// random streams so editing one population does not resample another.
export function shaftState(spec,seed,index){
  const rng=generator(Math.imul(index+1,0x713ad0d)^seed);
  const diameter=spec.diameter*(.74+(.22*rng()+.3*rng()));
  const gray=rng()<spec.gray;
  return {diameter,gray,coverage:1-Math.exp(-1.8*diameter/70),
    weathering:spec.weathering*(.38+.62*rng()),bend:spec.curl*(.62+.76*rng()),pigmentLoss:gray?.14+.48*rng()**2:0};
}
function tint(color,state){
  return state.gray?color.lerp(new T.Color(.26,.235,.205),state.pigmentLoss):color;
}

// Sample a comb along the hairline in angular coordinates. Adjacent roots
// interpolate the same guides, but unequal part widths and a second scale
// keep the procession of highlights from tracing a repeated sine wave.
export function sweepField(seed){
  const rng=generator(seed^0x51fb);
  const locks=[];
  for(let a=-Math.PI-.3;a<Math.PI+.6;a+=.066+.21*rng()){
    locks.push({a,twist:(rng()-.5)*.165,phase:rng()*6.28,wave:4+rng()*6,
      rise:(rng()-.5)*.006,depth:(rng()-.5)*.09,bend:(rng()-.5)*.086});
  }
  return a=>{
    if(!Number.isFinite(a)||Math.abs(a)>Math.PI)throw Error("Invalid scalp azimuth");
    const j=locks.findIndex(l=>l.a>=a),l=locks[j-1],r=locks[j];
    const f=(a-l.a)/(r.a-l.a),w=f*f*(3-2*f);
    const mix=k=>l[k]+(r[k]-l[k])*w;
    const phase=l.phase+w*Math.atan2(Math.sin(r.phase-l.phase),Math.cos(r.phase-l.phase));
    return {phase,twist:mix("twist"),wave:mix("wave"),rise:mix("rise"),depth:mix("depth"),
      bend:mix("bend"),part:(w-f)*(r.a-l.a)};
  };
}

export function groom(head,face,eyes,seed=321,brows=[],options,volumeHair=false,lockVariation=.5,strandDispersion=0,fibreRoughness=0,softRim=false,flyawayControl=0){
  if(!Number.isFinite(strandDispersion)||strandDispersion<0||strandDispersion>1)throw Error("Invalid strand dispersion");
  if(!Number.isFinite(lockVariation)||lockVariation<0||lockVariation>1)throw Error("Invalid portrait lockVariation");
  // Scale existing lock contours without reseeding strands, follicles or pigment.
  // The squared envelope pins both endpoints and their departure tangents.
  const variation=2*lockVariation-1;
  const raw=options===undefined&&!volumeHair?null:groomProfile(options);
  const spec=volumeHair?{...raw,volumeHair,fibreRoughness}:raw;
  const sites=spec?[]:undefined;
  const key=new V(),rim=new V();
  let rand=generator(seed);
  const hair=batch(key,rim,spec),fine=batch(key,rim,spec);
  const p=face.positions;
  const hairline=(x,z)=>.067-6*x*x-.014*clamp((Math.abs(x)-.045)/.021)-.058*(1-clamp((z+.042)/.085));
  const ears=earClearance(face);
  const roots=[];
  for(let i=0;i<face.indices.length;i+=3){
    const tri=face.indices.slice(i,i+3).map(k=>new V().fromArray(p,k*3));
    if(tri.some(v=>v.y<-.01||v.z<-.045||Math.abs(v.x)>.077))continue;
    const [a,b,c]=tri;
    const count=Math.ceil(new T.Triangle(a,b,c).getArea()*1800000);
    for(let k=0;k<count;k++){
      const u=Math.sqrt(rand()),v=rand();
      const r=a.clone().multiplyScalar(1-u).addScaledVector(b,u*(1-v)).addScaledVector(c,u*v);
      const depth=r.y-hairline(r.x,r.z);
      if((r.y<.013&&Math.abs(r.x)>.06)||(r.y<.015&&r.z<.023)||depth<-.008*rand()+.004*Math.sin(145*r.x)+.002*Math.sin(320*r.x)||depth>.026||r.z<0&&r.y<.009)continue;
      if(rand()<clamp((depth+.01)/.023)){
        if(spec)sites.push({id:"sweep-"+roots.length,triangle:i/3,mesh:face.id,weights:[1-u,u*(1-v),u*v]});
        roots.push(r);
      }
    }
  }

// Pair and triple follicular groups. Cluster on the same triangle, with
// offsets bounded in surface distance, preserving barycentric registration.
if(volumeHair){
  const units=generator(seed^0xf244);
  const primary=roots.length;
  for(let i=0;i<primary;i++){
    const site=sites[i],r=roots[i];
    const angle=Math.atan2(r.x,r.y-.018);
    const edge=r.y-hairline(r.x,r.z);
    const bulk=clamp((edge+.012)/.026);
    const occupancy=.56+.27*Math.sin(35*angle+210*r.z)+.15*Math.sin(angle*83-140*r.y);
    const n=(units()<bulk*occupancy*.65?1:0)+(units()<bulk*.12?1:0);
    site.unit=i;
    for(let j=0;j<n;j++){
      let u=Math.sqrt(units()),v=units();
      const w=[1-u,u*(1-v),u*v];
      const target=new V();
      for(let k=0;k<3;k++)target.addScaledVector(new V().fromArray(p,3*face.indices[3*site.triangle+k]),w[k]);
      const dist=target.distanceTo(r);
      if(dist<.00008)continue;
      const t=Math.min(1,(.00009+units()*.00031)/dist);
      sites.push({...site,id:"sweep-"+roots.length,weights:w.map((x,k)=>site.weights[k]*(1-t)+x*t)});
      roots.push(r.clone().lerp(target,t));
    }
  }
}
  const comb=spec&&sweepField(seed);
  let active=0;
  for(const [index,root] of roots.entries()){
    const state=spec&&shaftState(spec,seed,index);
    if(spec&&generator(Math.imul(index+1,0x47da92b)^seed)()>spec.density)continue;
    if(spec)rand=generator(seed^Math.imul(index+1,0x34567af));
    active++;
    const a=Math.atan2(root.x,root.y-.018),fly=rand()<(spec?.022:.034);
    const lock=spec&&comb(a);
    let flowPhase=0,splay=0,texture=0,liftBias=0,follicleTone=1;
    if(volumeHair){
      // Growth axes correlate locally within a unit and the surrounding lock.
      const unit=spec?sites[index].unit:index;
      const genetic=generator(seed^Math.imul(1+unit,0x5735b));
      const individual=generator(seed^Math.imul(1+index,0xcdef3));
      flowPhase=19*a+1.15*Math.cos(a*13)+root.z*36;
      splay=.63*Math.sin(flowPhase)+.39*Math.sin(51*a+root.z*91);
      texture=genetic()*.17+individual()*.08-.125;
      liftBias=.0016*Math.sin(13*a+root.z*49)+.0012*Math.sin(flowPhase)+.003*(genetic()-.5);
      follicleTone=Math.exp(.28*Math.sin(flowPhase)+.18*Math.sin(a*30-root.z*93)+.37*(genetic()-.5));
      const lengthClass=clamp((root.y-hairline(root.x,root.z)+.008)/.023);
      const juvenile=spec&&individual()<.56*(1-lengthClass)**2;
      if(juvenile){
        const az=.76*splay+texture*2.;
        const len=.003+individual()**1.2*.022;
        const normal=new V(root.x,root.y-.018,root.z+.006).normalize();
        const tangent=new V(Math.cos(a),-Math.sin(a),0);
        const growth=new V(Math.sin(a),Math.cos(a),-1).addScaledVector(tangent,az).normalize();
        const hue=new T.Color(.029,.017,.011).multiplyScalar(follicleTone);
        let last=root;
        for(let j=1;j<=10;j++){
          const f=j/10;
          const next=root.clone().addScaledVector(growth,len*f).addScaledVector(normal,.27*len*Math.sin(f*2.4))
            .addScaledVector(tangent,len*.14*(Math.sin(f*4.8+flowPhase)-Math.sin(flowPhase)));
          fine.segment(last,next,hue,hue,.92*(1.1-f),.92*(1-f));last=next;
        }
        continue;
      }
    }
    const phase=rand()*6.28,wave=rand()*2+1.3;
    const tuft=Math.sin(a*14+Math.cos(a*9)*2);
    const lift=.006+liftBias+rand()*(volumeHair?.007:.008)+(lock?.0014*tuft+lock.rise:tuft*.003)+(fly?.009*rand():0);
    // The legacy random silver population applies only without a pigment profile.
    const tone=(!state&&rand()<.028?.27:.009+rand()**3*.047)*(.8+.2*tuft);
    const color=new T.Color(tone,tone*.64,tone*.48);
    if(state)tint(color.multiplyScalar(follicleTone),state);
    let prev=root,old=color;
    const drift=(rand()-.5)*.16;
    const end=-.113-rand()*.009;
    const extent=state&&fly?.12+.81*rand():1;
    const layer=state?generator(seed^Math.imul(index+1,0x4ac7))():0;
    const steps=fly?Math.ceil(108*extent):54;
    for(let i=1;i<=steps;i++){
      const t=i/steps*extent,arc=Math.sin(Math.PI*t),blend=1-Math.exp(-t*(lock?10+wave+20*lock.depth:11));
      const z=root.z+(end-root.z)*t*(1-Math.exp(-t*9))+(state?.002:.013)*Math.sin(14*t)*Math.exp(-t*11);
      const wavePhase=lock?lock.phase+lock.wave*t:0;
      const angle=lock?a+
        (volumeHair ? (.066*splay+.032*Math.sin(flowPhase+9*t)+texture*.47)*Math.sin(Math.PI*1.6*t)*Math.exp(-1.5*t) : 0)+
        (volumeHair ? (.018*splay+.023*Math.sin(flowPhase+t*13))*arc : 0)+
        spec.cluster*arc*lock.part*2.4+
        (.034+.012*(fly?1:0))*state.bend*Math.sin((19+wave*4)*t+phase)*Math.exp(-6*t)+
        (lock.twist+lock.bend*Math.sin(wavePhase)+.56*drift+.048*Math.sin(a*7+t*8))*arc+
        .21*t+.11*Math.tanh(a*16)*Math.sin(5*t)+.034*Math.sin(8*t+a*9)*blend+
        state.bend*(.015*Math.sin((10+wave)*t+phase)+.012*Math.sin(19*t-2*phase))*blend+.025*arc*Math.sin(wavePhase+phase*.17)+
        lock.depth*Math.sin(2*Math.PI*t)*arc:
        a+.058*Math.sin(37*t+phase)*Math.exp(-9*t)+(.11*Math.sin(a*7+t*8)+drift)*arc+.23*t+.15*Math.tanh(a*16)*Math.sin(5*t)+.08*Math.sin(10*t+a*9)*Math.min(1,t*8);
      const h=Math.sqrt(Math.max(0,1-((z+.006)/.108)**2));
      const radius=lift*(.45+arc*.55)+(state?
        .0016*Math.sin(a*17+z*72)+.0021*Math.sin(wavePhase)+(.0021+(fly?.0024:0))*Math.sin(phase+t*wave*4):
        .003*Math.sin(a*17+z*86)+(.001+(fly?.005:0))*Math.sin(phase+t*wave*6));
      const width=Math.sqrt(.017**2+(.076*h)**2)+radius;
      const height=Math.sqrt(.019**2+(.095*h)**2)+radius;
      const point=new V(width*Math.sin(angle),.018+height*Math.cos(angle),z);
      const dst=root.clone().lerp(point,blend);
      dst.z=z;
      if(variation&&i<steps){
        const taper=fly?Math.sin(Math.PI*i/steps):arc;
        const offset=variation*taper*taper*(lock ? .0018*Math.sin(wavePhase)+.011*lock.twist : .0023*Math.sin(a*7+t*8));
        dst.x+=offset*Math.cos(angle);
        dst.y-=offset*Math.sin(angle);
      }
      if(strandDispersion&&i<steps){
        const wave=strandDispersion*Math.sin(Math.PI*i/steps)**2;
        const bend=wave*(.0034*Math.sin(9*a+8*t)+.0017*Math.sin(phase+wave*13*t));
        dst.x+=bend*Math.cos(a);
        dst.y-=bend*Math.sin(a);
        dst.z+=wave*.0023*Math.sin(phase+11*t);
      }
      if(volumeHair)dst.addScaledVector(new V(Math.cos(a),-Math.sin(a),0),(.0033*splay+.007*texture)*Math.sin(19*t)*Math.exp(-9*t));
      dst.x+=Math.sin(a)*.012*Math.sin(14*t)*Math.exp(-9*t);
      dst.y+=Math.cos(a)*.01*Math.sin(12*t)*Math.exp(-9*t);
      dst.y+=lift*.45*Math.sin(Math.min(1,t*2.4)*Math.PI);
      if(state){
        // Step down progressively from the bulk sweep to the finer tuck.
        // Vary the depth along the hairline so it does not form a ledge.
        const lateral=clamp((Math.abs(root.x)-.052)/.014);
        const layerDepth=(.5+.5*Math.cos(phase+a*8))**1.6;
        const drop=lateral*arc*(.004+.021*layerDepth);
        dst.y-=drop;
        dst.x-=Math.sign(dst.x)*.25*drop;
        sweepHelix(dst,ears,phase,layer);
      }
      else clearGuide(dst,ears,.0038+.003*Math.cos(phase)+.0015*Math.sin(140*z+7*a));
      const gloss=volumeHair?.93+.16*tuft+.19*Math.sin(flowPhase+4*t):.84+.16*tuft;
      // The roots just forward of the ear also seed a shorter under-layer.
      // This avoids a gap between the gathered locks and the lateral scalp.
      if(state&&i===1&&Math.abs(root.x)>.057&&root.y<.04){
        const ear=ears[Number(root.x>0)],side=Math.sign(root.x);
        const r=generator(seed^Math.imul(index+1,53709));
        const exit=ear.top-.012+r()*.009;
        const lateral=side*(ear.inner+.014+r()*.007);
        const curve=new T.CubicBezierCurve3(root,new V(lateral,root.y+.004,root.z-.013),
          new V(lateral,exit-.001,ear.z+.009),new V(lateral*.92,exit+.006,ear.z-.026));
        const shadow=color.clone().multiplyScalar(.43);
        let prevUnder=root;
        for(let h=1;h<=20;h++){
          const pt=curve.getPoint(h/20);
          sweepHelix(pt,ears,phase,.46*layer);
          const occlusion=.82*state.coverage*Math.sin(h*Math.PI/21);
          hair.segment(prevUnder,pt,shadow,shadow,occlusion);
          prevUnder=pt;
        }
      }
      const shade=color.clone().multiplyScalar(gloss*(.38+.62*blend));
      if(state)shade.multiplyScalar(1+state.weathering*t*t*1.25);
      if(strandDispersion)shade.multiplyScalar(1+strandDispersion*(.31*Math.sin(phase+2*t)+.17*Math.sin(21*a+5*t)));
      let coverage=state?Math.min(1.34,state.coverage*1.28*Math.max(1,spec.density)):1;
      if(state){
        // Close to the tuck, partial coverage and occlusion vary across
        // the lock. Otherwise the clearance envelope forms a bright ledge.
        const ear=ears[Number(dst.x>0)],depth=(dst.z-ear.z)/ear.radius;
        const gate=clamp((Math.abs(dst.x)-ear.inner+.006)/.016)*clamp((1.48-Math.abs(depth))*2.4);
        const margin=ear.top-dst.y+.003+.0025*Math.sin(phase+depth*5);
        const tucked=gate*clamp(margin/.009);
        shade.multiplyScalar(1-.61*tucked);
        coverage*=1-.49*tucked;
      }
      const fade=n=>state&&fly?clamp((steps-n)/(steps*.26)):1;
      (fly?fine:hair).segment(prev,dst,old,shade,coverage*clamp((i-.96)/4.2)*fade(i-1),coverage*clamp((i+.04)/4.2)*fade(i));
      prev=dst;old=shade;
    }
  }
  // Guides rise from real scalp roots and gather in an off-axis tie.
  if(spec)rand=generator(seed^0x2306);
  const back=posteriorRoots(face,Math.round(7150*(spec?.density??1)),rand,sites);
  for(const [index,root] of back.entries()){
    const state=spec&&shaftState(spec,seed^0x2342,index);
    if(spec)rand=generator(seed^0x24772^Math.imul(index,0xff343d));
    const u=root.x/.074,phase=rand()*6.283,loose=rand()<.044;
    const length=loose?.48+rand()*.4:1;
    const sweep=Math.sin(11*u+root.y*81);
    const c1=new V(root.x*1.14+.006*Math.cos(phase),root.y+.011+.006*sweep,root.z-.015);
    if(spec){
      const behind=clamp((Math.abs(root.x)-.048)/.019)*clamp((root.z+.076)/.035);
      c1.y+=behind*(.016+.009*Math.sin(phase));
      c1.x+=behind*Math.sign(root.x)*.012;
    }
    const c2=new V(.067*u-.006,.017+.016*sweep,-.119);
    const end=new V(.016*u-.004,.028+.014*rand(),-.121);
    const curve=new T.CubicBezierCurve3(root,c1,c2,end);
    const col=new T.Color(.029,.016,.009).multiplyScalar(.4+rand()**3*2.3);
    if(state)tint(col,state);
    let prev=root;
    for(let j=1;j<=30;j++){
      const t=j/30*length,dst=curve.getPoint(t);
      const envelope=Math.sin(t*Math.PI);
      dst.x+=envelope*(.002*(state?state.bend:1)*Math.sin(12*t+phase)+.004*Math.sin(11*u+7*t));
      if(variation&&j<30)dst.x+=variation*.002*Math.sin(Math.PI*j/30)**2*Math.sin(11*u+7*t);
      dst.z+=envelope*(.003*Math.sin(7*t+phase)-(loose?.009:0));
      const alpha=n=>clamp(n/(state?3.6:9))*clamp((31-n)/5)*(state?state.coverage*1.23:1);
      (loose?fine:hair).segment(prev,dst,col,col,alpha(j-1),alpha(j));prev=dst;
    }
  }
  // Behind the ear, graded wisps bridge the short lateral growth to the
  // nape. Roots follow the posterior margin rather than a square haircut.
  if(spec){
    const strand=generator(seed^0x648dbd);
    for(let i=0;i<face.indices.length;i+=3){
      const tri=face.indices.slice(i,i+3).map(k=>new V().fromArray(p,k*3));
      const [a,b,c]=tri,ear=ears[Number(a.x>0)];
      if(Math.abs(a.x)<ear.inner-.009||Math.abs(a.y-ear.top)>.064||a.z>ear.z-.011||a.z<ear.z-.063)continue;
      const count=Math.ceil(new T.Triangle(a,b,c).getArea()*1750000);
      for(let k=0;k<count;k++){
        const u=Math.sqrt(strand()),v=strand(),w=[1-u,u*(1-v),u*v];
        const root=a.clone().multiplyScalar(w[0]).addScaledVector(b,w[1]).addScaledVector(c,w[2]);
        const d=(ear.z-root.z)/ear.radius,h=(ear.top-root.y)/ear.radius;
        const edge=.43+.09*Math.sin(h*8)+.19*h;
        if(Math.abs(root.x)<ear.inner||d<.40||d>1.17||h<0||h>1.17)continue;
        if(strand()>spec.density*clamp((d-edge)/.32)*clamp((1.17-h)*4)*clamp((1.17-d)*5))continue;
        sites.push({id:"rearLock-"+i/3+"-"+k,triangle:i/3,mesh:face.id,weights:w});
        const roll=generator(seed^Math.imul(i+1,39409)^Math.imul(k+1,85331));
        const length=.019+.047*roll(),phase=roll()*6.28;
        const rise=.009+.029*roll(),width=Math.sign(root.x)*(.004+.012*roll());
        const curve=new T.CubicBezierCurve3(root,
          root.clone().add(new V(width*.58,.16*rise,-length*.17)),
          root.clone().add(new V(width,.81*rise,-length*.57)),
          new V(.74*root.x,root.y+rise,root.z-length));
        const base=new T.Color(.024,.014,.009).multiplyScalar(.38+roll()**2);
        let last=root;
        for(let j=1;j<=18;j++){
          const t=j/18,pt=curve.getPoint(t);
          pt.y+=.0016*Math.sin(phase+7*t)*Math.sin(t*Math.PI);
          const opacity=n=>Math.sin(Math.PI*n/18)*.84;
          fine.segment(last,pt,base,base,opacity(j-1),opacity(j));
          last=pt;
        }
      }
    }
  }
  // Short gathered sections bridge the lateral scalp to the tie.
  const gather=generator(seed^0x712fc);
  for(const root of back){
    if(root.z>-.068||root.y<-.01||root.y>.064||gather()>.94)continue;
    const spread=gather()-.5,tuck=gather()-.5;
    const curve=new T.CubicBezierCurve3(root,
      new V(root.x*1.14,root.y+.009+.021*spread,root.z-.032),
      new V(.62*root.x+.022*tuck,.041+.031*spread,-.122),
      new V(.034*tuck,.032+.019*spread,-.115));
    const color=new T.Color(.022,.012,.007).multiplyScalar(.65+gather()**3*1.7);
    let prev=root;
    for(let j=1;j<=36;j++){
      const t=j/36,next=curve.getPoint(t);
      next.x+=Math.sign(root.x)*Math.sin(t*Math.PI)*.003;
      next.y+=.003*Math.sin(8*t+14*spread)*Math.sin(Math.PI*t);
      hair.segment(prev,next,color,color,clamp((j-1)/6),clamp(j/6));prev=next;
    }
  }
  // Several interlocked sections fold across the centre instead of
  // drawing concentric rings. Ends tuck into the tie behind the crown.
  // Submit the gathered core separately, behind semitransparent side locks.
  // A single depth-writing batch left background visible between locks.
  const gathered=spec?batch(key,rim,spec):hair;
  if(spec)rand=generator(seed^0x3910);
  for(let i=0;i<Math.round((spec?3380:2450)*(spec?.density??1));i++){
    const state=spec&&shaftState(spec,seed^0x18776,i);
    const lock=i%13,k=rand(),phase=rand()*6.28,twist=lock*2.4+.36*Math.sin(phase);
    const loose=i%47===0,offset=(rand()-.5)*(loose?.021:.011);
    const col=new T.Color(.024,.013,.008).multiplyScalar(.33+rand()**4*2.8);
    if(state)tint(col,state).multiplyScalar(1+.9*state.weathering);
    let prev;
    const steps=loose?188:124;
    for(let j=0;j<=steps;j++){
      const t=j/steps,theta=twist+5.68*t+.27*Math.sin(t*5+twist)+(state?.45*Math.sin(phase+4*t)*Math.sin(t*Math.PI):0);
      const envelope=Math.sin(Math.PI*t);
      const radius=.012+(.017+.005*Math.sin(2*theta+twist)+.011*k+offset)*envelope;
      const curl=phase+9*t;
      const dst=new V(-.005+Math.sin(theta)*radius+.004*k*Math.sin(curl),
        .026+Math.cos(theta)*radius+.005*k*Math.cos(curl),
        -.105-envelope*(.019+.013*Math.cos(2.6*theta+twist)+.007*Math.sin(curl)+offset));
      if(state){
        // Pull adjacent loops into shared swept locks anchored at the tie.
        const grouping=(.34+.38*spec.cluster)*(loose?.57:1);
        const lockAngle=lock*2.4+5.68*t+.21*Math.sin(t*5+lock*2.4);
        const rad=.012+(.022+.006*Math.sin(2*lockAngle+lock))*envelope;
        dst.lerp(new V(-.005+Math.sin(lockAngle)*rad,.026+Math.cos(lockAngle)*rad,
          -.105-envelope*(.029+.006*Math.cos(2.6*lockAngle+lock))),grouping);
        // Narrow the free end as it passes underneath adjacent locks. A
        // common packed core fills silhouette gaps between outer bundles.
        const strandDepth=(i%5)/4;
        const depthTaper=Math.sin(Math.PI*t)**.54;
        dst.z-=depthTaper*(.004+.005*strandDepth+.002*Math.sin(lockAngle+lock));
        dst.y+=.0012*Math.cos(2*lockAngle+lock)*depthTaper;
        const lead=.014*Math.sin(t*3.14+.74*lock);
        const tip=new V(.85*dst.x+lead,.025+.85*(dst.y-.025),dst.z+.021);
        dst.lerp(tip,clamp((t-.68)/.32)*depthTaper);
        dst.x+=.0014*Math.sin(13*t+phase)*depthTaper;
        dst.y+=state.bend*.0018*Math.sin(18*t+phase)*envelope;
      }
      if(variation&&j>0&&j<steps){
        // A shared radial wave keeps each section coherent. A smaller
        // strand-specific offset lets individual fibres escape the bundle.
        const azimuth=lock*2.4+5.68*t;
        const offset=variation*envelope*envelope*(.0022*Math.sin(2*azimuth+lock)+.0007*Math.sin(curl));
        dst.x+=offset*Math.sin(azimuth);
        dst.y+=offset*Math.cos(azimuth);
      }
      if(strandDispersion&&j>0&&j<steps){
        const span=strandDispersion*envelope*envelope;
        const outer=(loose?.008:.002)*Math.sin(phase+11*t);
        const shift=span*(.004*Math.sin(lock*1.7+5*t)+outer);
        dst.x+=shift*Math.sin(theta);
        dst.y+=shift*Math.cos(theta);
        dst.z+=span*(.004*Math.sin(lock*3+9*t)+outer);
      }
      if(prev)(loose?fine:gathered).segment(prev,dst,col,col,state?state.coverage*(loose?.69:1.43):1);
      prev=dst;
    }
  }
  // A small fraction of short hairs curl away from the main bundle.
  // Reuse surface roots and taper both ends rather than cutting a straight edge.
  const looseRand=generator(seed^0x1a023);
  for(const root of roots){
    if(Math.abs(root.x)<.052||root.y>.037||looseRand()>.22)continue;
    const k=looseRand(),sign=Math.sign(root.x),phase=looseRand()*6.28;
    const c1=root.clone().add(new V(sign*.008,-.004,-.006));
    const c2=root.clone().add(new V(sign*(.008+k*.006),-.011,-.011));
    const end=root.clone().add(new V(sign*.008,-.012-k*.019,-.004-.016*k));
    const path=new T.CubicBezierCurve3(root,c1,c2,end);
    const col=new T.Color(.024,.012,.009);
    let prev=root;
    for(let j=1;j<=21;j++){
      const t=j/21,next=path.getPoint(t);
      next.z+=t*.003*Math.sin(phase+7*t);
      fine.segment(prev,next,col,col,Math.sin((j-1)*.15),Math.sin(j*.1495));
      prev=next;
    }
  }
  const down=batch(key,rim),rng=generator(seed^0x7374);
  if(spec)for(const {points,tone,alpha} of temporalLocks(face,seed,spec.density,sites)){
    const col=new T.Color(tone,.57*tone,.38*tone);
    const taper=j=>alpha*(1-flyawayControl*.96)*clamp(j/4)*clamp((points.length-1-j)/6);
    for(let j=1;j<points.length;j++)
      fine.segment(points[j-1],points[j],col,col,taper(j-1),taper(j));
  }
  for(const root of templeRoots(face,seed)){
    const side=Math.sign(root.x),len=.003+.021*rng()**(spec?1.86:1.45);
    const curl=rng()-.5,drift=.36*rng()-.37;
    const tone=.008+.038*rng(),col=new T.Color(tone,tone*.57,tone*.38);
    let last=root;
    for(let j=1;j<=14;j++){
      const t=j/14;
      const dst=root.clone().add(new V(side*(.46*t-.31*t*t+.17*curl*t),
        -t+.075*curl*Math.sin(t*5),t*drift+.086*Math.sin(t*4)).multiplyScalar(len));
      if(spec){
        // A mix of fine down and longer sections merging into the sweep.
        dst.z-=len*t*(.17+.57*clamp((root.y+.014)/.034));
        dst.y+=len*t*t*(.26+.21*Math.sin(root.z*283));
        dst.x+=side*len*t*curl*.23*Math.sin(6*t+root.z*307);
      }
      down.segment(last,dst,col,col,1-(j-1)/14,1-t);
      last=dst;
    }
  }
  if(spec){
    const core=gathered.object(.83);
    core.renderOrder=-1;
    head.add(core);
  }
  head.add(hair.object(.72),fine.object(.18),down.object(.21));
  const brow=batch(key,rim),shade=generator(198);
  for(const {root,control,end} of brows){
    const shape=new T.QuadraticBezierCurve3(root,control,end);
    const tone=.008+.037*shade()**2;
    const color=new T.Color(tone,tone*.59,tone*.4);
    let prev=root;
    for(let j=1;j<=7;j++){
      const pt=shape.getPoint(j/7);
      brow.segment(prev,pt,color,color,(8-j)/7,(7-j)/7);
      prev=pt;
    }
  }
  if(brows.length)head.add(brow.object(.43));
  const lashes=batch(),follicles=[],lashGroups=[],lidLines=[];
  for(const {ring,center} of eyes){
    const path=new T.CatmullRomCurve3(ring.map(p=>new V(...p)),true);
    const sign=Math.sign(center[0]);
    const duct=canthusFrame({ring,center});
    const bud=new T.Mesh(new T.SphereGeometry(1,32,18),
      new T.MeshStandardMaterial({color:0x693935,roughness:.23,transparent:true,opacity:.49,depthWrite:false}));
    bud.position.copy(duct.position);
    bud.setRotationFromMatrix(duct.rotation);
    bud.scale.set(.111,.052,.023).multiplyScalar(duct.radius);
    head.add(bud);
    const lashRandom=generator(sign>0?133:237);
    for(const {root,top,lateral,u,triangle} of eyelashAnchors(face,{center,ring})){
      follicles.push({root,top});
      if(!top&&lashRandom()<.4)continue;
      lashGroups.push({root,top,first:lashGroups.length*12,count:12,side:sign,triangle});
      // Fade both canthi. Keep the same follicle, random stream and pose binding.
      const taper=softRim?clamp((1-u)*7)*clamp(u*7):1;
      const scale=softRim?(top?.83:.55)*(.35+.65*taper):1;
      const len=(top?.00465:.00272)*(.48+lashRandom()*.74)*clamp(1+lateral)*(.87+.19*Math.sin(97*u))*scale;
      const s=sign*(lateral*.38+.37+(lashRandom()-.5)*.43+.16*Math.sin(117*u));
      const alpha=(top?.98:.74)*(.48+lashRandom()*.52)*(softRim?(top?.86:.52)*taper:1);
      let prev=root;
      for(let j=1;j<=6;j++){
        const t=j/6;
        const lift=softRim&&!top?-.45*t-.24*t*t:-.82*t;
        const dst=root.clone().add(new V(s*t,top?t*t*1.02-.14*t:lift,1.57*t-.71*t*t).multiplyScalar(len));
        lashes.segment(prev,dst,new T.Color(.024,.012,.008),undefined,(1.15-t)*alpha,(1.-t)*alpha);
        prev=dst;
      }
    }
    const line=new T.Mesh(new T.TubeGeometry(path,112,.00014,6,true),
      new T.MeshStandardMaterial({color:0x6e382c,roughness:.26}));
    head.add(line);lidLines.push(line);
  }
  const lashMesh=lashes.object(.64);
  head.add(lashMesh);
  return {follicles,sites,lashGroups,lashMesh,lidLines,roots:active+back.length,illuminate(main,edge){
    key.copy(main).normalize();rim.copy(edge).normalize();
  }};
}
















function profile(bounds,input){
  if(!input||Object.getPrototypeOf(input)!==Object.prototype||Object.keys(input).some(k=>!Object.hasOwn(bounds,k)))throw Error("Unknown portrait control");
  const out={};
  for(const [name,[initial,lo,hi]] of Object.entries(bounds)){
    const val=Object.hasOwn(input,name)?input[name]:initial;
    if(!Number.isFinite(val)||val<lo||val>hi)throw Error("Invalid portrait "+name);
    out[name]=val;
  }
  return out;
}

// Millimetre-scale fields are sampled in the undeformed mesh, even while
// the eyelids are moving. No illuminant spectra or medical data required.
export function regionalSkin(material,face,geometry,options){
  if(options===undefined)return material;
  const spec=profile({relief:[1,0,1.5],oil:[1,0,1.5],folds:[1,0,1.5],delight:[1,0,1.5]},options);
  if(face.positions.length!==geometry.getAttribute("position").count*3)throw Error("Unregistered skin");
  geometry.setAttribute("skinBind",new T.Float32BufferAttribute(face.positions,3));
  const compile=material.onBeforeCompile;
  material.customProgramCacheKey=()=>"registeredDermis-v2-"+compile.toString();
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    shader.uniforms.dermisOptions={value:new T.Vector4(spec.relief,spec.oil,spec.folds,spec.delight)};
    shader.vertexShader="attribute vec3 skinBind;varying vec3 restSkin;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\n restSkin=skinBind;");
    const original=shader.fragmentShader;
    for(const term of ["vec2 skinUV=","vec3 observed=","vec3 delta=normalMatrix*slope;","roughnessFactor=clamp("])
      if(!original.includes(term))throw Error("Missing portrait shader input "+term);
    shader.fragmentShader="uniform vec4 dermisOptions;varying vec3 restSkin;\n"+original
      .replace(/vec2 skinUV=[^;]+;/,`
        vec3 bindPoint=restSkin*1000.;
        vec2 skinUV=vec2(bindPoint.x-.9*bindPoint.z,bindPoint.y+.34*bindPoint.z);
        float tZone=exp(-.003*x*x)*smoothstep(-60.,-30.,y)*smoothstep(35.,75.,p.z);
        float forehead=smoothstep(14.,36.,y)*(1.-smoothstep(44.,65.,x));
        float sebaceous=max(tZone,.52*forehead);
        float eyeArea=exp(-pow(abs(x-32.)*.055,2.)-pow(abs(y+2.)*.091,2.));
      `)
      .replace("vec3 observed=tex*mix(1.,shade,.35+.65*chroma);",`
        // Separate broad lighting estimates from fine pigment. Single-view
        // albedo remains uncertain, particularly around facial openings.
        float lipRegion=(1.-smoothstep(6.,15.,abs(y+68.)))*(1.-smoothstep(20.,31.,x));
        float browZone=smoothstep(6.,11.,y)*(1.-smoothstep(16.,24.,y))*(1.-smoothstep(14.,25.,abs(x-32.)));
        float intact=(1.-eyeArea)*(1.-browZone)*(1.-lipRegion)*smoothstep(.075,.16,luma);
        float removeShade=.25*dermisOptions.w*intact;
        vec3 observed=tex*mix(1.,shade,.35+.65*chroma)*pow(shade,removeShade);
        // Two scales prevent a baked light gradient becoming a second key.
        // Limit confidence near cavities and saturated or low-chroma highlights.
        vec3 ambient=textureLod(map,vMapUv,6.1).rgb;
        float ambientY=dot(ambient,vec3(.27,.58,.15));
        float lightEstimate=clamp(.31/max(.045,ambientY),.65,1.56);
        vec3 detail=tex/max(low,vec3(.06));
        vec3 recovered=low*lightEstimate*mix(vec3(1.),detail,.97);
        float confidence=smoothstep(.08,.19,ambientY)*smoothstep(.15,.85,chroma)*intact;
        observed=mix(observed,recovered,.26*dermisOptions.w*confidence);
      `)
      .replace("vec3 pigment=mix(fallback,observed,coverage);",`
        // Independent fields on the less observed flanks. Sample the bind
        // surface, so marks follow a turn without mirroring onto the other ear.
        vec2 flank=vec2(bindPoint.z+.23*bindPoint.x,bindPoint.y-.16*bindPoint.z);
        vec2 field=vec2(grain(flank*.061),grain(flank.yx*.098+32.))-vec2(.5);
        float warmth=field.x+.52*field.y;
        float fleck=sunSpots((flank+field)*.315,.36)*smoothstep(-87.,-31.,y);
        fallback*=exp(vec3(.047,-.039,-.058)*warmth-vec3(.31,.56,.64)*fleck);
        fallback*=mix(vec3(1.),vec3(1.06,.98,.97),ear);
        vec3 pigment=mix(fallback,observed,coverage);
      `)
      .replace("pigment*=1.-.32*smoothstep(58.,85.,x)*smoothstep(-46.,16.,y);",
       "pigment*=1.-(.32-.078*dermisOptions.w)*smoothstep(58.,85.,x)*smoothstep(-46.,16.,y);")
      .replace("vec3 delta=normalMatrix*slope;",`
        float regional=mix(1.,.68+sebaceous*.51-.27*eyeArea,dermisOptions.x);
        float grainPatch=grain(bindPoint.zy*.21+bindPoint.xx*.063);
        float densityVariation=.31+.79*grainPatch+.37*grain(bindPoint.xy*.077);
        float sidePlane=smoothstep(40.,68.,x);
        densityVariation*=1.-sidePlane*(.25+.23*ear);
        slope*=regional*densityVariation;
        float cheekFold=smoothstep(38.,56.,x)*(1.-smoothstep(62.,79.,x))*
          smoothstep(-70.,-29.,y)*(1.-smoothstep(-25.,7.,y));
        vec2 skinFlow=vec2(.21*bindPoint.z,bindPoint.y+.004*bindPoint.z*bindPoint.z+1.5*grain(bindPoint.yz*.143));
        slope.y+=dermisOptions.z*cheekFold*.036*slopeOfGrain(skinFlow*.54).y;
        // Compression comes from the local rest to posed area ratio.
        float restArea=length(cross(dFdx(bindPoint),dFdy(bindPoint)));
        float posedArea=length(cross(dFdx(p),dFdy(p)));
        float strain=clamp(1.-posedArea/max(restArea,1.e-7),0.,.55);
        vec2 foldUV=vec2(.12*bindPoint.x,bindPoint.y+.0023*bindPoint.x*bindPoint.x+flush*.49);
        float foldDomain=forehead+.55*eyeArea;
        slope.y+=dermisOptions.z*foldDomain*(.019+strain*.14)*slopeOfGrain(foldUV*.84).y;
        vec3 delta=normalMatrix*slope;
      `)
      .replace("roughnessFactor=clamp(.61+", "roughnessFactor=clamp(.61+dermisOptions.y*(.022-.079*sebaceous-.041*eyeArea+.14*(grain(bindPoint.yz*.095)-.5)-.16*ear+.049*warmth)+");
  };
  return material;
}
