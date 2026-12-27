import {mossTuft} from "./moss.mjs";
import {planStand,plantStand,stream} from './stand.mjs';
import {animate,gust,heightAt,normals} from './motion.mjs';
import {paintRelief,stainStone} from './surfaces.mjs';
// Metres, horizontal coordinates (x, d), +d into the frame along -Z.
// Merge by finish, retaining shared indices across a continuous surface.
const { PI, abs, sin, cos, floor, min, max, hypot } = Math;
const circle = 2 * PI;
const smooth = t => t * t * (3 - 2 * t);
const mix = (a,b,u) => a + (b-a)*u;
const blend = (p,q,f) => p.map((v,i)=>mix(v,q[i],f));
const xyz = (x,y,d) => [x,y,-d];
const solid = (id, rgb, roughness=.8, metallic=0) => ({
  id, roughness, metallic, baseColor:rgb, positions:[], indices:[], refs:new Map(),
});

function face(group,...points) {
  for (const point of points) {
    if (!group.refs.has(point)) {
      group.refs.set(point,group.positions.length/3);
      group.positions.push(...point);
    }
    group.indices.push(group.refs.get(point));
  }
}

function scene(groups) {
  const transform={translation:[0,0,0], rotation:[0,0,0,1], scale:[1,1,1], pivot:[0,0,0]};
  const result={version:1,units:"m",up:"Y",clips:[],materials:[],nodes:[],meshes:[]};
  for (const {id, positions, indices, normals, refs, charts, ...surface} of groups) {
    if (!indices.length) continue;
    result.materials.push({id,...surface});
    const uv=charts?[...refs.keys()].flatMap(p=>charts.get(p)):[];
    result.meshes.push({id,positions,indices,...(normals?{normals}:{}),...(charts?{uv}:{})});
    result.nodes.push({id,meshId:id,materialId:id,parentId:null,transform:structuredClone(transform)});
  }
  return result;
}

// Average across biome boundaries as well as adjacent faces. Terrain patches
// share point references even though each finish owns a separate draw batch.
function soften(groups) {
  const accumulated=new Map();
  for(const group of groups) {
    const points=[...group.refs.keys()];
    for(let i=0;i<group.indices.length;i+=3) {
      const [a,b,c]=group.indices.slice(i,i+3).map(k=>points[k]);
      const [x,y,z]=b.map((v,k)=>v-a[k]), [u,v,w]=c.map((v,k)=>v-a[k]);
      const normal=[y*w-z*v,z*u-x*w,x*v-y*u];
      const length=hypot(...normal);
      if(!length)continue;
      for(const p of [a,b,c]) {
        const n=accumulated.get(p)??[0,0,0];
        for(let j=0;j<3;j++)n[j]+=normal[j]/length;
        accumulated.set(p,n);
      }
    }
  }
  for(const group of groups) {
    group.normals=[];
    for(const p of group.refs.keys()){
      const n=accumulated.get(p)??[0,1,0],l=hypot(...n);
      if(l) group.normals.push(...n.map(v=>v/l));
      else group.normals.push(0,1,0);
    }
  }
}

// Red/green subdivision of the existing surveyed relief. Split each shared
// edge once. Do not resample the planted ground or consume a terrain draw.
function carveAlpine(terrain,coords,height,noise,treeLine,snowLine,strength){
  const points=[...terrain.refs.keys()];
  let summit=-Infinity;
  for(const p of points)summit=max(summit,p[1]);
  if(summit<=treeLine)return;
  const edges=new Map(),previous=terrain.indices;
  terrain.indices=[];
  function mid(i,j){
    const a=points[i],b=points[j],sea=min(a[1],b[1]);
    const cutoff=treeLine+.14*(snowLine-treeLine);
    if(sea<=cutoff)return null;
    const edge=min(i,j)*points.length+max(i,j);
    if(edges.has(edge))return edges.get(edge);
    const p=blend(a,b,.5),x=p[0],d=-p[2];
    const weight=strength*smooth(min(1,(sea-cutoff)/max(1,.34*(snowLine-treeLine))));
    // A smooth deviation from the parent facet follows the old glacial
    // field. Short narrow channels run down the rock face along the dip.
    const drainage=noise(x/9+d*.043,d/29)*2.6;
    const run=x+.23*d+drainage;
    const channel=abs(noise(run/2.7,d/13));
    const incision=.27*Math.exp(-5*channel)+.13*abs(noise(run/1.3,d/6));
    const residual=height(x,d)-p[1];
    const span=.25*hypot(a[0]-b[0],a[2]-b[2]);
    const dy=span*.63*Math.tanh(residual/max(.1,span))+.08-incision;
    p[1]=min(summit,max(cutoff,p[1]+weight*dy));
    coords.set(p,blend(coords.get(a),coords.get(b),.5));
    edges.set(edge,p);
    return p;
  }
  for(let i=0;i<previous.length;i+=3){
    const a=previous[i],b=previous[i+1],c=previous[i+2];
    const A=points[a],B=points[b],C=points[c];
    const ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);
    // An edge is split iff both endpoints clear the same threshold.
    // Consequently a face has zero, one, or all three edges split.
    if(ab&&bc&&ca)face(terrain,A,ab,ca,ab,B,bc,ca,bc,C,ab,bc,ca);
    else if(ab)face(terrain,A,ab,C,ab,B,C);
    else if(bc)face(terrain,B,bc,A,bc,C,A);
    else if(ca)face(terrain,C,ca,B,ca,A,B);
    else face(terrain,A,B,C);
  }
}

function field(seed) {
  let state=seed|0;
  function random() {
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return state/4294967296;
  }
  const tiles=Array.from({length:65536},()=>2*random()-1);
  const at=(x,y)=>tiles[(x&255)+256*(y&255)];
  function noise(x,y) {
    const i=floor(x),j=floor(y),u=smooth(x-i),v=smooth(y-j);
    return mix(mix(at(i,j),at(i+1,j),u),mix(at(i,j+1),at(i+1,j+1),u),v);
  }
  return {noise,random};
}

