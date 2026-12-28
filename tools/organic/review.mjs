// Local source-checkout commands. No dynamic loading of host plugins.
import { integrationStatus } from "../integration-status.mjs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { bytes, check, compareTakes, inspectTake, key } from "./evidence.mjs";
import { resolveReferences, releaseReferences } from "./references.mjs";
import { openReview } from "./session.mjs";
export { resolveReferences, contextFor, releaseReferences } from "./references.mjs";
export { compareTakes, inspectTake } from "./evidence.mjs";
export { openReview } from "./session.mjs";
export { criteria } from "./blind.mjs";

const read = async file=>JSON.parse(await bytes(file));
async function supplied(doc) {
  return resolveReferences(doc,{readSupplied:r=>bytes(r.file,r.sha256)});
}

export async function reportTrials(matrix,files) {
  check(Array.isArray(matrix) && matrix.length && matrix.every(i=>typeof i==="string" && i.trim()) &&
    new Set(matrix).size===matrix.length && files.every(f=>matrix.includes(f.id)), "Freeze unique trial IDs");
  const rows=[];
  for(const id of matrix){
    const matches=files.filter(i=>i.id===id);
    if(!matches.length){ rows.push({id,status:"missing"}); continue; }
    check(matches.length===1,"Duplicate trial");
    const {folder,plan,references,policy}=matches[0];
    const inputs=await read(plan);
    if(inputs.matrixDigest) check(inputs.matrixDigest===key(matrix),"Changed trial matrix");
    const first=await read(join(folder,"00000000.json"));
    check(first.event?.plan?.trial===id && inputs.trial===id,"Mismatched trial ID");
    const session=await openReview(folder,inputs,references,policy);
    const status=await session.inspect();
    const unassisted=status.accepted && status.costs.interventions===0 && status.reasons.length===0;
    rows.push({id,status:unassisted?"accepted without intervention":status.accepted?"assisted":"open",...status});
  }
  // Preserve the historical intervention count. This report does not consume
  // verified cross-subject receipts and cannot attest capability completion.
  const acceptedWithoutIntervention=rows.filter(r=>r.status==="accepted without intervention").length;
  return {matrixDigest:key(matrix),total:rows.length,autonomous:acceptedWithoutIntervention,
    acceptedWithoutIntervention,qualification:integrationStatus(),rows};
}

async function cli([command,a,b,c,d]) {
  if(command==="inspect") return inspectTake({film:a,world:b==="-"?undefined:b,frames:c,video:d});
  if(command==="compare") return compareTakes(await read(a),await read(b));
  if(command==="references"){
    const refs=await supplied(await read(a));
    releaseReferences(refs);
    return refs;
  }
  if(command==="report"){
    const {matrix,runs}=await read(a);
    const files=[];
    for(const run of runs) files.push({...run,references:await supplied(await read(run.refs))});
    try { return await reportTrials(matrix,files); }
    finally { for(const f of files) releaseReferences(f.references); }
  }
  if(["freeze","status","propose","restore"].includes(command)){
    if(command!=="freeze") await bytes(join(a,"00000000.json"));
    const refs=await supplied(await read(c));
    try {
      const session=await openReview(a,await read(b),refs);
      if(command==="restore") return await session.restore(d);
      if(command==="propose"){
        const {defect,edit,estimate}=await read(d);
        return await session.propose(defect,edit,estimate);
      }
      return await session.inspect();
    } finally { releaseReferences(refs); }
  }
  throw Error("See tools/organic/README.md for inspect, compare, references, freeze, status, propose, restore, report");
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try { console.log(JSON.stringify(await cli(process.argv.slice(2)),null,2)); }
  catch(error){console.error(error.message);process.exitCode=1;}
}
