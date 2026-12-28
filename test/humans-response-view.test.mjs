import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {applyPortraitSkin} from "../viewer/skin-response.mjs";
import {buildCharacter} from "../modeling/character/index.mjs";
function rig(){
  const material=new T.MeshStandardMaterial({roughness:.5});
  const face=new T.Mesh(new T.PlaneGeometry(),material);
  const ear=new T.Mesh(face.geometry,new T.MeshStandardMaterial({roughness:.6}));
  const model={parts:new Map([["face",face],["ear",ear]])};
  const character={world:{skin:{face:.45},roughnessMap:{face:{
    response:{width:2,height:2,values:[64,128,140,190]}}}}};
  return {model,material,character,ear:ear.material};
}
function compile(mat){
  const shader={fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};
  mat.onBeforeCompile(shader);
  return shader;
}
test("face roughness retains linear chart values and regional offsets under artist edits",()=>{
  const {model,material,character,ear}=rig(),original=material.onBeforeCompile;
  const bump=material.bumpMap=new T.Texture();
  const skin=applyPortraitSkin(T,model,character,{skinRoughness:.61});
  assert.equal(material.roughness,.61);assert.equal(ear.roughness,.732);
  assert.equal(material.bumpMap,bump);
  const map=material.roughnessMap;
  assert.equal(map.colorSpace,T.NoColorSpace);
  assert.deepEqual([...map.image.data],[128,64,128,128,128,140,128,190]);
  assert.equal(map.flipY,false);
  const faceShader=compile(material),earShader=compile(ear);
  assert.match(faceShader.fragmentShader,/vec3 vSigmaX = dFdx\( surf_pos.xyz \);/);
  assert.match(faceShader.fragmentShader,/roughnessFactor\*\(255.0\/128.0\)/);
  assert.match(faceShader.fragmentShader,/directLight.color\*foundryLobe/);
  assert.equal(faceShader.uniforms.foundryTransmission.value.x,0);
  assert.ok(earShader.uniforms.foundryTransmission.value.x>earShader.uniforms.foundryTransmission.value.y);
  let disposed=0;map.addEventListener("dispose",()=>disposed++);
  skin.dispose();skin.dispose();
  assert.equal(disposed,1);assert.equal(material.roughness,.5);
  assert.equal(material.onBeforeCompile,original);assert.equal(material.roughnessMap,null);
});
test("measured samples alter RGB wrap without changing the independently seeded pigment",()=>{
  const {model,material,character}=rig();
  character.world.pigment={face:{strength:.3,cycles:1,seed:512}};
  const profiles=[];
  for(const sample of ["Skin1","Skin2"]){
    character.world.skinOptics={face:{sample,weight:.8}};
    const skin=applyPortraitSkin(T,model,character);
    const wrap=compile(material).uniforms.foundryWrap.value;
    assert.ok(wrap.x>wrap.z);
    profiles.push({wrap,map:[...material.roughnessMap.image.data]});
    skin.dispose();
  }
  assert.notDeepEqual(profiles[0].wrap,profiles[1].wrap);
  assert.deepEqual(profiles[0].map,profiles[1].map);
  assert.ok(profiles[0].map[0]!==128);
});
test("malformed maps and missing transport fail before mutating a material",()=>{
  const {model,material,character}=rig();
  const before=material.customProgramCacheKey();
  const apply=()=>applyPortraitSkin(T,model,character);
  character.controls={skinTransport:1};
  assert.throws(apply,/Missing skin optics/);
  character.world.skinOptics={face:{sample:"false",weight:1}};
  assert.throws(apply,/Invalid skin optics/);
  character.world.skinOptics.face.sample="Skin1";
  character.world.roughnessMap.face.response.values[3]=NaN;
  assert.throws(apply,/Invalid skin texel/);
  assert.equal(material.customProgramCacheKey(),before);
  assert.equal(material.roughnessMap,null);
});
test("actual character world survives serialization with less gloss on dry cheeks than nose",()=>{
  const {model,material}=rig();
  const {controls,world}=buildCharacter({detail:"preview",skinResponse:1,dermalDetail:1,seed:4503});
  const apply=()=>applyPortraitSkin(T,model,JSON.parse(JSON.stringify({controls,world})));
  const skin=apply(),{data,width,height}=material.roughnessMap.image;
  const sample=(x,y)=>data[(Math.floor((.5-y/240)*height)*width+Math.floor((.5+x/168)*width))*2+1];
  assert.ok(sample(44,-29)>sample(0,-24));
  const first=data.slice();skin.dispose();
  const replay=apply();
  assert.deepEqual(material.roughnessMap.image.data,first);
  replay.dispose();
});