// A height field with perspective-dependent sampling. Perturb the lattice
// inside each cell to avoid parallel bands along constant-depth contours.
function grid(nx,nd,point,emit,random) {
  let previous=[];
  for(let j=0;j<=nd;j++) {
    const row=[];
    for(let i=0;i<=nx;i++) {
      const u=(i+(i && i<nx ? .48*(random()-.5) : 0))/nx;
      const v=(j+(j && j<nd ? .48*(random()-.5) : 0))/nd;
      row.push(point(2*u-1,v));
      if(i && j) {
        const a=previous[i-1], b=previous[i], c=row[i], d=row[i-1];
        if(random()<.5){emit(a,b,c);emit(a,c,d);}
        else {emit(a,b,d);emit(b,c,d);}
      }
    }
    previous=row;
  }
}

// Clusters sit on the same triangulation that the renderer sees. The
// continuous height function differs at stone scale on distant contours.
export function createGroundSampler(cellSize=4) {
  const cells=new Map();
  const key=(i,j)=>i+4096*j;
  const bin=x=>floor(x/cellSize);
  function add(a,b,c) {
    const from=bin(min(a[0],b[0],c[0])),to=bin(max(a[0],b[0],c[0]));
    const near=bin(min(-a[2],-b[2],-c[2])),far=bin(max(-a[2],-b[2],-c[2]));
    const triangle=[a,b,c];
    for(let j=near;j<=far;j++) for(let i=from;i<=to;i++) {
      const k=key(i,j);
      if(!cells.has(k))cells.set(k,[]);
      cells.get(k).push(triangle);
    }
  }
  function sample(x,d,highest=false) {
    let top=-Infinity;
    for(const [a,b,c] of cells.get(key(bin(x),bin(d)))??[]) {
      const p=x-a[0], q=-d-a[2];
      const u=b[0]-a[0], v=b[2]-a[2], w=c[0]-a[0], t=c[2]-a[2];
      const det=u*t-w*v;
      const m=(p*t-w*q)/det, n=(u*q-p*v)/det;
      if(m>=0&&n>=0&&m+n<=1){
        const y=a[1]+m*(b[1]-a[1])+n*(c[1]-a[1]);
        if(!highest)return y;
        top=max(top,y);
      }
    }
    return top;
  }
  return {add,sample};
}

// The water sheet is also a closed volume. The waterline perimeter is shared
// with the sidewall so the active optical medium has no leaks.
function water(random) {
  const surface=solid("glacial-water",[.98,.994,1],.047);
  surface.transmission=1;
  const width=108,rows=121, ring=[[],[],[],[]];
  grid(width,rows,(u,v)=>{
    const d=1+19*v+23*v*v+302*v**6;
    const p=xyz(u*(d*1.12+8),0,d);
    if(v===0)ring[0].push(p);
    else if(u===1)ring[1].push(p);
    else if(v===1)ring[2].push(p);
    else if(u===-1)ring[3].push(p);
    return p;
  },(...p)=>face(surface,...p),random);
  const top=[...ring[0],...ring[1],...ring[2].reverse(),...ring[3].reverse()];
  const low=top.map(([x,y,z])=>[x,-18,z]),anchor=xyz(0,-18,120);
  for(let i=0;i<top.length;i++){
    const j=(i+1)%top.length;
    face(surface,top[j],top[i],low[i],low[i],low[j],top[j],low[j],low[i],anchor);
  }
  return surface;
}
function hills(noise,peaks,islands,cliffs,fracture) {
  return (x,d)=>{
    // Wind-carved gullies cut back into the long faces of the main ridge.
    const drift=noise(x/31,d/42);
    const u=x+d*.23+drift*11;
    let height=-9;
    for(const [cx,cd,top,span,depth] of peaks) {
      const dx=(x-cx+(d-cd)*.26)/span, dz=(d-cd)/depth;
      const distance=hypot(dx,dz);
      if(cliffs) {
        const rim=distance+.055*noise(x/7,d/8)+.014*noise(x/1.4,d/2);
        const cap=1-.67*distance+.098*noise(x/5,d/4)+.032*noise(x*1.3,d*1.1);
        const scarp=(1.05-rim)*1.43;
        const notch=abs(noise(x/2.3+d*.16,d/8));
        const cliff=min(cap,scarp)-.11*notch+.019*noise(x/.7,d/.67);
        height=max(height,top*cliff);
      } else {
        const ledge=distance**1.34+.093*noise(x/10+d*.052,d/31)+.07*drift+.041*abs(noise(u/4.5,d/11))+.022*noise(x/2.2,d/4.3);
        height=max(height,top*(1-ledge));
      }
    }
    const erosion=abs(noise(u/15,d/37))*.085+
      abs(noise((u-6*drift)/6,d/19))*.046+abs(noise(u/3,d/7))*.023;
    height+=max(0,min(1,(d-72)/112))*(drift*6+noise(x/8,d/9)*3-height*erosion);
    for(const [cx,cd,top,span,depth] of islands) {
      const r=hypot((x-cx)/span,(d-cd+(x-cx)*.32)/depth);
      if(r>1.8)continue;
      const cut=noise(x/3,d/4)*.242+noise(x*1.3,d*2)*.061+noise(x*4,d*5)*.019;
      height=max(height, top*(1-r**1.6+cut));
    }
    // Tilted bedding planes cut the ridge at a different frequency from
    // the valleys. Keep shallow soil and the wave contact zone continuous.
    if(height>1){
      const layer=height+x*.14+d*.07+drift;
      const fracture=.5+.5*noise(x/4,d/4);
      height+=min(1,(height-1)*.25)*(.42+fracture)*(.35*Math.tanh(4*sin(layer*1.8))+.41*noise(x*.68,d*.66));
    }
    if(cliffs&&fracture&&height>.03){
      const dip=x*.21+d*.068;
      const seam=abs(noise(x*.63+d*.24,d*.19));
      const joint=abs(noise(x*.37-d*.21,d*.63));
      const ledge=.31*Math.tanh(5*sin(4.4*(height+dip)))+.14*noise(x*2,d*2);
      height+=fracture*min(1,height*.8)*(ledge-.87*Math.exp(-14*seam)-.57*Math.exp(-18*joint));
    }
    const bed=-.24-.018*d-.23*abs(noise(x/3,d/4))-.58*abs(noise(x/9,d/11));
    return max(height,bed);
  };
}

