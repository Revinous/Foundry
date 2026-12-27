import test from "node:test";
import assert from "node:assert/strict";
import {inflateSync} from "node:zlib";
import {buildCharacter,saveCharacter,openCharacter} from "../modeling/character/index.mjs";
import {finishes} from "../modeling/character/materials.mjs";
import {facialUV} from "../modeling/character/paint.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";

const material=(scene,id)=>scene.materials.find(m=>m.id===id);

// Foundry paint emits one unfiltered RGB IDAT. Inspect the actual encoded
// chart rather than accepting a declaration that the shader uses variation.
function chart(mat){
  const png=Buffer.from(mat.baseColorPng);
  const w=png.readUInt32BE(16),h=png.readUInt32BE(20);
  const bytes=inflateSync(png.subarray(41,-16));
  assert.equal(bytes.length,(w*3+1)*h);
  return ([u,v])=>{
    const i=Math.floor(v*h)*(w*3+1)+Math.floor(u*w)*3+1;
    return Array.from(bytes.subarray(i,i+3));
  };
}

for(const variant of ["amber","cedar"]){
  test(variant+" uses stable anatomical pigmentation, a graduated lip rim and independent gloss",()=>{
    const settings={variant,detail:"preview",complexion:.88,portraitAnatomy:1,expression:.43,
      facialDetail:1,vermilion:1,skinResponse:1};
    const {scene,world,controls}=buildCharacter(settings);
    validateWorld(scene,world);
    const face=material(scene,"face"),sample=chart(face);
    const orbit=sample(facialUV([controls.eyeOffset-5,-8]));
    const cheek=sample(facialUV([36,-18]));
    assert(orbit[2]>orbit[1]&&cheek[0]>cheek[1]&&orbit[0]<cheek[0]);
    // Individual 8-bit samples can coincide even on an asymmetric atlas.
    const patch=s=>[28,32,36,40,44].flatMap(x=>[-16,-19,-22].map(y=>sample(facialUV([s*x,y]))));
    assert.notDeepEqual(patch(1),patch(-1));
    const upper=chart(material(scene,"lip")),lower=chart(material(scene,"blush"));
    assert(upper([.5,.96])[1]>upper([.5,.45])[1]);
    assert(lower([.5,.04])[1]>lower([.5,.55])[1]);
    assert.notEqual(world.roughnessMap.face.seed,world.pigment.face.seed);
    const fine=openCharacter(saveCharacter(controls),{detail:"portrait"});
    for(const id of ["face","neck","dermis","ear","lip","blush","seal"])
      assert.deepEqual(material(fine.scene,id),material(scene,id));
    const remake=params=>{
      const target={meshes:scene.meshes,materials:[]};
      return {scene:target,world:finishes(target,{...controls,...params})};
    };
    const original=remake({skinResponse:0}),legacy=remake({skinResponse:undefined});
    assert.deepEqual(original,legacy);
    assert(world.pigment.face.strength<original.world.pigment.face.strength);
    assert(world.relief.face.scale<original.world.relief.face.scale);
    assert.deepEqual(world.skin,original.world.skin);
    for(const m of scene.materials){
      if(!["face","neck","dermis","ear","lip","blush","seal"].includes(m.id))
        assert.deepEqual(m,material(original.scene,m.id));
    }
    const lighter=remake({complexion:.25});
    assert.notDeepEqual(material(lighter.scene,"face"),face);
    for(const id of ["lip","blush","seal"])
      assert.deepEqual(material(lighter.scene,id),material(scene,id));
    const mouth=remake({vermilion:0});
    assert.deepEqual(material(mouth.scene,"face"),face);
    assert.deepEqual(mouth.world,world);
    assert.notDeepEqual(material(mouth.scene,"lip"),material(scene,"lip"));
    assert.throws(()=>buildCharacter({...settings,skinResponse:1.1}),/Invalid portrait/);
  });
}
