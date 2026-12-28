import {test} from "node:test";
import assert from "node:assert/strict";
import {sourceLight,portraitTraits,installIntrinsicSkin} from "../viewer/intrinsic-skin.mjs";

test("recover broad illumination despite sparse bright outliers",()=>{
 const s=[];
 for(let i=-9;i<=9;i++)for(let j=-9;j<=9;j++){
   const x=i/16,y=j/16,z=Math.sqrt(1-x*x-y*y);
   s.push([x,y,z,s.length%19===0?.95:.26*Math.exp(.38*x-.21*y+.31*(z-1))]);
 }
 const r=sourceLight(s);
 assert.ok(Math.abs(r.level-.26)<.02);
 assert.ok(Math.abs(r.direction[0]-.38)<.03&&Math.abs(r.direction[1]+.21)<.03);
 assert.ok(r.direction[2]>.15&&r.direction[2]<.4);
});
test("unobservable or malformed light does not produce a successful estimate",()=>{
 for(const s of [[],[[0,0,1,.3]],Array(90).fill([0,0,1,.2]),Array(90).fill([1,0,1,NaN])])
   assert.throws(()=>sourceLight(s));
});
test("identity survives weathering, oil and mark intensity edits",()=>{
 const t=portraitTraits({seed:423,birthmark:.4,freckles:.6});
 assert.deepEqual(portraitTraits(JSON.parse(JSON.stringify(t))),t);
 const u=portraitTraits({...t,weathering:1,birthmark:1,oil:.75});
 assert.deepEqual(t.spot,u.spot);assert.deepEqual(t.offset,u.offset);
 assert.notDeepEqual(t.spot,portraitTraits({seed:424}).spot);
 assert.throws(()=>portraitTraits({seed:-2}));
 assert.throws(()=>portraitTraits({freckles:1.2}));
});
test("an invalid observation cannot install a partial material",()=>{
 const m={};
 assert.throws(()=>installIntrinsicSkin(m,{face:{positions:[]}},{}));
 assert.deepEqual(m,{});
});
import {characterAtAge} from "../modeling/character/identity.mjs";
test("authored adult timeline preserves head identity and landmark seeds",()=>{
 const p={version:1,identity:{variant:"cedar",seed:73219},skin:{birthmark:.6},
   keys:[{years:25,age:.6,noseWidth:1.08,weathering:.1},{years:65,age:1.6,noseWidth:1.18,weathering:.7}]};
 const a=characterAtAge(p,25),b=characterAtAge(JSON.parse(JSON.stringify(p)),45);
 assert.equal(b.character.age,1.1);
 assert.equal(a.character.jawWidth,b.character.jawWidth);
 assert.equal(b.character.noseWidth,1.13);
 assert.equal(b.intrinsic.birthmark,.6);
 assert.deepEqual(a.intrinsic.spot,b.intrinsic.spot);
 assert.throws(()=>characterAtAge(p,77));
 assert.throws(()=>characterAtAge({...p,keys:[{years:45,seed:789}]},45));
 assert.throws(()=>characterAtAge({...p,keys:[...p.keys].reverse()},45));
});
import * as T from "three";
import {refineAuricles} from "../viewer/auricle-detail.mjs";
test("selective subdivision shares split edges and resets without pose drift",()=>{
 const g=new T.BufferGeometry();
 const p=new Float32Array([.074,-.018,0,.06,-.034,0,.06,-.01,0,.075,-.04,0]);
 g.setAttribute("position",new T.BufferAttribute(p,3));
 g.setAttribute("uv",new T.BufferAttribute(new Float32Array(8),2));
 g.setIndex([0,2,1,1,3,0]);
 const update=refineAuricles(T,g);
 // One edge outside the mask stays intact, four unique edges split.
 assert.equal(g.index.count,21);
 assert.equal(g.attributes.position.count,8);
 assert.equal(g.attributes.uv.count,8);
 const rest=g.attributes.position.array.slice();
 const moved=p.slice();moved[2]+=.001;
 update(moved);assert.notDeepEqual(rest,g.attributes.position.array);
 update(p);assert.deepEqual(rest,g.attributes.position.array);
 assert.ok(g.attributes.normal.array.every(Number.isFinite));
});

test("registered cartilage changes the inner ear only, follows poses and keeps exposure stable",()=>{
 const g=new T.BufferGeometry();
 const p=new Float32Array([.079,-.025,-.0075,.081,-.022,-.014,.078,-.031,-.005,.012,0,.07,.088,-.025,-.026]);
 g.setAttribute("position",new T.BufferAttribute(p.slice(),3));
 g.setAttribute("exposureLocal",new T.BufferAttribute(new Float32Array(5).fill(1),1));
 g.setIndex([0,1,2,1,3,2]);
 assert.throws(()=>refineAuricles(T,g,0,1.01),/cartilage/);
 const update=refineAuricles(T,g,0,.9);
 const rest=g.attributes.position.array.slice(),exposure=g.attributes.exposureLocal.array.slice();
 assert.equal(rest[12],p[12]);assert.equal(exposure[4],1);assert.ok(rest[0]<p[0]&&exposure[0]<1&&exposure[0]>0);
 assert.deepEqual(rest.slice(9,12),p.slice(9,12));
 const pose=p.slice();pose[1]+=.001;
 update(pose);
 assert.notDeepEqual(g.attributes.position.array,rest);
 update(p);
 assert.deepEqual(g.attributes.position.array,rest);
 assert.deepEqual(g.attributes.exposureLocal.array,exposure);
 assert.ok(g.attributes.normal.array.every(Number.isFinite));
});

import {upperLidFold} from "../viewer/registered-portrait.mjs";
test("upper crease spares the lid margin, eye globe and closed blink",()=>{
 const lid={center:[0,0,0],radius:.015,ring:[[-.01,.002,.01],[0,.003,.014],[.01,.002,.01]]};
 const points=[0,.003,.014,0,.00885,.015,0,.00885,.010];
 const deform=upperLidFold(points,[lid],1);
 const out=points.slice();
 deform(out,0);
 assert.ok(out[5]<points[5]&&out[5]>points[5]-.0006);
 out[5]=points[5];
 assert.deepEqual(out,points);
 deform(out,1);
 assert.deepEqual(out,points);
 assert.equal(upperLidFold(points,[lid],0),null);
 assert.throws(()=>upperLidFold(points,[lid],NaN),/Invalid lid/);
});