function rock(group,x,y,d,r,random) {
  const stretch=.72+.69*random(), rise=.35+.49*random();
  const burial=r*rise*(.06+.33*(.5+.5*sin(17*x+d*3)));
  y-=burial;
  const tilt=(random()-.5)*.48, twist=random()*circle;
  const wide=r/d>.012, count=wide?11:6, levels=wide?7:3;
  const exponent=.36+.63*random();
  const oval=v=>Math.sign(v)*abs(v)**exponent;
  const top=xyz(x,y+rise*r,d),bottom=xyz(x,y-rise*r,d);
  // Parameterize by local arc length around the stone. Reflect longitude
  // on the far side instead of mapping a planar grain through every face.
  const chart=group.charts??=new Map();
  function uv(p,a,lat){
      // Put the fold on a meridian even for odd ring counts. Mirroring at
      // pi mapped the two straddling vertices to identical UVs and dragged
      // horizontal streaks across the entire last facet.
      const split=circle*floor(count/2)/count;
      const arc=PI*(a<=split?a/split:(circle-a)/(circle-split));
    chart.set(p,[x/2+arc*stretch*r*.86,d/2+lat*rise*r*.92]);
    return p;
  }
  uv(top,PI/2,PI/2);uv(bottom,PI/2,-PI/2);
  let prev;
  for(let j=1;j<levels;j++){
    const lat=PI*(j/levels-.5),rim=[];
    for(let i=0;i<count;i++){
      const a=circle*i/count;
      const scale=r*oval(cos(lat))*(.88+.24*random());
      const l=stretch*scale*oval(cos(a));
      const m=min(scale*oval(sin(a)),.54*r+.31*l+.25*r*sin(lat));
      const dx=l*cos(twist)-m*sin(twist),dd=l*sin(twist)+m*cos(twist);
      rim.push(uv(xyz(x+dx,y+rise*r*oval(sin(lat))+dx*tilt,d+dd),a,lat));
    }
    for(let i=0;i<count;i++){
      const k=(i+1)%count;
      if(prev)face(group,prev[i],prev[k],rim[i],rim[i],prev[k],rim[k]);
      else face(group,bottom,rim[k],rim[i]);
      if(j===levels-1)face(group,rim[i],rim[k],top);
    }
    prev=rim;
  }
}

function pine(trunk,foliage,x,y,d,h,random) {
  const high=d<34, tiers=high?17:7;
  const drift=h*.21*(random()-.5);
  const center=t=>xyz(x+drift*t,y+h*t,d);
  const reach=(t,a,r)=>{
    const point=center(t);
    point[0]+=r*cos(a);point[2]-=r*sin(a);
    return point;
  };
  const width=(.108+.089*random())*h;
  const crownShape=.43+random()*.66;
  const start=.04+.26*random();
  const vertex=center(1);
  const roots=Array.from({length:8},(_,j)=>reach(-.07,j*circle/8,.017*h));
  const collar=roots.map((_,j)=>reach(.09,j*circle/8,h*(.012+.0012*cos(3*j))));
  const bark=trunk.charts??=new Map();
  bark.set(vertex,[x+.3,d+h*.33]);
  for(let i=0;i<8;i++) {
    const k=(i+1)%8;
    const u=x+min(i,8-i)*.15;
    bark.set(roots[i],[u,d-h*.023]);
    bark.set(collar[i],[u,d+h*.03]);
    face(trunk,roots[i],roots[k],collar[i],collar[i],roots[k],collar[k],collar[i],collar[k],vertex);
  }
  for(let j=0;j<tiers;j++){
    const t=mix(start,.973,j/tiers);
    const branches=high?7:4;
    const offset=circle*random();
    for(let i=0;i<branches;i++) {
      const a=offset+circle*i/branches;
      const length=width*(1-t+.02)**crownShape*(.33+random()*.85);
      const sag=(random()-.32)*length/h*.31;
      const arm=f=>reach(t-sag*f+.022*f*f,a,length*f);
      const left=reach(t-sag*.69,a+.075,length*.75);
      const right=reach(t-sag*.69,a-.075,length*.75);
      face(foliage,arm(1),left,right,right,left,center(t));
      const count=high?8:2;
      for(let k=0;k<count;k++) {
        const f=.055+.81*(k+random())/count, side=k%2?1:-1;
        const spread=(.31+.36*random())*(1-.27*f);
        const drop=(.009+.031*random())*(1-.51*t);
        const middle=arm(f);
        const end=reach(t-sag*f-drop,a+side*spread,length*(f+.275));
        const next=reach(t-sag*f-.005,a+side*spread*.61,length*(f+.19));
        face(foliage,middle,arm(f+.19),next,next,end,middle);
        if(high)face(foliage,middle,next,
          reach(t-sag*f-drop*.66,a+side*spread*.57,length*(f+.38)));
      }
    }
  }
}

