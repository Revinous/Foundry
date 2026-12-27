import {test} from "node:test";
import assert from "node:assert/strict";
import {buildCharacter,saveCharacter,openCharacter} from "../modeling/character/index.mjs";
import {reference,reconstruct,follicle,skinSamples} from "../modeling/character/measurements.mjs";
import {anatomy} from "../modeling/character/anatomy.mjs";
import {sequence} from "../modeling/character/surface.mjs";
import {humanoid} from "../examples/realism/humanoid.mjs";
import {prepare,validateWorld} from "../tools/offline/film-plan.mjs";
import {createProduction} from "../dist/index.js";
const options={orbitalSkin:"continuous",eyeResponse:.74,portraitAnatomy:1,lidContour:1,
  skinResponse:.7,skinTransport:1,skinSample:"Skin1",fiberResponse:1,follicleFit:1,detail:"preview",referenceFit:1};
const width=(a,b)=>1000*Math.hypot(...a.rest.map((v,i)=>v-b.rest[i]));
test("reference widths reach welded lid corners and lip contacts, preserve the seed and do not compound",()=>{
  const a=buildCharacter({...options,referenceMm:reference}), b=openCharacter(saveCharacter(a.controls));
  assert.equal(a.controls.mouthWidth,47.8);
  assert.deepEqual(a.correspondence,b.correspondence);
  assert.deepEqual(a.world.curves,b.world.curves);
  const m=a.correspondence.anchors;
  const inner=width(m.leftInnerCanthus,m.rightInnerCanthus);
  const outer=width(m.leftOuterCanthus,m.rightOuterCanthus);
  const lip=width(m.leftCornerUpper,m.rightCornerUpper);
  assert(Math.abs(inner-reference.enEn)<.6 && Math.abs(outer-reference.exEx)<.6);
  assert(Math.abs(lip-reference.chCh)<.2);
  const custom={...reference,enEn:34,exEx:88,chCh:47,nasofrontal:138};
  const c=openCharacter(saveCharacter({...options,referenceMm:custom}));
  assert.deepEqual(c.controls.referenceMm,custom);
  assert(width(c.correspondence.anchors.leftInnerCanthus,c.correspondence.anchors.rightInnerCanthus)>inner+1);
  const mid=v=>anatomy(reconstruct(v.controls)).z(0,5);
  assert(mid(c)<mid(a),"Nasal root responds to a smaller profile angle");
});
test("unqualified numerical references and unsupported material combinations fail closed",()=>{
  for(const delta of [{referenceMm:{}},{referenceMm:{...reference,exEx:12}},
    {referenceMm:{...reference,uri:"local"}},{referenceFit:NaN},{skinTransport:2},
    {skinSample:"unknown"},{skinSample:"off"},{follicleFit:1,fiberResponse:0}]){
    assert.throws(()=>saveCharacter({...options,...delta}));
  }
});
test("regional unit frequencies, shaft diameter and relative spacing match the sampling contract",()=>{
  for(const [position,density,diameter,pair,single] of [[[0,.06,.05],189.5,62.7,.4075,.2175],
      [[.071,.035,.03],154,59.8,.438,.226],[[0,.07,-.08],180,60.9,.4085,.159]]){
    const rand=sequence(9551), n=20000;
    let size=0,pairs=0,singles=0;
    for(let i=0;i<n;i++){
      const unit=follicle(position,rand);
      assert.equal(unit.density,density);
      size+=unit.radius()*2e6;
      pairs+=Number(unit.count===2);singles+=Number(unit.count===1);
    }
    assert(Math.abs(size/n-diameter)<.7 && Math.abs(pairs/n-pair)<.015 && Math.abs(singles/n-single)<.015);
  }
});
for(const variant of ["amber","cedar"])test(variant+" measured transport reaches the film plan with scoped curves",async()=>{
  const {scene,cut,world}=await humanoid({...options,variant,skinSample:"Skin2",hairDynamics:.3});
  validateWorld(scene,world);
  for(const skinOptics of [{iris:{weight:1,sample:"Skin1"}},{face:{weight:1,sample:"unknown"}},{face:{weight:0,sample:"Skin1"}}]){
    assert.throws(()=>validateWorld(scene,{...world,skinOptics}));
  }
  const saved=(await createProduction(scene)).save(cut);
  const {plan,sample}=await prepare(saved,world,{width:256,height:144,start:0,count:2,steps:1});
  const part=plan.parts.find(x=>x.role==="skin");
  assert.deepEqual(plan.parts.filter(x=>x.role==="innerOptics").map(x=>scene.nodes[x.index].meshId).sort(),
    ["leftIris","leftPupil","rightIris","rightPupil"]);
  assert.throws(()=>validateWorld(scene,{...world,innerOptics:["face"]}));
  assert.deepEqual(part.maps.skinOptics,{weight:1,coefficients:skinSamples.Skin2});
  assert(sample(1).samples.length);
});

test("native medium reconstructs both measured absorption and reduced scattering in inverse metres",
  {skip:!process.env.FOUNDRY_TRACE_PYTHON},async()=>{
    const {execFileSync}=await import("node:child_process");
    execFileSync(process.env.FOUNDRY_TRACE_PYTHON,["-I","-B","-c",`
import json, sys
sys.path.insert(0, "tools/offline")
import bridge, film, numpy as np
flat=np.full((19,19,3),.25)
flat[8,8,1]=.322
flat[5,3:6]=.45
filtered=film.filter_frame(flat,128,chromatic=True)
assert abs(filtered[8,8,1]-.25)<.002
assert min(filtered[5,4])>.38
assert film.filter_frame(flat,128)[8,8,1]>filtered[8,8,1]
samples=json.loads(sys.argv[1])
for name, coefficients in samples.items():
    pigment=np.array([.48,.24,.15])
    for weight in (1,.63):
        sigma, scale, albedo=bridge.skin_transport(1.4,pigment,dict(weight=weight,coefficients=coefficients))
        np.testing.assert_allclose(sigma*scale*albedo,1000*((1-weight)*pigment/1.4+weight*np.array(coefficients[:3])))
        np.testing.assert_allclose(sigma*scale*(1-albedo),1000*((1-weight)*(1-pigment)/1.4+weight*np.array(coefficients[3:])))
    try:
        bridge.skin_transport(1,pigment,dict(weight=.9,coefficients=coefficients+[0]))
    except ValueError:
        continue
    raise AssertionError(name)
`,JSON.stringify(skinSamples)]);
  });

test("registered asymmetric depths shape the actual relief without moving the opposite cheek or tip",()=>{
  const seed=JSON.parse(saveCharacter(options)),original=anatomy(reconstruct(seed));
  const z=original.z(-37,-23);
  const depthMm={leftCheek:[-37,-23,z+2]};
  const master=saveCharacter({...seed,depthMm});
  const fitted=anatomy(reconstruct(JSON.parse(master)));
  assert(Math.abs(fitted.z(-37,-23)-z-2)<1e-6);
  assert.equal(fitted.z(37,-23),original.z(37,-23));
  assert.deepEqual(fitted.marks.nasalTip,original.marks.nasalTip);
  assert.equal(saveCharacter(JSON.parse(master)),master);
  assert.throws(()=>saveCharacter({...seed,depthMm:{rightCheek:depthMm.leftCheek}}));
  assert.throws(()=>saveCharacter({...seed,depthMm:{leftCheek:[-37,-23,NaN]}}));
  assert.throws(()=>buildCharacter({...seed,depthMm:{leftCheek:[-37,-23,z+9]}}),/registration/);
});
