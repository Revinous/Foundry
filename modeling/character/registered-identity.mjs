// Rest-frame edits for registered adult heads, in metres with +Y up and
// +Z anterior. Eye centres sit near (+/-31.5, 0, 63) mm. These art controls
// are neither inherited DNA nor a biological forecast. Always resample the
// immutable rest mesh, never accumulate offsets from an earlier preview.
const bounds={seed:[0,0xffffffff],variation:[0,1],aging:[0,1],
  skullWidth:[-1,1],earLength:[-1,1],noseProjection:[-1,1],cheekVolume:[-1,1],jawBreadth:[-1,1]};

function validate(controls){
  if(!controls||typeof controls!=="object"||Array.isArray(controls)||
    Object.keys(controls).some(k=>!Object.hasOwn(bounds,k)))throw Error("Unknown registered identity controls");
  const values={seed:1,variation:0,aging:0,skullWidth:0,earLength:0,noseProjection:0,jawBreadth:0,cheekVolume:0,...controls};
  for(const [k,[lo,hi]] of Object.entries(bounds)){
    const x=values[k];
    if(!Number.isFinite(x)||x<lo||x>hi||(k==="seed"&&!Number.isInteger(x)))
      throw Error("Invalid registered identity "+k);
  }
  return values;
}

export function resolveRegisteredIdentity(controls={}){
  const {seed,variation,aging,skullWidth,earLength,noseProjection}=validate(controls);
  // Independent keyed streams leave the marking pattern unchanged when
  // editing morphology. Shared factors couple neighbouring landmarks.
  function factor(i){
    let x=seed^Math.imul(i,0x27d4eb2d);
    x=Math.imul(x^(x>>>16),0x21f0aaad);
    x=Math.imul(x^(x>>>15),0x735a2d97);
    return ((x^(x>>>15))>>>0)/2147483648-1;
  }
  const width=factor(1),length=factor(2),depth=factor(3),side=factor(4);
  const blend=(edit,v)=>edit+(1-Math.abs(edit))*variation*v;
  return {
    ...(controls.cheekVolume?{volumeMm:2.8*controls.cheekVolume}:{}),
    ...(controls.jawBreadth?{jawMm:2.4*controls.jawBreadth}:{}),
    vaultMm:1.8*blend(skullWidth,.8*width+.2*depth),
    cheekMm:variation*(.65*width+.35*factor(5)),
    sideMm:.48*variation*side,
    lobeMm:2*blend(earLength,.64*length+.36*factor(6))+.96*aging,
    pinnaMm:variation*(.4*depth+.22*side),
    tipMm:2.3*blend(noseProjection,.66*depth+.34*length),
    droopMm:1.06*aging+.53*variation*length,
    cheekDropMm:.86*aging,
    alarMm:variation*(.37*width+.19*depth)
  };
}

function smooth(x){
  const t=Math.max(0,Math.min(1,x));
  return t*t*(3-2*t);
}

function displaced(x,y,z,r){
  const a=Math.abs(x),sign=Math.sign(x);
  // Whole pinna scales along its axis. The ear attachment and outer skull
  // travel together. Forehead width tapers above the brows.
  const vault=smooth((a-47)/24)*smooth((y+62)/65)*smooth((113-y)/40)*smooth((72-z)/35);
  const ear=smooth((a-65)/12)*smooth((z+43)/12)*smooth((15-z)/12)*
    smooth((16-y)/12)*smooth((y+78)/20);
  const lobe=smooth((-y-16)/35);
  // Exact exclusions around mucosa, lid rims, neck and expression anchors.
  const nose=smooth((z-81)/19)*smooth((23-a)/15)*smooth((y+54)/16)*smooth((5-y)/23);
  const cheek=smooth((a-30)/18)*smooth((66-a)/13)*smooth((z-26)/28)*
    smooth((-y-12)/17)*smooth((y+62)/25);
  const lower=smooth((a-34)/13)*smooth((69-a)/17)*smooth((z-4)/39)*
    smooth((-y-19)/20)*smooth((y+85)/30);
  const angle=smooth((a-36)/13)*smooth((73-a)/15)*smooth((z+18)/18)*
    smooth((68-z)/24)*smooth((-y-37)/23)*smooth((y+105)/28);
  const fill=lower*(r.volumeMm??0);
  return [
    sign*(.62*fill+angle*(r.jawMm??0)+vault*r.vaultMm+ear*r.pinnaMm+cheek*r.cheekMm)+nose*(r.sideMm+r.alarMm*x/12),
    -ear*(r.lobeMm*(lobe-.22*smooth((y+17)/21))+sign*r.sideMm)
      -nose*r.droopMm-cheek*r.cheekDropMm,
    .76*fill+nose*r.tipMm+cheek*(r.cheekMm+.48*sign*r.sideMm)-ear*.17*r.lobeMm*lobe
  ];
}

