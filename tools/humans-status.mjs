// Read-only progress projection. The private consumer verifies the actual receipts.
import {integrationStatus} from "./integration-status.mjs";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";

const milestones=Array.from({length:11},(_,i)=>"H"+(i+1));
const gates=Array.from({length:12},(_,i)=>"G"+String(i+1).padStart(2,"0"));
const marker="## Checkpoint log";
const columns=line=>line.split("|").slice(1,-1).map(x=>x.trim());

export function progress(markdown){
  const sections=markdown.replaceAll("\r","").split("\n"+marker+"\n");
  assert.equal(sections.length,2,"Expected one checkpoint log");
  const [plan,log]=sections;
  assert.deepEqual([...plan.matchAll(/^### (H\d+) · /gm)].map(m=>m[1]),milestones,"Check milestone definitions");
  assert.deepEqual([...plan.matchAll(/^\| (G\d+) \|/gm)].map(m=>m[1]),gates,"Check gate definitions");
  const rows=log.trim().split("\n").map(line=>line.trim());
  assert.equal(rows.shift(),"| Date | Milestone | Gates | State | Evidence SHA-256 | Next action or unresolved reason |");
  assert.equal(rows.shift(),"|---|---|---|---|---|---|");
  const entries=new Map();
  for(const line of rows){
    if(!line)continue;
    const cells=columns(line);
    assert(line.startsWith("|")&&line.endsWith("|")&&cells.length===6,"Malformed checkpoint row");
    const [date,id,scope,state,receipt,next]=cells;
    const instant=Date.parse(date);
    assert(Number.isFinite(instant)&&new Date(instant).toISOString().slice(0,10)===date,"Invalid date");
    assert(milestones.includes(id)&&next&&next!=="-","Missing milestone or next action");
    assert(["open","active","blocked","verified"].includes(state),"Unknown gate state");
    assert(scope!=="*"||state==="open","Wildcard only allowed for reopening");
    const selected=scope==="*"?gates:scope.split(",");
    assert(selected.every(g=>gates.includes(g))&&new Set(selected).size===selected.length,"Invalid gate list");
    assert((state!=="verified"&&receipt==="-")||/^[a-f0-9]{64}$/.test(receipt),"Expected manifest SHA-256");
    const item=entries.get(id)??{id,checks:{}};
    assert(item.date?date>=item.date:scope==="*","Missing baseline or out of order date");
    for(const gate of selected)item.checks[gate]={date,state,receipt,next};
    entries.set(id,{...item,date,next});
  }
  return milestones.map(id=>{
    const item=entries.get(id);
    assert(item,"Missing checkpoint for "+id);
    const pending=gates.filter(g=>item.checks[g].state!=="verified");
    // A log entry records reported state, never an authenticated receipt.
    return {...item,pending,qualification:integrationStatus()};
  });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const items=progress(readFileSync(new URL("../docs/HUMANS.md",import.meta.url),"utf8"));
  console.log("No autonomous passes certified by this log. Host evidence required for "+items[0].qualification.outstanding.join(", ")+".");
  const open=items.reduce((total,item)=>total+item.pending.length,0);
  console.log(open+" of "+items.length*gates.length+" checks open. Recorded states only. Inspect receipts before relying on them.");
  for(const item of items){
    const groups=new Map();
    for(const gate of item.pending){
      const {state,next}=item.checks[gate];
      const key=state+" · "+next;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(gate);
    }
    console.log(item.id+"  "+(gates.length-item.pending.length)+"/"+gates.length+" verified in log");
    for(const [label,ids] of groups)console.log("  "+(ids.length===gates.length?"all":ids.join(","))+" "+label);
  }
}
