// Numeric world-space controls. Keep these checks independent of project,
// mesh order and material names so they also work with imported surveys.
import {createGroundSampler} from "./terrain.mjs";

function point(mesh,i){
  return mesh.positions.slice(i*3,i*3+3);
}

export function surveyedBed(mesh){
  const index=createGroundSampler();
  const {indices}=mesh;
  for(let i=0;i<indices.length;i+=3){
    index.add(point(mesh,indices[i]),point(mesh,indices[i+1]),point(mesh,indices[i+2]));
  }
  return (x,z)=>index.sample(x,-z);
}

// Find separate stones even after merging for rendering. Identify each
// island by its first vertex in this bake. The full mesh ID stays intact.
export function contactIslands(mesh){
  const n=mesh.positions.length/3;
  const parents=new Uint32Array(n);
  for(let i=0;i<n;i++)parents[i]=i;
  function root(i){
    while(i!==parents[i]) {
      parents[i]=parents[parents[i]];
      i=parents[i];
    }
    return i;
  }
  for(let i=0;i<mesh.indices.length;i+=3){
    const [a,b,c]=mesh.indices.slice(i,i+3).map(root);
    parents[b]=a;
    parents[c]=a;
  }
  const islands=new Map();
  for(let i=0;i<n;i++){
    const parent=root(i);
    if(!islands.has(parent))islands.set(parent,{id:mesh.id+"."+i,points:[]});
    islands.get(parent).points.push(point(mesh,i));
  }
  return [...islands.values()];
}

function fingerprint(tree){
  // Compare geometry after removing translation, not just identical heights.
  const [root]=tree.points;
  return tree.points.map(p=>p.map((v,i)=>Math.round((v-root[i])*1e4)).join(",")).join(";");
}

/** Ground support is a sampled contact test for a height field. It cannot
 * certify a rigid-body equilibrium or rule out every sub-frame penetration.
 * Seam vertices correspond in matching order. Give the actual frame range
 * over which the same geometric test applies, or supply one frame per pose. */
export function inspectShore({height,stones=[],trees=[],seams=[],first=0,last=first,tolerance=.001}){
  if(![first,last].every(Number.isSafeInteger)||first<0||last<first||
      !Number.isFinite(tolerance)||tolerance<0)throw Error("Invalid shore inspection");
  const findings=[];
  const report=(issue,id)=>findings.push({issue,id,first,last});
  for(const {id,points} of stones){
    if(!points.some(([x,y,z])=>{
      const h=height(x,z);
      return Number.isFinite(h)&&y-h<=tolerance;
    }))report("unsupported",id);
  }
  const shapes=new Map();
  for(const tree of trees){
    const key=fingerprint(tree);
    if(!shapes.has(key))shapes.set(key,[]);
    shapes.get(key).push(tree.id);
  }
  for(const ids of shapes.values())if(ids.length>=3)for(const id of ids)report("repeated",id);
  for(const {id,left,right} of seams){
    if(!left.length||left.length!==right.length||left.some((p,i)=>
      !(Math.hypot(...p.map((v,k)=>v-right[i][k]))<=tolerance)))report("open-seam",id);
  }
  return findings;
}
