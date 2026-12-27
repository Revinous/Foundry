import {test} from "node:test";
import assert from "node:assert/strict";
import {contactIslands,inspectShore,surveyedBed} from "../modeling/nature/shore-check.mjs";

test("a displaced bank identifies the exact raised boulder, repeated crowns and open seam",()=>{
  const height=surveyedBed({positions:[0,0,0,4,1,0,4,1,-4,0,0,-4],indices:[0,1,2,0,2,3]});
  const stones=contactIslands({
    id:"ledge",positions:[1,.25,-1,1,.7,-2,2,.8,-1,2,.5,-2,2,.9,-3,2.5,.8,-2],
    indices:[0,1,2,3,4,5],
  });
  const trees=[0,1,2].map(i=>({id:"pine-"+i,points:[[i,0,-3],[i+.25,1,-3],[i,3+i,-3]]}));
  const left=[[0,0,0],[2,.5,0]],right=structuredClone(left);
  const inspection={height,stones,trees,seams:[{id:"ridge",left,right}],first:4,last:17};
  assert.deepEqual(inspectShore(inspection),[]);
  for(const tree of trees)tree.points[2][1]=4;
  for(const p of stones[1].points)p[1]+=.1;
  right[1][1]-=.04;
  const failures=inspectShore(inspection);
  assert.deepEqual(failures.map(f=>[f.issue,f.id]),[
    ["unsupported","ledge.3"],["repeated","pine-0"],["repeated","pine-1"],["repeated","pine-2"],
    ["open-seam","ridge"],
  ]);
  assert.ok(failures.every(f=>f.first===4&&f.last===17));
});