export const alpineBasin={
  // Each entry gives x, depth, peak elevation, cross-slope and down-slope runs.
  peaks:[[-68,321,104,106,110],[-110,293,86,68,86],[-33,344,92,78,132],
    [2,371,54,89,164],[33,353,63,88,128],[92,330,69,120,157],
    [128,282,68,102,104],[212,305,113,180,113],[-247,351,69,164,136],
    [-133,170,47,117,92],[123,199,39,163,112],[-42,189,22,105,61],
    [91,103,22,69,63],[-75,89,18,57,49]],
  islands:[[-10,17,1.35,6.5,4],[16,30,1.22,10,4.8],[5.7,10,.48,2.6,2.65],
    [-30,49,3.2,25,12],[48,70,5.7,40,15],[-18,84,1.1,18,5.6],
    [14,112,4,39,11],[-3.9,7,.18,1.6,1.25]],
};

/** Deterministic geomorphology, water, riparian debris and forest in metre space. */
export function landscape(options={}) {
  const {seed=7163,wind=.245,cliffs=false,forest=true,snowLine=48,treeLine=19,
                           peaks=alpineBasin.peaks,islands=alpineBasin.islands,diagnostics={},
    wetBand=.22,wrack=1,fracture=.78,moss=0,cushion=0,wetRoughness=.26,alpineDetail=0}=options;
  const advanced={wetBand:[.04,1],...(cliffs?{wrack:[0,2],fracture:[0,1]}:
    {branchDetail:[0,1],succession:[0,1],cushion:[0,1],canopy:[0,1],moss:[0,1],wetRoughness:[.1,.6],treeDensity:[0,1.5],firShare:[0,1],maturity:[0,1],clearingX:[-100,100],clearingDepth:[0,200],clearingRadius:[0,50]})};
  if(!Number.isFinite(alpineDetail)||alpineDetail<0||alpineDetail>1||(cliffs&&alpineDetail))
    throw Error("Invalid alpine detail");
  const active=alpineDetail>0||Object.hasOwn(options,"needles")||Object.keys(advanced).some(k=>Object.hasOwn(options,k));
  const enhanced=options.detail==="production"||active;
  if((cushion>0&&!moss)||(options.needles!==undefined&&!["spray","fine"].includes(options.needles))||
    (options.detail!==undefined&&!["preview","production"].includes(options.detail))||
    (active&&options.detail==="preview")||Object.entries(advanced).some(([k,[a,b]])=>
    Object.hasOwn(options,k)&&(!Number.isFinite(options[k])||options[k]<a||options[k]>b)))
    throw Error("Invalid landscape controls or incompatible preview detail");
  if(!Number.isSafeInteger(seed)||![wind,snowLine,treeLine].every(Number.isFinite)||
    wind<0||wind>3||snowLine<=treeLine||treeLine<=0||
    ![peaks,islands].every(rows=>Array.isArray(rows)&&rows.every(row=>
      Array.isArray(row)&&row.length===5&&row.every(Number.isFinite)&&row.slice(2).every(n=>n>0))))
    throw Error("Invalid landscape controls");
  const {random,noise}=field(seed);
  const ridge=hills(noise,peaks,islands,cliffs,enhanced?fracture:0);
  const growth=options.succession??0;
  const height=!growth?ridge:(x,d)=>{
    const h=ridge(x,d);
    if(h<=treeLine)return h;
    // Blend the blocky high-frequency rock pinnacles into glacial ridges.
    const span=min(3.6,d*.018);
    const smoothed=.25*(ridge(x-span,d)+ridge(x+span,d)+ridge(x,d+span)+ridge(x,d-span));
    return h+growth*min(1,(h-treeLine)*.099)*(.62*(smoothed-h)+noise(.8*x,.6*d)*.18);
  };
  const ground=createGroundSampler();
  const terrain=solid("uplands",[1,1,1]);
  const shale=solid("shale",[.16,.165,.174]);
  const granite=solid("granite",[.28,.266,.242]);
  const wet=solid("wet-gneiss",[.061,.066,.069],wetRoughness);
  const coords=new Map();
  const timber=solid("bark",[.107,.052,.022]);
  const needles=[solid("canopy",[.029,.072,.037]),solid("spruce",[.021,.050,.028]),
    solid("fir",[.061,.103,.044]),solid("larch",[.46,.187,.018])];
  const straw=solid("wild-oats",[.22,.147,.059]);
  const grass=solid("sedge",[.09,.099,.032]);
  const boughs=solid("windward",[.031,.064,.026]);
  const branchFlex=[];
  const herbs=solid("creeping-thyme",[.072,.091,.027]);
  const ochre=solid("seed-heads",[.201,.117,.033]);
  const groups=[terrain,shale,granite,wet,timber,...needles,boughs,herbs,ochre,straw,grass,water(random)];
  const place=(u,t)=>{
    const d=cliffs?1+29*t+92*t*t+305*t**9:1+35*t+80*t*t+304*t**2.7;
    const x=(d*.88+7)*u;
    return xyz(x,height(x,d),d);
  };
  grid(cliffs?(enhanced?472:378):310,cliffs?(enhanced?375:313):265,(u,v)=>{
    const p=place(u,v);
    coords.set(p,[(1+u)*.5,v]);
    return p;
  },(a,b,c)=>{
    ground.add(a,b,c);
    face(terrain,a,b,c);
  },random);
  const population=forest&&growth?planStand({...options,sample:ground.sample,noise,seed,treeLine}):null;
  const shadeTrees=population?population.plants.filter(p=>p.d<76&&p.adult&&!p.snag):[];
  const shadeAt=(x,d)=>min(1,shadeTrees.reduce((s,p)=>{
    const r=(x-p.x)**2+(d-p.d)**2;
    return s+(r<.1*p.h*p.h?max(0,1-r/(.1*p.h*p.h)):0);
  },0));
  terrain.baseColorPng=paintRelief(terrain,place,noise,snowLine,treeLine,{
    wetBand:enhanced?wetBand:0,bed:[.165,.173,.145],moraine:[.115,.088,.059],moss:[.032,.043,.016],
    stone:cliffs?(enhanced?[.084,.081,.077]:[.255,.185,.122]):[.156,.137,.12]});  // Seed shores with graded gravel, then place trees only above storm level.
  for(const [cx,cd,,rx,rd] of islands) {
    for(let i=0;i<94;i++){
      const a=circle*random(), f=.68+.44*random();
      const x=cx+rx*f*cos(a), d=cd+rd*f*sin(a)-(x-cx)*.32;
      const h=ground.sample(x,d);
      const r=(.048+.69*random()**3)*min(2,cd/12);
      if(h < -r*.47 || (cliffs&&h>1.1))continue;
      rock(h<.075?wet:random()<.43?granite:shale,x,h,d,r,random);
    }
    if(forest&&!enhanced)for(let i=0;i<(cd<40?22:50);i++){
      const x=cx+(random()-.5)*rx*1.86, d=cd+(random()-.5)*rd*1.94-(x-cx)*.32;
      const y=ground.sample(x,d);
      if(y<.58||y>=treeLine||d<12||abs(x)>d*.82)continue;
      const h=min(d*.38,2+random()**2*6+(d<35?3.45*max(0,y-.46):0));
      const foliage=needles[floor(random()*3.18)];
      const exposed=d<31&&x>-10&&h>2.6;
      pine(timber,exposed?boughs:foliage,x,y-.2,d,h,random);
      for(let k=branchFlex.length*3;k<boughs.positions.length;k+=3){
        const above=max(0,(boughs.positions[k+1]-y)/h);
        const radius=hypot(boughs.positions[k]-x,boughs.positions[k+2]+d);
        branchFlex.push((.045+above*.12)*min(1,radius*2.2));
      }
    }
    if(cd>33) continue;
    for(let i=0;i<135;i++){
      const x=cx+(random()-.5)*rx*2, d=cd+(random()-.5)*rd*2-(x-cx)*.32;
      const y=ground.sample(x,d);
      if(y<.073||abs(x)>d*.8)continue;
      for(let n=0;n<9;n++){
        const a=circle*random(),u=x+.13*cos(a),v=d+.13*sin(a);
        const base=ground.sample(u,v);
        if(base<0)continue;
        const tip=xyz(u+.061*cos(a)+.033,base+.017+random()**2*.185,v+.086*sin(a));
        const p=xyz(u-.007,base-.04,v), q=xyz(u+.007,base-.04,v);
        face(random()<.3?straw:grass,p,q,tip);
      }
    }
  }
  // Compact closed crowns form the distant silhouette. Restrict by elevation
  // and vary the density in groves instead of covering the whole mountainside.
  if(forest&&!enhanced)for(let i=0;i<3550;i++) {
    const d=59+random()*153, x=(random()-.5)*d*1.52;
    const y=ground.sample(x,d);
    if(y<.17 || y>treeLine || noise(x/12,d/24)<-.43)continue;
    const h=(1.35+3.1*random())*(1.05-y/(2*treeLine));
    const s=h*(.11+.093*random());
    const apex=xyz(x+s*(random()-.5),y+h,d);
    const base=xyz(x,y-h*.21,d);
    const group=needles[floor(random()*3.05)];
    // Offset the open sprays spirally. Keep both a shaded central leader
    // and small gaps in the crown, even at medium range.
    for(let j=0;j<11;j++){
      const level=(j+random()*.74)/12,theta=j*2.4+x*.37;
      const radius=s*(1.27-level)*(.65+.58*random());
      const center=blend(base,apex,level);
      const tip=blend(base,apex,min(1,level+.16+.22*random()));
      const branch=(a,r,t)=>[center[0]+r*radius*sin(a),center[1]+t*h,center[2]+r*radius*cos(a)];
      const outer=branch(theta,1,-.02);
      face(group,tip,branch(theta-.94,.56,.038),outer,tip,outer,branch(theta+1.31,.73,.096));
    }
  }
  // Shore wrack and shingle around the larger stones break up the waterline.
  for(const [cx,cd,,rx,rd] of islands.filter(([,d])=>d<33)){
    for(let i=0;i<115;i++) {
      const a=circle*random(),f=.84+.21*random();
      const x=cx+f*rx*cos(a),d=cd+f*rd*sin(a)-(x-cx)*.32;
      const y=ground.sample(x,d);
      if(y<-.03 || y>.43 || abs(x)>d*.79)continue;
      rock(random()<.5?wet:shale,x,y,d,.028+random()*.061,random);
    }
  }
  // Broken talus on the near banks. Weight distribution toward channels,
  // exposing bare ground between patches rather than paving the whole shore.
  for(let i=0;i<2450;i++){
    const d=4+14*random(),x=(random()-.5)*d*1.5,y=ground.sample(x,d);
    if(y<-.16||y>1.75||noise(x*1.4,d*1.38)<-.25)continue;
    const r=.019+.135*random()**3;
    rock(y<.16?wet:random()<.4?shale:granite,x,y,d,r,random);
  }
  // Small cushion plants grow in colonies above the splash line. Ground
  // each rosette independently so colony edges follow the exposed bank.
  for(let i=0;i<850;i++) {
    const d=6+11*random(),x=(random()-.5)*1.5*d;
    const y=ground.sample(x,d);
    if(y<.142||y>1.21||noise(x*1.36,d*1.12)<-.13)continue;
    for(let j=0;j<8;j++){
      const u=x+.49*(random()-.5),v=d+.4*(random()-.5);
      const base=ground.sample(u,v);
      if(base<.095||abs(y-base)>.14)continue;
      const root=xyz(u,base-.024,v);
      const radius=.032+.105*random();
      for(let k=0;k<6;k++) {
        const a=2.4*k+1.2*random(),l=radius*(.53+.7*random());
        const dx=l*cos(a),dd=l*sin(a);
        const end=xyz(u+dx,base+l*(.41+.43*random()),v+dd);
        const left=xyz(u+.59*dx-.22*dd,base+l*.68,v+.59*dd+.22*dx);
        const right=xyz(u+.48*dx+.18*dd,base+l*.62,v+.48*dd-.18*dx);
        face(random()<.16?ochre:herbs,root,right,left,right,end,left);
      }
    }
  }
  // Sort deposited grit into small bars. Use a separate stream so adding
  // near-field detail cannot rearrange the forest, water or larger rocks.
  const {random:scatter}=field(seed^0x376ec5);
  const grit=solid("sediment",[.087,.067,.051],.81);
  groups.push(grit);
  for(let i=0;i<4900;i++){
    const d=3+16*scatter(),x=(scatter()-.5)*d*1.53,y=ground.sample(x,d);
    if(y<-.04||y>1.21||scatter()>.19+.58/(1+y*5)+noise(x*1.9,d*.87)*.31)continue;
    for(let k=0;k<6;k++){
      const u=x+(scatter()-.5)*.58,v=d+(scatter()-.5)*.29,b=ground.sample(u,v);
      if(b<-.025||abs(b-y)>.1)continue;
      const r=.006+.03*scatter()**2, p=xyz(u,b+r*(.16+.46*scatter()),v);
      const rim=Array.from({length:4},(_,j)=>{
        const a=j*PI/2+u+.44*scatter(),xx=u+1.31*r*cos(a),dd=v+r*sin(a);
        const base=ground.sample(xx,dd);
        return xyz(xx,(Number.isFinite(base)?base:b)-.003,dd);
      });
      for(let j=0;j<4;j++)face(grit,p,rim[j],rim[(j+1)%4]);
    }
  }
  // Break the large mats of moss up with fine blades. The bases
  // are anchored to the sampled triangles rather than to the height field.
  for(let i=0;i<1800;i++){
    const d=5+14*scatter(),x=(scatter()-.5)*1.5*d,y=ground.sample(x,d);
    if(y<.065||y>1.27||noise(.95*x,1.13*d)<-.08)continue;
    const size=.05+.13*scatter();
    for(let j=0;j<9;j++){
      const a=circle*scatter(),u=x+.09*sin(a),v=d+.09*cos(a);
      const base=ground.sample(u,v);
      if(base<.035)continue;
      const h=size*(.29+.69*scatter()),w=.001+h*.036;
      const root=xyz(u,base-.008,v), edge=xyz(u+w,base-.008,v);
      const tip=xyz(u+.61*h*sin(a),base+h,v+.61*h*cos(a));
      // Grass animation uses one independent root pair per blade.
      face(scatter()<.31?straw:grass,root,edge,tip);
    }
  }
  if(enhanced) {
    const drift=solid(cliffs?"kelp":"deadwood",cliffs?[.071,.044,.013]:[.153,.091,.046],cliffs?.32:.81);
    const spray=solid(cliffs?"samphire":"juniper",[.052,.083,.021]);
    groups.push(drift,spray);
    for(const [cx,cd,,rx,rd] of islands.filter(([,d])=>d<66)){
      for(let j=0;j<335;j++){
        const random=stream(seed,"shore."+cx+"."+cd+"."+j);
        const a=circle*random(),f=random()**.5*1.12;
        const x=cx+f*rx*cos(a),d=cd+f*rd*sin(a)-(x-cx)*.32;
        const y=ground.sample(x,d);
        if(y<.006||abs(x)>d*.81)continue;
        if(y<wetBand&&j<65*(cliffs?wrack:1)){
          const len=cliffs?.16+.44*random():.25+random()**2*1.8;
          const dir=a+PI/2;
          const w=.009+len*.033;
          let prev;
          for(let i=0;i<8;i++){
            const u=x+len*cos(dir)*i/7,v=d+len*sin(dir)*i/7+.032*sin(i*.87);
            const h=ground.sample(u,v);
            if(!Number.isFinite(h)||abs(h-y)>.18)break;
            const ring=Array.from({length:5},(_,k)=>xyz(u-w*sin(dir)*cos(k*circle/5),
              h+w*(.51+sin(k*circle/5)),v+w*cos(dir)*cos(k*circle/5)));
            if(prev)for(let k=0;k<5;k++){
              const n=(k+1)%5;
              face(drift,prev[k],ring[k],prev[n],prev[n],ring[k],ring[n]);
            }
            prev=ring;
          }
        }
        if(y<.16||noise(x*.68,d*.81)<-.19||cliffs&&y>.76)continue;
        if(options.clearingRadius&&hypot(x-(options.clearingX??0),d-(options.clearingDepth??0))<=options.clearingRadius)continue;
        const height=(cliffs?.15:.68)*(.21+.89*random())*(.66+.34*noise(x,d))*
          (growth?1+growth*(.33-.85*shadeAt(x,d)):1);
        const root=xyz(x,y-.035,d);
        for(let k=0;k<17;k++){
          const angle=2.4*k+random()*.53,r=height*random()**.5;
          const end=xyz(x+r*cos(angle),y+height*(.63+random()*.65)-r*.59,d+r*sin(angle));
          const mid=blend(root,end,.58);
          if(moss>0){
            // Open, small-leaved understory with visible internodes.
            const stem=blend(root,end,.94);
            face(spray,root,[root[0]+.004,root[1],root[2]+.004],stem);
            for(let l=0;l<5;l++){
              const t=.27+.17*l,stemPoint=blend(root,stem,t);
              const a=angle+(l%2?1:-1)*(.83+.33*cos(4*k+l));
              const size=.017+.056*height*(1.4-t);
              const outer=xyz(stemPoint[0]+size*cos(a),stemPoint[1]+size*.51,-stemPoint[2]+size*sin(a));
              const centre=blend(stemPoint,outer,.56);
              const blade=s=>[centre[0]+s*size*.22*sin(a),centre[1]+size*.21,centre[2]+s*size*.22*cos(a)];
              const left=blade(-1),right=blade(1);
              face(spray,stemPoint,left,right,right,left,outer);
            }
            continue;
          }
          const wing=s=>[mid[0]+s*height*.18*sin(angle),mid[1]+height*.2,mid[2]+s*height*.18*cos(angle)];
          const left=wing(-1),right=wing(1);
          face(spray,root,left,right,right,left,end);
        }
      }
    }
    soften([drift,spray]);
    if(moss>0){
      const cover=solid("bank-moss",cushion?[.039,.054,.014]:[.065,.083,.018],.94);
      const buds=solid("moss-buds",cushion?[.087,.102,.028]:[.132,.141,.037],.8);
      const litter=solid("duff",[.141,.074,.029],.77);
      groups.push(cover,buds,litter);
      const rockSurvey=createGroundSampler(.31);
      if(cushion){
        cover.charts=new Map();
        for(const rock of [wet,granite,shale]){
          const verts=[...rock.refs.keys()];
          for(let i=0;i<rock.indices.length;i+=3){
            const a=verts[rock.indices[i]];
            if(a[2]>-28)rockSurvey.add(a,verts[rock.indices[i+1]],verts[rock.indices[i+2]]);
          }
        }
      }
      const heightAt=(x,z)=>max(ground.sample(x,-z),rockSurvey.sample(x,-z,true));
      for(const surface of [wet,granite,shale,terrain]){
        const limit=options.canopy?675:350;
        let placed=0;
        const vertices=[...surface.refs.keys()];
        for(let i=0;i<surface.indices.length;i+=3){
          const a=vertices[surface.indices[i]];
          if(a[2]<-26||a[1]<-.25||a[1]>2.3)continue;
          const b=vertices[surface.indices[i+1]],c=vertices[surface.indices[i+2]];
          const [dx,dy,dz]=b.map((v,k)=>v-a[k]),[ex,ey,ez]=c.map((v,k)=>v-a[k]);
          const projected=dz*ex-dx*ez;
          if(projected<=0)continue;
          const normal=hypot(projected,dy*ez-dz*ey,dx*ey-dy*ex);
          if(projected<.32*normal)continue;
          const rand=stream(seed,"moss."+surface.id+"."+i);
          // Number of samples follows area, never tessellation density.
          const samples=floor(rand()+normal*(cushion?(surface===terrain?13:29):49));
          for(let k=0;k<samples;k++){
            const u=Math.sqrt(rand()),p=blend(a,blend(b,c,rand()),u);
            const [x,y,z]=p;
            if(y<.041||y>1.92||abs(x)>-z*.85)continue;
            const shade=.49+.41*noise(.86*x,.94*z)+.29*noise(5*x,4*z)+(growth?.32*growth*shadeAt(x,-z):0);
            if(rand()>=moss*shade*min(1,(y-.041)*8))continue;
            if(cushion){
              if(placed>=limit||abs(heightAt(x,z)-y)>.005)continue;
              const radius=(.026+.103*rand()**1.5)*(surface===terrain?1.25:.94);
              const tuft=mossTuft(heightAt,p,radius,cushion,rand);
              if(!tuft)continue;
              placed++;
              for(const tri of tuft.faces){
                for(const v of tri)cover.charts.set(v,[v[0]*.83,v[2]*.83]);
                face(cover,...tri);
              }
              for(const tri of tuft.buds)face(buds,...tri);
              continue;
            }
            const size=.028+.103*rand(),spin=rand()*circle;
            // Sink the rim into the sampled plane. The raised centre
            // stays attached even across an exposed edge of the rock.
            const point=(a,r,h)=>{
              const X=size*r*cos(a),Z=size*r*.81*sin(a);
              return [x+X,y+size*h+((dz*ey-dy*ez)*X+(dy*ex-dx*ey)*Z)/projected,z+Z];
            };
            const top=point(spin,.15,.17+.17*rand());
            const rim=Array.from({length:7},(_,j)=>point(spin-j*circle/7,.67+.62*rand(),-.093));
            for(let j=0;j<7;j++){
              const next=rim[(j+1)%7];
              face(cover,rim[j],next,top);
              const t=.32+.59*rand(),q=blend(top,rim[j],t);
              const tip=[q[0]+.007*rand(),q[1]+size*(.08+.21*rand()),q[2]+.006*rand()];
              face(rand()<.36?buds:cover,q,blend(q,blend(top,next,t),.26),tip);
            }
          }
        }
      }
      for(let i=0;i<3600;i++){
        const rand=stream(seed,"litter."+i);
        const d=5+19*rand(),x=d*(rand()-.5)*1.48,y=ground.sample(x,d);
        if(y<.064||y>1.72||rand()>moss)continue;
        for(let j=0;j<6;j++){
          const angle=rand()*circle,r=.035+.23*rand()**3;
          const a=x+.4*(rand()-.5),b=d+.31*(rand()-.5);
          const u=a+r*cos(angle),v=b+r*sin(angle);
          const h=ground.sample(a,b),height=ground.sample(u,v);
          if(h<.04||height<.02||abs(height-h)>r*.82)continue;
          const base=xyz(a,h-.003,b),tip=xyz(u,height-.002,v);
          const z=ground.sample((u+a)/2,(v+b)/2);
          if(!Number.isFinite(z))continue;
          const mid=xyz((u+a)/2,z+.008,(v+b)/2);
          const w=.002+.005*rand(),side=t=>[mid[0]+w*t*sin(angle),mid[1]-.006,mid[2]+w*t*cos(angle)];
          const left=side(-1),right=side(1);
          face(litter,base,left,mid,mid,left,tip,mid,tip,right,right,base,mid);
        }
      }
      soften([cover,buds,litter]);
    }
    if(cliffs&&fracture){
      // Outcrops along the same dipping strike. Broken rims and chipped
      // caps rise from the actual tessellation and extend below it.
      const basalt=solid("basalt",[.074,.071,.068],.68);
      const brine=solid("brine",[.026,.034,.029],.29);
      groups.push(basalt,brine);
      for(let j=0;j<4450;j++){
        const rand=stream(seed,"joint."+j);
        const d=4+rand()**1.36*80,x=(rand()-.5)*1.68*d;
        const y=ground.sample(x,d);
        if(y<-.13||y>19||rand()>fracture)continue;
        const slope=abs(ground.sample(x+.42,d)-y)+abs(ground.sample(x,d+.42)-y);
        if(y>1&&slope<.28)continue;
        const r=min(1.38,.028*d)*(.29+.79*rand()),rise=r*(.31+rand()*(y<.26?.36:.91));
        const mat=y+rise*.55<wetBand?brine:basalt;
        const uv=mat.charts??=new Map();
        const point=(x,y,d)=>{
          const p=xyz(x,y,d);
          uv.set(p,[x*.43+d*.21,y*.62+d*.37]);
          return p;
        };
        const top=point(x,y+rise,d),phase=.23+.49*noise(x/5,d/8);
        const joints=Array.from({length:7},(_,k)=>[phase+circle*(k+.23*rand())/7,r*(.71+.36*rand())]);
        let prev;
        for(const [t,w] of [[-2,1.07],[.46,1],[.91,.84],[1,.64]]){
          const ring=joints.map(([a,q])=>{
            const u=q*w*cos(a),v=q*w*sin(a)*.79;
            return point(x+u+t*r*.09,y+rise*t+u*.22+v*.12+.13*r*(rand()-.5),d+v);
          });
          for(let k=0;k<7;k++){
            const n=(k+1)%7;
            if(prev)face(mat,prev[k],prev[n],ring[k],ring[k],prev[n],ring[n]);
            if(t===1)face(mat,ring[k],ring[n],top);
          }
          prev=ring;
        }
      }
      soften([basalt,brine]);
    }
  }
  if(alpineDetail)carveAlpine(terrain,coords,height,noise,treeLine,snowLine,alpineDetail);
  soften([terrain,wet,shale,granite,timber,grit]);
  soften(needles.filter(g=>g.indices.length));
  const result=scene(groups);
  const root=result.meshes.find(m=>m.id==="uplands");
  root.uv=[...terrain.refs.keys()].flatMap(p=>coords.get(p));
  const waterMesh=result.meshes.find(m=>m.id==="glacial-water");
  // Water's microscopic roughness is a separate optical term from the
  // travelling waves. At calm wind approach the native alpha floor.
  const calm=alpineDetail/(1+2.5*wind*wind);
  if(calm)result.materials.find(m=>m.id==="glacial-water").roughness=mix(.047,.0317,calm);
  waterMesh.uv=[];
  const meshSamples=[];
  for(const mesh of result.meshes) {
    if(["shale","wet-gneiss","granite","basalt","brine"].includes(mesh.id)){
      stainStone(mesh,result.materials.find(m=>m.id===mesh.id),noise);
    }
    if(mesh.uv)mesh.uv=mesh.uv.map(v=>+v.toFixed(6));
    mesh.positions=mesh.positions.map(v=>+v.toFixed(6));
    if(mesh.id==="windward"){
      meshSamples.push(animate(mesh,(p,i,t)=>{
        const impulse=gust(p[i],-p[i+2],t*t/2)*wind*branchFlex[i/3];
        p[i]=+(p[i]+impulse).toFixed(6);
        p[i+1]=+(p[i+1]-.2*impulse).toFixed(6);
      },5));
    }
    if(["sedge","wild-oats"].includes(mesh.id)){
      // Root-to-tip blade topology permits a zero-weight root constraint
      // without storing a full vertex rig in every frame.
      meshSamples.push(animate(mesh,(p,i,t)=>{
        if(i%9!==6)return;
        const shelter=.5+.35*noise(p[i]/3,p[i+2]/4);
        const lag=mesh.id==="sedge"?.93:1.07;
        const strength=gust(p[i],-p[i+2],t**lag/2**(lag-1))*shelter*wind;
        p[i]=+(p[i]+.29*strength).toFixed(6);
        p[i+1]=+(p[i+1]-.031*strength).toFixed(6);
      },7));
    }
  }
  const depth=[];
  const shelter=[];
  for(let i=0;i<waterMesh.positions.length;i+=3){
    const x=waterMesh.positions[i],d=-waterMesh.positions[i+2];
    waterMesh.uv.push(x/8,d/8);
    depth.push(max(0,-height(x,d)));
    if(calm){
      // Connected, quiet intervals between wind streaks, not independent
      // per-vertex jitter. Preserve wave phase and the zero shoreline.
      const exposure=smooth(min(1,abs(noise(x*.13+d*.083,d*.42))*1.34));
      shelter.push(1-calm*(.82-.45*exposure));
    }
  }
  meshSamples.push(animate(waterMesh,(p,i,t)=>{
    if(p[i+1]>-1)p[i+1]=+(heightAt(p[i],-p[i+2],t,wind,depth[i/3],options.ripple)*
      (shelter[i/3]??1)).toFixed(6);
  },13));
  waterMesh.normals=normals(waterMesh);
  result.clips.push({id:"swell",loop:false,durationMs:2000,tracks:[],meshSamples});
  if(enhanced&&forest)diagnostics.stand=plantStand(result,{...options,sample:ground.sample,noise,seed,wind,treeLine,population});
  return result;
}
