// Freeze the current lab pose into ordinary, editable Foundry triangles.
// Laboratory lighting and view-dependent shaders stay in the lab.
export function studyScene(parts) {
  const transform = () => ({translation:[0,0,0],scale:[1,1,1],rotation:[0,0,0,1],pivot:[0,0,0]});
  return {
    version:1, up:"Y", units:"m", clips:[],
    nodes:parts.map(({id,name})=>({id,name,parentId:null,transform:transform(),meshId:id,materialId:id})),
    materials:parts.map(({id,name,baseColor,metallic,roughness})=>({id,name,baseColor,metallic,roughness})),
    meshes:parts.map(({id,positions,indices,normals})=>({id,positions,indices,...(normals?{normals}:{})})),
  };
}

export function solid(mesh,id,name,scale) {
  const positions = Array.from(mesh.geometry.attributes.position.array,(v,i) => {
    const axis = "xyz"[i%3];
    return scale*(mesh.position[axis]+v*mesh.scale[axis]);
  });
  const material = mesh.material;
  return {id,name,positions,indices:Array.from(mesh.geometry.index.array),baseColor:material.color.toArray(),
    metallic:material.metalness,roughness:material.roughness};
}

// Sweep triangular tubes along wind-displaced centerlines. Parallel transport
// the first radial vector so that steep bends cannot flip the profile.
export function freezeGroom(data,segments,[wx,wy],sheen,scale) {
  const {position,bend,fiber,count}=data;
  const locks=["Umber","Copper","Honey"].map((name,i)=>({
    id:"lock-"+i,name,positions:[],indices:[],normals:[],metallic:.08,roughness:.7-.42*sheen,
    baseColor:[[.12,.035,.017],[.31,.089,.027],[.52,.21,.067]][i]
  }));
  for(let h=0;h<count;h++){
    const start=h*(segments+1)*2;
    const pigment=fiber[4*start+1];
    const part=locks[pigment<.82?0:pigment<1.14?1:2];
    const {positions,indices,normals}=part;
    const first=positions.length/3;
    const curve=[];
    for(let j=0;j<=segments;j++){
      const i=start+j*2, x=bend[i*2], y=bend[i*2+1];
      const d=wx*x+wy*y;
      curve.push([position[i*3]+d,position[i*3+1]-.42*d,position[i*3+2]+.37*(wy*x-wx*y)]);
    }
    let u=[0,0,1];
    for(let j=0;j<=segments;j++){
      const prev=curve[Math.max(0,j-1)],next=curve[Math.min(segments,j+1)];
      const vec=next.map((v,k)=>v-prev[k]), length=Math.hypot(...vec);
      const [x,y,z]=vec.map(v=>v/length);
      const dot=x*u[0]+y*u[1]+z*u[2];
      u=[u[0]-x*dot,u[1]-y*dot,u[2]-z*dot];
      if(Math.hypot(...u)<1e-8)u=Math.abs(x)<.8?[0,z,-y]:[-z,0,x];
      const len=Math.hypot(...u);
      u=u.map(v=>v/len);
      const v=[y*u[2]-z*u[1],z*u[0]-x*u[2],x*u[1]-y*u[0]];
      const radius=Math.abs(fiber[4*(start+2*j)]);
      for(let t=0;t<3;t++){
        const a=2*Math.PI*t/3;
        for(let k=0;k<3;k++){
          const n=u[k]*Math.cos(a)+v[k]*Math.sin(a);
          normals.push(n);
          positions.push((curve[j][k]+n*radius)*scale);
        }
        if(j<segments){
          const b=first+3*j+t, c=first+3*j+(t+1)%3;
          indices.push(b,c,b+3,c,c+3,b+3);
        }
      }
    }
    const end=first+3*segments;
    indices.push(first,first+2,first+1,end,end+1,end+2);
  }
  return locks.filter(part=>part.indices.length);
}
