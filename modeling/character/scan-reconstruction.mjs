import {PNG} from "pngjs";
import {Vector3} from "three";
import {Surface} from "./surface.mjs";
import {transform} from "./performance.mjs";
import {capturePortrait} from "./scan.mjs";
import {projectReference,solveViews} from "./scan-stereo.mjs";
import {registeredField} from "./scan-fields.mjs";
import {sculptCapture} from "./scan-relief.mjs";

// Sparse, pre-matched observations. Every interpolation is locally
// normalized and falls back to the original surface outside support.
function neighborhood(samples,radius){
  const cells=new Map(),index=x=>Math.floor(x/radius);
  for(const s of samples){
    const k=s.anchor.map(x=>index(x*1000)).join();
    if(!cells.has(k))cells.set(k,[]);
    cells.get(k).push(s);
  }
  return (x,y,z,base,read)=>{
    let weight=0,total=0,peak=0;
    const a=index(x),b=index(y),c=index(z);
    for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++)for(let k=c-1;k<=c+1;k++){
      const list=cells.get([i,j,k].join());
      if(list)for(const s of list){
        const [u,v,w]=s.anchor;
        const r=((x-u*1000)**2+(y-v*1000)**2+(z-w*1000)**2)/radius**2;
        if(r>=1)continue;
        const t=(1-r)**3;
        peak=Math.max(t,peak);weight+=t;total+=read(s)*t;
      }
    }
    return weight?base+(total/weight-base)*peak:base;
  };
}
const encode=x=>255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055);

export function reconstructPortrait(source,master,observations,pin,{radiusMm=3,fixture=false,rasters}={}){
  if(!Number.isFinite(radiusMm)||radiusMm<=0||radiusMm>10)throw Error("Invalid support");
  const capture=capturePortrait(source,master);
  const {world,scene}=capture,mesh=scene.meshes[0];
  const evidence=solveViews(observations,pin,master,mesh,rasters);
  if(evidence.kind!==(fixture?"fixture":"capture"))throw Error("Expected independent observations");
  const samples=evidence.samples,blend=neighborhood(samples,radiusMm);
  const output=sculptCapture(mesh,(x,y,z)=>blend(x,y,z,0,s=>s.offsetMm),{refine:false});
  // Check the delivered surface too. A good triangulation can drift when
  // adjacent correspondences are smoothed or only normal motion is allowed.
  const {tracks,cameras}=JSON.parse(new TextDecoder().decode(observations));
  for(const [i,s] of samples.entries()){
    const o=tracks[i].observations.at(-1);
    const p=output.positions.slice(3*s.vertex,3*s.vertex+3);
    const [x,y]=projectReference(cameras[o.view],p);
    s.surfaceHeldPx=Math.hypot(x-o.pixel[0],y-o.pixel[1]);
    if(!(s.surfaceHeldPx<=.75))throw Error("Post-fit reprojection drift");
  }
  const skin=scene.materials[0],image=PNG.sync.read(Buffer.from(skin.baseColorPng));
  const {width,height,data}=image;
  for(let channel=0;channel<3;channel++){
    const chart={width,height,values:Array.from({length:width*height},(_,i)=>data[4*i+channel])};
    registeredField(mesh,chart,(x,y,z,value)=>blend(x,y,z,value,s=>encode(s.diffuse[channel])))
      .values.forEach((v,i)=>{data[4*i+channel]=v});
  }
  skin.baseColorPng=[...PNG.sync.write(image,{colorType:2,inputColorType:6,inputHasAlpha:true})];
  const rough=world.roughnessMap.skin;
  rough.response=registeredField(mesh,rough.response,(x,y,z,h)=>blend(x,y,z,h,
    s=>128*s.width/skin.roughness));
  // Specular share is a normalized material control. A polarization
  // difference alone does not measure a BRDF or scattering length.
  const base={width:512,height:512,values:Array(512**2).fill(70)};
  world.skinOptics.skin.reflection=registeredField(mesh,base,(x,y,z,h)=>blend(x,y,z,h,
    s=>255*(.2126*s.specular[0]+.7152*s.specular[1]+.0722*s.specular[2])));
  scene.meshes[0]=output;
  const roots=[],proxy=new Surface();
  for(const s of samples.filter(s=>s.root)){
    const p=new Vector3().fromArray(output.positions,3*s.vertex).multiplyScalar(1000);
    const n=new Vector3().fromArray(output.normals,3*s.vertex).normalize();
    if(roots.some(v=>p.distanceToSquared(v)<.01))throw Error("Overlapping root registration");
    roots.push(p);
    // Only the location comes from observation. Shaft length and rake
    // remain estimates. Keep the base embedded in the reconstructed skin.
    proxy.sweep(t=>p.clone().addScaledVector(n,.46*t-.036).toArray(),t=>.031*(1-.5*t),1,4);
  }
  if(roots.length){
    const id="registeredHair";
    scene.meshes.push(proxy.mesh(id));
    scene.materials.push({id,baseColor:[.054,.038,.03],metallic:0,roughness:.58});
    scene.nodes.push({id,transform:transform(),meshId:id,materialId:id,parentId:null});
    world.hair=[id];
  }
  return {...capture,evidence,rootPositionsMm:roots.map(v=>v.toArray())};
}
