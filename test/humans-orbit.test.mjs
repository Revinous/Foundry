import {test} from "node:test";
import assert from "node:assert/strict";
import {buildCharacter,saveCharacter,openCharacter} from "../modeling/character/index.mjs";
import {validateWorld} from "../tools/offline/film-plan.mjs";
import {inspectTopology} from "../dist/geometry.js";

const vertex=(p,i)=>p.slice(3*i,3*i+3);
const track=(scene,id)=>scene.clips[0].meshSamples.find(m=>m.meshId===id);
const config={detail:"preview",portraitAnatomy:1,facialPlanes:.6,eyeClarity:.91,
  eyeResponse:.98,expression:.43,orbitalSkin:"continuous",blinkMs:1480};
for(const variant of ["amber","cedar"])for(const [ocularDetail,lidContour] of [[0,0],[1,0],[1,1]]){
  test(variant+" at eye detail "+ocularDetail+" and contour "+lidContour+" has one closed orbital shell, shared moving margins and no disconnected socket vertices",()=>{
    const actor=openCharacter(saveCharacter({...config,variant,ocularDetail,lidContour,nasalForm:lidContour,lipRoll:lidContour}));
    const {scene,world,correspondence}=actor;
    validateWorld(scene,world);
    assert.equal(Object.keys(correspondence.anchors).length,21);
    const face=scene.meshes.find(m=>m.id==="face");
    const skin=track(scene,"face"),lid=track(scene,"lid"),lower=track(scene,"lower");
    assert.equal(new Set(face.indices).size,face.positions.length/3);
    assert.deepEqual(skin.timesMs,lid.timesMs);
    assert.deepEqual(skin.timesMs,lower.timesMs);
    assert(skin.timesMs.includes(config.blinkMs-12));
    const indices=new Map();
    for(let j=0;j<face.positions.length/3;j++)indices.set(vertex(face.positions,j).join(","),j);
    const edges=new Set();
    for(let j=0;j<face.indices.length;j+=3){
      for(let k=0;k<3;k++){
        edges.add([face.indices[j+k],face.indices[j+(k+1)%3]].join(","));
      }
    }
    const sample=(upper,s,i)=>s*45*18+(upper?44-i:17*45+i-44);
    for(let s=0;s<2;s++){
      const ring=[];
      for(let i=0;i<88;i++){
        const upper=i<=44,id=upper?"lid":"lower",idx=sample(upper,s,i);
        const edge=scene.meshes.find(m=>m.id===id);
        const j=indices.get(vertex(edge.positions,idx).join(","));
        assert(Number.isInteger(j));
        ring.push(j);
        // Shared knots and identical endpoints imply contact throughout
        // the entire linear interpolation, including between blink keys.
        for(let k=0;k<skin.timesMs.length;k++){
          assert.deepEqual(vertex(skin.positions[k],j),vertex((upper?lid:lower).positions[k],idx));
        }
      }
      assert.equal(new Set(ring).size,88);
      ring.forEach((x,k)=>{
        const y=ring[(k+1)%88];
        assert(edges.has(x+","+y)&&edges.has(y+","+x));
      });
      // The visible annulus is a height field in head-local XY. A closed
      // volume alone can hide a folded corner. Its interior return and
      // recessed socket intentionally turn away from the camera.
      const first=ring[0]-16*ring.length;
      const triangles=[];
      for(let k=0;k<face.indices.length;k+=3){
        const tri=face.indices.slice(k,k+3);
        if(tri.every(i=>i>=first&&i<ring[0]+ring.length))triangles.push(tri.map(i=>3*i));
      }
      assert.equal(triangles.length,2*16*88);
      for(const [i,j,k] of triangles){
        const area=p=>(p[j]-p[i])*(p[k+1]-p[i+1])-(p[k]-p[i])*(p[j+1]-p[i+1]);
        assert(area(face.positions)>0);
        for(let f=1;f<skin.positions.length;f++){
          const p=skin.positions[f-1],q=skin.positions[f];
          const a=area(p),b=area(q);
          assert(a>0&&b>0,"fold at key "+skin.timesMs[f]);
          // Twice the oriented area is quadratic over a linear blend.
          // Check the interior minimum exactly.
          const dx=v=>q[v]-p[v],dy=v=>q[v+1]-p[v+1];
          const c=(dx(j)-dx(i))*(dy(k)-dy(i))-(dx(k)-dx(i))*(dy(j)-dy(i));
          const linear=b-a-c;
          if(c>0&&linear<0&&linear>-2*c)assert(a-linear*linear/(4*c)>0,"fold between keys");
        }
      }
      const gap=p=>vertex(p,ring[22])[1]-vertex(p,ring[66])[1];
      assert(gap(face.positions)>.005);
      assert(gap(skin.positions[skin.timesMs.indexOf(config.blinkMs-12)])<.0001);
    }
    for(const positions of skin.positions){
      const result=inspectTopology({...face,positions});
      assert.equal(result.degenerateFaces,0);
      assert.equal(result.boundaryEdges,0);
      assert.equal(result.nonManifoldEdges,0);
      assert.equal(result.inconsistentEdges,0);
    }
  });
}
test("legacy sockets stay separate unless requested and invalid choices are refused",()=>{
  const old=buildCharacter({detail:"preview"});
  assert.equal(old.controls.orbitalSkin,"separate");
  assert.throws(()=>buildCharacter({...config,version:1}));
  assert.throws(()=>buildCharacter({...config,orbitalSkin:"unknown"}));
});

test("regional contouring preserves the eye axes, tip, facial map and saved recipe",()=>{
  const options={...config,variant:"cedar",expression:0,cant:2.62,aperture:1.16,eyeOffset:34};
  const before=buildCharacter(options);
  const saved=saveCharacter({...options,softTissue:1});
  const after=openCharacter(saved);
  assert.equal(saved,saveCharacter(after.controls));
  assert.deepEqual(after.landmarks.leftGlobe,before.landmarks.leftGlobe);
  assert.deepEqual(after.landmarks.rightGlobe,before.landmarks.rightGlobe);
  assert.deepEqual(after.landmarks.nasalTip,before.landmarks.nasalTip);
  assert.deepEqual(Object.keys(after.correspondence.anchors),Object.keys(before.correspondence.anchors));
  assert(after.landmarks.chin[2]>before.landmarks.chin[2]);
  assert.throws(()=>buildCharacter({...options,softTissue:1.01}));
  validateWorld(after.scene,after.world);
});
