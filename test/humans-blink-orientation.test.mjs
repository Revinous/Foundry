import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {contactPose} from "../viewer/registered-portrait.mjs";
import {areasSafe} from "../modeling/character/dense-fit.mjs";
import {lidAttachments} from "../modeling/character/clay-contact.mjs";

function aperture(ring){
  const xs=ring.map(p=>p[0]),lo=Math.min(...xs),span=Math.max(...xs)-lo;
  return Array.from({length:99},(_,i)=>{
    const x=lo+span*(i+1)/100,heights=[];
    for(let j=0;j<ring.length;j++){
      const a=ring[j],b=ring[(j+1)%ring.length];
      if((x<a[0])!==(x<b[0]))heights.push(a[1]+(x-a[0])*(b[1]-a[1])/(b[0]-a[0]));
    }
    assert.equal(heights.length,2);
    return Math.abs(heights[0]-heights[1]);
  });
}
const dir=process.env.FOUNDRY_GNM_STUDY;
const saved=process.env.FOUNDRY_BLINK_MASTER;
for(const [label,path] of [["registered",dir&&join(dir,"fitClosed.json")],["edited",saved]]){
  test(label+" blinks retain mesh orientation, eye registration and temporal continuity",{skip:!path},()=>{
    const actor=JSON.parse(readFileSync(path)),face=actor.scene.meshes[0];
    const lids=lidAttachments(actor),p=face.positions.slice();
    const rims=lids.map(l=>l.ring.map(a=>{
      const off=p.findIndex((x,i)=>i%3===0&&Math.hypot(x-a[0],p[i+1]-a[1],p[i+2]-a[2])<1e-9);
      assert.ok(off>=0);return off;
    }));
    let maxMotion=0,widest=0,central=0;
    for(const fixation of [undefined,[0,-.045,1.18],[-.24,-.3,1.18],[.24,.22,1.18]]){
      let last;
      // Sample the continuous pose directly and probe interpolated mesh
      // playback at half-steps. Coarse motion caches need their own checks.
      const steps=40;
      for(let k=0;k<=steps;k++){
        const pose=contactPose(face,lids,null,{blink:k/steps,fixation});
        const next=pose.positions;
        assert.ok(areasSafe(p,next,face.indices));
        if(last){
          const mid=next.map((x,i)=>(x+last[i])/2);
          assert.ok(areasSafe(p,mid,face.indices));
          for(let i=0;i<p.length;i+=3)
            maxMotion=Math.max(maxMotion,Math.hypot(next[i]-last[i],next[i+1]-last[i+1],next[i+2]-last[i+2]));
        }
        last=next;
        for(const [i,{ring,center}] of pose.lids.entries()){
          for(const [j,v] of ring.entries()){
            const off=rims[i][j],r=a=>Math.hypot(...a.map((x,n)=>x-center[n]));
            assert.ok(Math.abs(r(v)-r(lids[i].ring[j]))<1e-9);
            assert.ok(v.every((x,n)=>Math.abs(next[off+n]-x)<1e-9));
          }
          if(k===steps){
            const widths=aperture(ring);
            widest=Math.max(widest,...widths);
            central=Math.max(central,...widths.slice(4,-4));
          }
        }
      }
    }
    console.log({maxMotionMm:1000*maxMotion,centralMm:1000*central,canthusMm:1000*widest});
    assert.ok(maxMotion<.0007&&central<.00006&&widest<.0004);
    assert.deepEqual(face.positions,p);
    assert.deepEqual(contactPose(face,lids,null).positions,p);
  });
}
