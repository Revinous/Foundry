import {BufferGeometry,Float32BufferAttribute,Mesh,Raycaster,Vector3} from "three";
import {sequence,Surface} from "./surface.mjs";
import {transform} from "./performance.mjs";

// Register hand-placed guides once against the source view. Render cameras
// can then move freely. A missing hit invalidates the entire groom.
export function registerFibers(capture,camera,guides,{seed=1,lashes=1,brows=1,clustering=0,closedLid=false}={}){
  const {scene,world}=capture;
  const {width,height,halfWidth,center,eye}=camera;
  if(typeof closedLid!=="boolean"||!Number.isFinite(clustering)||clustering<0||clustering>1||![width,height,halfWidth].every(v=>Number.isFinite(v)&&v>0)||
    ![eye,center].every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite))||
    ![lashes,brows].every(x=>Number.isFinite(x)&&x>=0&&x<=1.5)||!Number.isSafeInteger(seed)||
    !Array.isArray(guides)||!guides.length||guides.length>8||world.curves)throw Error("Invalid scan guides");
  const geo=new BufferGeometry(),mesh=scene.meshes[0];
  geo.setIndex(mesh.indices);
  geo.setAttribute("position",new Float32BufferAttribute(mesh.positions,3));
  geo.setAttribute("normal",new Float32BufferAttribute(mesh.normals,3));
  const subject=new Mesh(geo);
  const o=new Vector3(...eye),v=new Vector3(...center).sub(o);
  const right=v.clone().cross(new Vector3(0,1,0)).normalize(),up=right.clone().cross(v).normalize();
  const scale=2*halfWidth/width,ray=new Raycaster(),proxy=new Surface(),strands=[];
  const sample=(x,y)=>{
    const d=v.clone().addScaledVector(right,(x-width/2)*scale).addScaledVector(up,(height/2-y)*scale);
    ray.set(o,d.normalize());
    const [hit]=ray.intersectObject(subject,false);
    if(!hit?.normal)throw Error("Missing guide contact");
    return hit;
  };
  try{
    for(const {kind,points} of guides){
      if(!["brow","lash"].includes(kind)||!Array.isArray(points)||points.length<2||points.length>64||
        !points.every(p=>Array.isArray(p)&&p.length===2&&p.every((x,i)=>Number.isFinite(x)&&x>=0&&x<(i?height:width))))
        throw Error("Invalid follicle guide");
      const brow=kind==="brow",amount=brow?brows:lashes;
      const dx=points.at(-1)[0]-points[0][0],sign=Math.sign(dx);
      if(!sign)throw Error("Empty guide");
      const random=sequence(seed^Math.round(points[0][0]*413+points[0][1]*107));
      const count=brow?420:135;
      // Adjacent shafts share a direction and converge near the tip.
      // Preserve the original random stream when clustering is disabled.
      const tuft=sequence(seed^Math.round(37*points[0][1]+dx*100));
      const clusters=[];
      for(let t=0;t<1;t+=.022+.067*tuft())clusters.push({t,lean:tuft()-.5,size:tuft()-.5});
      const amountGrouped=brow?0:clustering;
      for(let i=0;i<count;i++){
        const u=(i+random())/count,at=u*(points.length-1),j=Math.floor(at),f=at-j;
        const [x,y]=points[j].map((p,k)=>p+(points[j+1][k]-p)*f);
        const fade=Math.sin(Math.PI*u)**.45;
        const spread=(random()+random()-1)*(brow?8:1.4)*(.45+.55*fade);
        const keep=random(),sweep=random(),curl=random(),size=random(),shaft=random();
        if(keep>=amount*(.30+.38*fade))continue;
        const hit=sample(x,y+spread),n=hit.normal.normalize();
        const root=hit.point.multiplyScalar(1000).addScaledVector(n,-.08);
        // A closed lid can have upward-facing triangles along the seam.
        // Keep the actual contact normal at the root but grow away from
        // the fold in the registered frame, independent of the render view.
        if(closedLid&&!brow){
          const outward=v.clone().normalize().negate();
          n.projectOnPlane(up).multiplyScalar(.55).addScaledVector(outward,.65).normalize();
        }
        const tangent=right.clone().multiplyScalar(sign).projectOnPlane(n).normalize();
        const vertical=up.clone().projectOnPlane(n).normalize();
        const group=clusters.reduce((a,b)=>Math.abs(u-a.t)<Math.abs(u-b.t)?a:b);
        const length=(brow?5.9:6.8)*(.55+.48*size)*(.4+.6*fade)*
          (1+amountGrouped*(.56*group.size+.24*(size-.5)));
        const path=t=>{
          const s=length*t;
          return root.clone()
            .addScaledVector(tangent,s*(brow?.82:(u-.35)*.65+(sweep-.5)*.23+
              amountGrouped*(group.lean*.32+(group.t-u)*4*t)))
            .addScaledVector(vertical,s*(brow?.62-.9*u-.26*t+(sweep-.5)*.38-spread*.045:-.91+.44*t+(curl-.5)*.17))
            .addScaledVector(n,s*(brow?.27+.14*curl-.26*t:.49+.33*t))
            .toArray();
        };
        const radius=t=>(brow?.035:.045)*(.68+shaft*.65)*(1-.7*t*t);
        const strand=Array.from({length:6},(_,k)=>[...path(k/5).map(x=>x*.001),radius(k/5)*.001]);
        strands.push(strand);
        proxy.sweep(path,radius,5,3);
      }
    }
  }finally{geo.dispose();subject.material.dispose();}
  if(!strands.length)return capture;
  const id="facialFibers";
  scene.meshes.push(proxy.mesh(id));
  scene.materials.push({id,baseColor:[.029,.014,.009],metallic:0,roughness:.48,anisotropy:.64});
  scene.nodes.push({id,transform:transform(),meshId:id,materialId:id,parentId:null});
  world.curves={[id]:strands};
  world.hair=[id];
  return capture;
}
