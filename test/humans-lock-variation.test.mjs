import {test} from "node:test";
import assert from "node:assert/strict";
import {Group} from "three";
import {groom} from "../viewer/portrait-groom.mjs";

// Two patches at the hairline and nape, lateral extrema for the ear envelopes.
const face={id:"head",positions:[
  -.008,.078,.048, .008,.078,.048, 0,.074,.057,
  -.003,.005,-.09, .003,.005,-.09, 0,.012,-.091,
  -.082,0,0, .082,0,0
],indices:[0,1,2,3,4,5]};

function sample(...args){
  const head=new Group();
  const {roots,sites}=groom(head,face,[],321,[],{density:.5},false,...args);
  const batches=head.children.slice(0,3).map(({geometry,material})=>{
    const {position,color}=geometry.attributes;
    geometry.dispose();
    material.dispose();
    return {points:position.array,color:color.array};
  });
  return {roots,sites,batches};
}

test("variation leaves default geometry, registration, pigment and both ends of each strand intact",()=>{
  const base=sample();
  assert.deepEqual(sample(.5),base);
  for(const value of [0,1]){
    const changed=sample(value);
    assert.equal(changed.roots,base.roots);
    assert.deepEqual(changed.sites,base.sites);
    for(const [i,{points:a,color}] of base.batches.entries()){
      const {points:b,color:modified}=changed.batches[i];
      assert.equal(a.length,b.length);
      assert.deepEqual(color,modified);
      let largest=0;
      for(let j=0;j<a.length;j+=3){
        const d=Math.hypot(a[j]-b[j],a[j+1]-b[j+1],a[j+2]-b[j+2]);
        largest=Math.max(largest,d);
        // Segment pairs repeat interior vertices. A discontinuity denotes
        // the two ends of adjacent strands, both fixed by the envelope.
        const k=j%6===0?j-3:j+3;
        if(a[j]!==a[k]||a[j+1]!==a[k+1]||a[j+2]!==a[k+2])assert.equal(d,0);
      }
      assert.ok(largest>.0005&&largest<.003);
    }
  }
});

test("invalid lock variation rejects before sampling",()=>{
  for(const v of [-.1,1.01,NaN,null,Infinity,"0.5"])assert.throws(()=>sample(v),/lockVariation/);
});
