import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { compileStudio } from "../dist/studio.js";
import { importGLB, exportGLB } from "../dist/index.js";
import { refineStudio } from "../modeling/refine.mjs";
import { createStudioRenderer } from "../tools/offline/studio.mjs";

const source = {
  version: 1, materials:{ink:["#355880",0,.45]},
  parts:[["pod","ink",["ellipsoid",[0,20,0],[20,20,20]]]], joints:[]
};
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), "foundry-render-"));
  t.after(() => rm(dir,{recursive:true,force:true}));
  return dir;
}

test("portable procedural finishes are seeded and survive GLB reimport", () => {
  function material(kind,seed=42) {
    const input = structuredClone(source);
    input.materials.ink.push([], {pattern:[kind,"#f0e0cc",10,.65,seed]});
    const scene = compileStudio(input);
    const {bytes} = exportGLB(scene);
    const texture = scene.materials[0].baseColorPng;
    assert.ok(texture?.length);
    assert.deepEqual(importGLB(bytes).scene.materials[0].baseColorPng,texture);
    return sha(Buffer.from(texture));
  }
  const finishes = ["brush","vein","grain"].map(kind=>material(kind));
  assert.equal(new Set(finishes).size,3);
  assert.equal(finishes[1],material("vein"));
  assert.notEqual(finishes[1],material("vein",1));
  assert.throws(()=>material("script"), /pattern/);
  assert.throws(()=>material("brush",.1), /pattern/);
});

test("render identity isolates cached captures and binds each artist attachment", async t => {
  const directory=await temporary(t);
  const count={render:0,review:0,proposal:0};
  let reviewed;
  function study(identity) {
    return refineStudio({
      operation:"studio", brief:"test", minimum:85, directory, source,
      scope:{materials:["ink"],parts:[]},
      render:Object.assign(async ({bytes})=>{
        count.render++;
        return Buffer.from(sha(bytes)+identity);
      },{identity}),
      review:async({binding,evidence,images})=>{
        count.review++;
        assert.equal(evidence.renderer,identity);
        assert.equal(evidence.imageSha256,sha(images));
        assert.equal(Buffer.from(images).toString(),evidence.glbSha256+identity);
        reviewed = structuredClone(evidence);
        images.fill(0);
        return {binding,receipt:"r"+count.review,score:80,checks:{},findings:"test"};
      },
      admit:async history=>history.length===1,
      propose:async({evidence,images})=>{
        count.proposal++;
        assert.deepEqual(evidence,reviewed);
        assert.equal(sha(images),evidence.imageSha256);
        return {receipt:"p",patch:{parts:[],materials:{ink:["#212151",0,.65]}}};
      }
    });
  }
  const a=await study("A");
  assert.deepEqual(a,await study("A"));
  const b=await study("B");
  assert.notEqual(a.best.binding,b.best.binding);
  assert.deepEqual(count,{render:4,review:4,proposal:2});
  await writeFile(join(directory,b.best.binding,"receipt.json"),'{"result":{}}');
  await assert.rejects(study("B"),/Damaged/);
  assert.equal(count.review,4);
});

test("native bridge honors cancellation and fails closed on missing runtime", async t=>{
  const root=await temporary(t);
  const python=join(root,"missing.exe");
  const render=await createStudioRenderer({root,python});
  assert.notEqual(render.identity,(await createStudioRenderer({root,python,samples:24})).identity);
  const {bytes}=exportGLB(compileStudio(source));
  await assert.rejects(render({bytes,signal:AbortSignal.abort()}),/abort/i);
  await assert.rejects(render({bytes}),/ENOENT/);
});
