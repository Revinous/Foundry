import { clayBust } from "./clay-bust.mjs";
import { areasSafe, withNormals } from "./dense-fit.mjs";

// Always branch from a registered neutral study. Never stack a correction.
export function sculptClay(read,master,direction){
  if(!master?.recipe||master.recipe.direction||master.scene.meshes.length!==1||
      master.scene.clips.length||master.sculpt)throw Error("Expected neutral clay master");
  const neutral=clayBust(read,master.recipe);
  if(JSON.stringify(neutral.recipe)!==JSON.stringify(master.recipe))throw Error("Stale clay recipe");
  const edited=clayBust(read,{...master.recipe,direction});
  const base=neutral.scene.meshes[0],face=master.scene.meshes[0];
  if(face.id!=="face"||face.positions.length!==base.positions.length||
    face.indices.length!==base.indices.length||face.indices.some((v,i)=>v!==base.indices[i]))
    throw Error("Stale clay topology");
  const positions=edited.scene.meshes[0].positions.map((p,i)=>face.positions[i]+(p-base.positions[i]));
  if(!positions.every(Number.isFinite)||!areasSafe(face.positions,positions,face.indices))
    throw Error("Unsafe clay deformation");
  const candidate=structuredClone(master);
  candidate.scene.meshes[0]=withNormals(candidate.scene.meshes[0],positions);
  candidate.sculpt={direction:{...direction},targets:edited.recipe.targets??[],verification:"pending"};
  return candidate;
}