function cross(p,i,j,k){
  const a=p[j]-p[i],b=p[j+1]-p[i+1],c=p[j+2]-p[i+2];
  const u=p[k]-p[i],v=p[k+1]-p[i+1],w=p[k+2]-p[i+2];
  return [b*w-c*v,c*u-a*w,a*v-b*u];
}

export function applyRegisteredIdentity(mesh,controls={}){
  const resolved=resolveRegisteredIdentity(controls);
  const p=mesh?.positions,f=mesh?.indices;
  if(!Array.isArray(p)||!p.length||p.length%3||!Array.isArray(f)||!f.length||f.length%3||
    !p.every(x=>Number.isFinite(x)&&Math.abs(x)<1)||
    !f.every(i=>Number.isInteger(i)&&i>=0&&i<p.length/3))
    throw Error("Invalid registered identity mesh");
  const positions=p.slice(),normals=new Array(p.length).fill(0);
  let maxDisplacementMm=0,changedVertices=0,minAreaRatio=Infinity;
  let regions=0;
  for(let i=0;i<p.length;i+=3){
    const x=p[i]*1000,y=p[i+1]*1000,z=p[i+2]*1000;
    if(Math.abs(x)>68&&y> -55&&y<0&&z> -37&&z<8)regions|=x>0?1:2;
    if(Math.abs(x)<10&&y> -48&&y< -15&&z>90)regions|=4;
    if(Math.abs(x)>47&&y>28&&y<90)regions|=x>0?8:16;
    const delta=displaced(x,y,z,resolved),d=Math.hypot(...delta);
    if(!Number.isFinite(d)||d>5)throw Error("Unsafe registered displacement");
    if(!d)continue;
    for(let j=0;j<3;j++)positions[i+j]+=delta[j]/1000;
    changedVertices++;
    maxDisplacementMm=Math.max(maxDisplacementMm,d);
  }
  if(regions!==31)throw Error("Expected registered adult head in metres");
  for(let t=0;t<f.length;t+=3){
    const a=3*f[t],b=3*f[t+1],c=3*f[t+2];
    const [x,y,z]=cross(p,a,b,c),[u,v,w]=cross(positions,a,b,c);
    const area=x*x+y*y+z*z;
    const ratio=(x*u+y*v+z*w)/area;
    if(!(area>1e-22&&ratio>.45&&ratio<2.25))throw Error("Unstable registered identity triangle");
    minAreaRatio=Math.min(minAreaRatio,ratio);
    for(const i of [a,b,c]){
      normals[i]+=u;normals[i+1]+=v;normals[i+2]+=w;
    }
  }
  for(let i=0;i<p.length;i+=3){
    const d=Math.hypot(normals[i],normals[i+1],normals[i+2]);
    if(!(d>0))throw Error("Undefined registered normal");
    for(let j=0;j<3;j++)normals[i+j]/=d;
  }
  const output=structuredClone(mesh);
  if(changedVertices||!mesh.normals)Object.assign(output,{positions,normals});
  return {mesh:output,evidence:{resolved,changedVertices,maxDisplacementMm,minAreaRatio}};
}
