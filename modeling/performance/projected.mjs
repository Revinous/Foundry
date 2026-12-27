import {Matrix4,Vector3} from "three";

// Compare directly corresponding vertices in two sampled frames. This measures
// possible image motion. Occlusion, focus, shading and filtering are unobserved.
export function projectedChange(before,after,ids){
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)throw Error("Select distinct nodes");
  const a=before.camera,b=after.camera;
  const same=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<1e-9;
  if(!same(before.timeMs,after.timeMs)||!same(a.halfWidth,b.halfWidth)||a.halfWidth<=0||
    ![a.width,a.height].every(n=>Number.isSafeInteger(n)&&n>0)||a.width!==b.width||a.height!==b.height||
    !["eye","center"].every(k=>a[k].length===3&&b[k].length===3&&a[k].every((v,i)=>same(v,b[k][i]))))
    throw Error("Expected matched sample and camera");
  const eye=new Vector3(...a.eye),axis=new Vector3(...a.center).sub(eye);
  const focal=.5*a.width*axis.length()/a.halfWidth;
  axis.normalize();
  const right=axis.clone().cross(new Vector3(0,1,0)).normalize(),up=right.clone().cross(axis);
  if(!right.lengthSq()||!Number.isFinite(focal))throw Error("Invalid camera");
  function project({scene,pose},id){
    const node=scene.nodes.find(n=>n.id===id),state=pose.nodes.find(n=>n.id===id);
    const mesh=scene.meshes.find(m=>m.id===node?.meshId);
    if(!mesh||!state||state.hidden)throw Error("Unavailable target node");
    const pos=pose.meshSamples?.find(m=>m.meshId===mesh.id)?.positions??mesh.positions;
    const matrix=new Matrix4().fromArray(state.worldMatrix);
    const point=new Vector3();
    const vertices=[];
    for(let i=0;i<pos.length;i+=3){
      point.fromArray(pos,i).applyMatrix4(matrix).sub(eye);
      const z=axis.dot(point);
      const x=focal*right.dot(point)/z,y=focal*up.dot(point)/z;
      if(![x,y,z].every(Number.isFinite))throw Error("Non-finite projection");
      vertices.push(z>0&&Math.abs(x)<a.width/2&&Math.abs(y)<a.height/2?[x,y]:null);
    }
    return {vertices,mesh};
  }
  return Object.fromEntries(ids.map(id=>{
    const x=project(before,id),y=project(after,id);
    if(x.mesh.id!==y.mesh.id||x.mesh.indices.length!==y.mesh.indices.length||
      x.mesh.indices.some((v,i)=>v!==y.mesh.indices[i])||x.vertices.length!==y.vertices.length)
      throw Error("Changed topology");
    let matched=0,maxPixels=null,clipped=0;
    for(const [i,p] of x.vertices.entries()){
      const q=y.vertices[i];
      if(!p||!q){clipped++;continue;}
      matched++;
      maxPixels=Math.max(maxPixels??0,Math.hypot(p[0]-q[0],p[1]-q[1]));
    }
    return [id,{matched,clipped,maxPixels,occlusionChecked:false}];
  }));
}
