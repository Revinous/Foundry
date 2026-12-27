import {Vector3} from "three";
import {PNG} from "pngjs";
import {registeredField} from "./scan-fields.mjs";
import {captureDigest} from "./scan.mjs";
import {sequence,Surface} from "./surface.mjs";
import {transform} from "./performance.mjs";

// Infer probable short-growth sites from negative local contrast in a
// registered color chart. A physical eligibility mask excludes eyes,
// nostrils, lips and other regions in which darkness is not stubble.
export function registeredGrowth(capture,approved,mask,{seed=5,density=1,length=.46,spacing=.43,contrast=8}={}){
  const {scene,world}=capture,id="stubble",mesh=scene.meshes[0];
  const material=scene.materials.find(m=>m.id===scene.nodes.find(n=>n.meshId===mesh.id)?.materialId);
  const png=Buffer.from(material?.baseColorPng??[]);
  if(png.length<32||captureDigest(png)!==approved||png.readUInt32BE(16)>1024||
    png.readUInt32BE(20)>1024||typeof mask!=="function"||!Number.isSafeInteger(seed)||
    ![density,length,spacing,contrast].every(Number.isFinite)||density<0||density>3||
    length<.15||length>2||spacing<.15||spacing>3||contrast<1||contrast>100||
    [...scene.meshes,...scene.nodes,...scene.materials].some(m=>m.id===id))
    throw Error("Invalid follicle reference");
  const {data,width,height}=PNG.sync.read(png);
  const light=new Float32Array(width*height),peaks=[];
  for(let i=0;i<light.length;i++)light[i]=(data[4*i]+2*data[4*i+1]+data[4*i+2])*.25;
  for(let y=3;y<height-3;y++)for(let x=3;x<width-3;x++){
    const i=y*width+x,h=light[i];
    if(data[i*4+3]<255||h<18||h>236||h>=light[i-1]||h>light[i+1]||h>=light[i-width]||h>light[i+width])continue;
    let ring=0;
    for(const k of [3,width*3,width*2+2,width*2-2])ring+=light[i-k]+light[i+k];
    const score=ring/8-h;
    if(score>=contrast)peaks.push({i,score});
  }
  // Interpolate registration and normals at identical atlas texel centres.
  const chart={width,height,values:Array.from(light.keys())};
  const sites=new Map(peaks.map(p=>[p.i,p]));
  for(const [name,surface] of [["root",mesh],["normal",{...mesh,positions:mesh.normals}]]){
    registeredField(surface,chart,(x,y,z,i)=>{
      const p=sites.get(i);
      if(p)p[name]=new Vector3(x,y,z);
      return 0;
    });
  }
  const accepted=[],grid=new Map(),proxy=new Surface(),strands=[];
  for(const {i,root,normal,score} of peaks.sort((a,b)=>b.score-a.score||a.i-b.i)){
    if(!root||!normal||normal.lengthSq()<1e-6)continue;
    const coverage=mask(root.x,root.y,root.z,score,i);
    if(!Number.isFinite(coverage)||coverage<0||coverage>1)throw Error("Invalid growth region");
    const rand=sequence(seed^Math.imul(i,0x9e3779b1));
    if(rand()>=coverage*density*Math.min(1,score/(2*contrast)))continue;
    const [a,b,c]=root.toArray().map(x=>Math.floor(x/spacing));
    let clear=true;
    for(let u=a-1;u<=a+1;u++)for(let v=b-1;v<=b+1;v++)for(let w=c-1;w<=c+1;w++){
      if(grid.get([u,v,w].join(","))?.some(p=>p.distanceToSquared(root)<spacing*spacing))clear=false;
    }
    if(!clear)continue;
    if(accepted.length>=36000)throw Error("Excessive registered follicles");
    const cell=[a,b,c].join(",");
    if(!grid.has(cell))grid.set(cell,[]);
    grid.get(cell).push(root);
    const n=normal.normalize(),flow=new Vector3(rand()-.5,-1,.7*rand()-.35).projectOnPlane(n);
    const direction=flow.multiplyScalar(.45+.47*rand()).addScaledVector(n,.53+.41*rand()).normalize();
    const confidence=Math.min(1,score/42);
    const size=length*(.44+.43*confidence+.52*rand());
    const radius=.014+.013*confidence+.009*rand();
    const path=t=>root.clone().addScaledVector(n,-.036).addScaledVector(direction,t*size);
    proxy.sweep(t=>path(t).toArray(),t=>radius*(1-.45*t),1,4);
    strands.push(Array.from({length:4},(_,j)=>[...path(j/3).multiplyScalar(.001).toArray(),.001*radius*(1-.15*j)]));
    accepted.push({pixel:i,pointMm:root.toArray(),score});
  }
  if(!accepted.length)throw Error("No eligible reference follicles");
  const geometry=proxy.mesh(id);
  scene.meshes.push(geometry);
  scene.materials.push({id,baseColor:[.073,.045,.034],metallic:0,roughness:.59,anisotropy:0});
  scene.nodes.push({id,transform:transform(),meshId:id,materialId:id,parentId:null});
  world.hair=[...(world.hair??[]),id];
  capture.shortStrands=strands;
  return accepted;
}
