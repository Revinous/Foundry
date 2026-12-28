import * as T from "three";

// Neutral geometry inspection without skin textures, hair or painted features.
export function inspectBust(canvas,character,{contactShadows=false}={}){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(720,800,false);
  renderer.clippingPlanes=[new T.Plane(new T.Vector3(0,1,0),.138)];
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(19,.9,.1,2);
  scene.background=new T.Color(0x363b42);
  camera.position.set(0,-.024,.97);
  const group=new T.Group();
  scene.add(group);
  const material=new T.MeshStandardMaterial({color:0xbdb3aa,roughness:.86});
  const face=character.scene.meshes.find(m=>m.id==="face");
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(face.positions,3));
  geometry.setIndex(face.indices);
  geometry.computeVertexNormals();
  const add=g=>{
    const mesh=new T.Mesh(g,material);
    mesh.castShadow=mesh.receiveShadow=true;
    group.add(mesh);
    return mesh;
  };
  add(geometry);
  const embedded=character.recipe.provider==="google-gnm-head-v4.0";
  if(embedded)for(const part of character.scene.meshes){
    if(part===face)continue;
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(part.positions,3));
    g.setIndex(part.indices);
    g.computeVertexNormals();
    add(g);
  }
  if(!embedded)for(const eye of Object.values(character.landmarks)){
    add(new T.SphereGeometry(.245*character.recipe.eyeSpacing,64,48)).position.fromArray(eye);
  }
  scene.add(new T.HemisphereLight(0xf2f7ff,0xc5b8b1,1.05));
  const key=new T.DirectionalLight(0xfff8ed,3);
  key.position.set(-.48,.62,.67);
  key.castShadow=true;
  Object.assign(key.shadow.camera,{left:-.27,right:.27,top:.27,bottom:-.27,near:.3,far:1.6});
  key.shadow.camera.updateProjectionMatrix();
  const size=contactShadows?4096:2048;
  key.shadow.mapSize.set(size,size);
  key.shadow.normalBias=contactShadows?.00027:.00036;
  if(contactShadows)material.shadowSide=T.DoubleSide;
  scene.add(key);
  const rim=new T.DirectionalLight(0xe1efff,2.2);
  rim.position.set(.6,.3,-.7);
  rim.castShadow=contactShadows;
  rim.shadow.camera.copy(key.shadow.camera);
  rim.shadow.mapSize.set(2048,2048);
  rim.shadow.normalBias=key.shadow.normalBias;
  scene.add(rim);
  return {
    setPositions(positions){
      if(embedded)throw Error("Reopen all GNM parts together");
      const attribute=geometry.attributes.position;
      if(positions.length!==attribute.array.length||!positions.every(Number.isFinite))throw Error("Invalid clay comparison");
      attribute.array.set(positions);
      attribute.needsUpdate=true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    },
    draw(degrees,inspectLips=false){
      camera.zoom=inspectLips?3.5:1;
      camera.position.y=inspectLips?-.068:-.024;
      camera.position.x=inspectLips?.068*Math.sin(degrees*Math.PI/180):0;
      camera.updateProjectionMatrix();
      group.rotation.y=degrees*Math.PI/180;
      group.position.set(-.012*Math.sin(group.rotation.y),0,-.012*(Math.cos(group.rotation.y)-1));
      renderer.render(scene,camera);
    },
    dispose(){
      for(const m of group.children)m.geometry.dispose();
      material.dispose();
      key.shadow.dispose();
      rim.shadow.dispose();
      renderer.dispose();
    }
  };
}








// Use one camera schedule for every candidate. Return the geometry ID with
// each raw PNG so an external reviewer can compare registered frames.
export async function captureClayViews(canvas,character,emit){
  const bytes=new TextEncoder().encode(JSON.stringify({
    face:character.recipe.provider==="google-gnm-head-v4.0"?character.scene.meshes:character.scene.meshes[0],eyes:character.landmarks,spacing:character.recipe.eyeSpacing
  }));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),
    b=>b.toString(16).padStart(2,"0")).join("");
  for(const contactShadows of [true,false]){
    const viewer=inspectBust(canvas,character,{contactShadows});
    try{
      for(const view of [0,45,-45,90,-90,180,"mouth"]){
        viewer.draw(view==="mouth"?0:view,view==="mouth");
        const png=canvas.toDataURL("image/png");
        if(!png.startsWith("data:image/png;base64,"))throw Error("Missing clay frame");
        await emit({hash,contactShadows,view,png});
      }
    }finally{
      viewer.dispose();
    }
  }
}
