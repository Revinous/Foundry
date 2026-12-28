import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import test from "node:test";
import {progress} from "../tools/humans-status.mjs";
import {checkText,contents} from "../tools/distribution.mjs";

const doc=readFileSync(new URL("../docs/HUMANS.md",import.meta.url),"utf8");
const baseline=doc.split("\n## Checkpoint log")[0]+"\n## Checkpoint log\n"+[
  "| Date | Milestone | Gates | State | Evidence SHA-256 | Next action or unresolved reason |",
  "|---|---|---|---|---|---|",
  ...Array.from({length:11},(_,i)=>"| 2026-12-21 | H"+(i+1)+" | * | open | - | Start here |")
].join("\n");
const hash="a".repeat(64);
const event=(scope,state,proof="-")=>"\n| 2026-12-22 | H1 | "+scope+" | "+state+" | "+proof+" | Check the face |";

test("Humans has a resumable log, linked documentation and real test commands",()=>{
  assert.equal(progress(doc).length,11);
  checkText("docs/HUMANS.md",doc);
  assert(contents.includes("docs/HUMANS.md"));
  for(const [,path] of doc.matchAll(/\]\(([^)#]+)(?:#[^)]+)?\)/g)){
    assert(existsSync(new URL("../docs/"+path,import.meta.url)),path);
    assert(contents.includes("docs/"+path),path);
  }
  for(const [path] of doc.matchAll(/test\/[\w.-]+\.test\.mjs/g))
    assert(existsSync(new URL("../"+path,import.meta.url)),path);
});

test("replay preserves partial evidence, blocked work and reopened gates",()=>{
  const handoff=baseline+event("G01,G02","verified",hash)+event("G03","blocked");
  const items=progress(handoff.replaceAll("\n","\r\n"));
  assert.equal(items[0].pending.length,10);
  assert.equal(items[0].checks.G01.receipt,hash);
  assert.equal(items[0].checks.G03.state,"blocked");
  assert.equal(items[1].pending.length,12);
  const next=progress(handoff+event("G02","open"))[0];
  assert.equal(next.pending.length,11);
  assert.equal(next.checks.G01.state,"verified");
  assert.equal(next.checks.G03.state,"blocked");
  assert.equal(progress(handoff+event("*","open"))[0].pending.length,12);
});

test("missing criteria, bad evidence and blanket signoffs cannot close work",()=>{
  for(const row of [event("G03","verified"),event("G04","verified","abc"),
    event("*","verified",hash),event("G01,G01","active"),event("G13","open"),
    event("G01","skipped"),event("G01","active").replace("2026-12-22","2025-12-22")]){
    assert.throws(()=>progress(baseline+row));
  }
  assert.throws(()=>progress(baseline.replace("### H7 · ","### omitted ")));
  assert.throws(()=>progress(baseline.replace("| G08 |","| omitted |")));
  assert.throws(()=>progress(baseline.slice(0,baseline.lastIndexOf("\n"))));
});

test("even a fully marked log is not a capability receipt",()=>{
  const all=Array.from({length:12},(_,n)=>"G"+String(n+1).padStart(2,"0")).join(",");
  const [row]=progress(baseline+event(all,"verified",hash));
  assert.equal(row.pending.length,0);
  assert.equal(row.qualification.fully_integrated,false);
  assert.equal(row.qualification.outstanding.length,7);
});
