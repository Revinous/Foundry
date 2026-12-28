import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {studioProbe} from "../viewer/portrait-hdr.mjs";

function fixture() {
  const scene=new T.Scene(),head=new T.Group(),key=new T.DirectionalLight(),rim=new T.DirectionalLight();
  const bytes=new Uint8Array(16*8*4);
  for(let i=0;i<bytes.length;i+=4)bytes.set(i<64?[128,64,16,131]:[128,64,32,129],i);
  const source={bytes,width:16,height:8,keyAzimuth:.67};
  const eye=()=>new T.ShaderMaterial({uniforms:{border:{},optics:{}},fragmentShader:"void main(){float filmLight=1.;float shelter=1.;gl_FragColor=vec4(c,1.);}"});
  const hair=new T.ShaderMaterial({uniforms:{wear:{},density:{}},vertexShader:"void main(){fiber=vec4(lit,1.);}"});
  const materials=[eye(),eye(),hair];
  for(const m of materials)head.add(new T.Mesh(new T.BufferGeometry(),m));
  scene.add(head,key,rim,new T.HemisphereLight());
  return {scene,head,key,rim,source,materials,run:()=>studioProbe(T,scene,head,key,rim,source)};
}
test("one radiance map drives both corneas, tear film, fibers and the physical environment",()=>{
  const f=fixture(),p=f.run(),map=f.scene.environment;
  assert.equal(map.mapping,T.EquirectangularReflectionMapping);
  assert.equal(map.colorSpace,T.LinearSRGBColorSpace);
  assert.equal(T.DataUtils.fromHalfFloat(map.image.data[0]),1);
  assert.equal(T.DataUtils.fromHalfFloat(map.image.data[7*16*4]),4);
  const [a,b,h]=f.materials;
  assert.ok(a.fragmentShader.includes("studioRGB(filmR"));
  assert.ok(b.fragmentShader.includes("studioRGB(R"));
  assert.ok(h.vertexShader.includes("studioRGB(cone"));
  for(const m of f.materials){
    assert.equal(m.uniforms.studioMap.value,map);
    assert.equal(m.uniforms.studioScale.value,f.scene.environmentIntensity);
  }
  for(const x of [-1,0,1]){
    f.key.position.set(x,.3,.71);p.update();
    const expected=new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationFromEuler(f.scene.environmentRotation)).transpose();
    for(const m of f.materials){
      assert.ok(m.uniforms.studioRotation.value.equals(expected));
      const dir=f.key.position.clone().applyMatrix3(m.uniforms.studioRotation.value);
      assert.ok(Math.abs(Math.atan2(dir.z,dir.x)-f.source.keyAzimuth)<1.e-7);
    }
  }
  let disposed=0;
  map.addEventListener("dispose",()=>disposed++);
  p.dispose();assert.equal(disposed,1);assert.equal(f.scene.environment,null);
});
test("invalid radiance, dimensions, angles, and missing consumers abort before lighting mutation",()=>{
  for(const mutate of [f=>f.source.bytes.fill(0),f=>f.source.bytes.fill(255),f=>f.source.bytes=new Uint8Array(3),
    f=>f.source.width=17,f=>f.source.keyAzimuth=NaN,f=>f.source.intensity=Infinity,f=>f.head.remove(f.head.children[0])]){
    const f=fixture();mutate(f);
    assert.throws(f.run);
    assert.equal(f.scene.environment,null);assert.equal(f.key.intensity,1);
  }
});
test("corneal reflection control affects the two eyes only and requires bounded input",()=>{
 const outputs=[0,.5,1].map(value=>{
  const f=fixture();
  f.source.cornealGlare=value;
  const h=f.run(), [a,b,c]=f.materials;
  const result=[a.fragmentShader,b.fragmentShader,c.vertexShader];
  h.dispose();return result;
 });
 for(const i of [0,1,2])assert.equal(new Set(outputs.map(x=>x[i])).size,i===2?1:3);
 const f=fixture();f.source.cornealGlare=Infinity;assert.throws(f.run,/glare/);
});
