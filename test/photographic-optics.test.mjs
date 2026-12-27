import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp,rm,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {direct} from "../tools/organic/direct.mjs";
import {sha} from "../tools/organic/evidence.mjs";
import {prepare,validateWorld} from "../tools/offline/film-plan.mjs";

async function swatch(t,wetFilm){
  const root=await mkdtemp(join(tmpdir(),"optic-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const config={authoring:true,builder:"patch",brief:"A calibrated wet surface",scope:"optics"};
  const {identity}=await direct(root,config,{action:"discover"});
  const work={identity,id:"specimen",revision:0};
  await direct(root,config,{...work,action:"author",edit:"create",params:{wetFilm}});
  const {output}=await direct(root,config,{...work,action:"bake",revision:1});
  return {root,film:join(output,"source.film.json"),world:join(output,"source.world.json")};
}

test("wet boundary survives Workshop baking and validation",async t=>{
  const {film,world}=await swatch(t,.62);
  const text=await readFile(film,"utf8"), settings=JSON.parse(await readFile(world)).world;
  const {plan}=await prepare(text,settings,{width:128,height:72,start:0,count:1,steps:1});
  assert.equal(plan.parts[0].maps.wetFilm.strength,.62);
  settings.wetFilm.wet.strength=2;
  assert.throws(()=>validateWorld(JSON.parse(text).scene,settings),/Invalid UV-bound/);
});

const py=process.env.FOUNDRY_TRACE_PYTHON;
test("native opaque swatch binds five AOVs and isolates wetness from geometry",{skip:!py},async t=>{
  const hashes=[];
  for(const amount of [0,.62]){
    const {root,film,world}=await swatch(t,amount),out=join(root,"diagnostics");
    execFileSync(py,["-I","-B","tools/offline/native-depth.py",film,out,"--channels","--width","128","--world",world],{timeout:80000});
    const receipt=JSON.parse(await readFile(join(out,"receipt.json")));
    assert.deepEqual(receipt.channels.shapeTable,["foundry_node_0"]);
    assert.deepEqual(receipt.channels.size,[72,128,11]);
    assert.equal(receipt.filmSha256,sha(await readFile(film)));
    for(const f of ["linear.f32","albedo.f32","normal.f32","shape.u32","distance.f32"]){
      const b=await readFile(join(out,f));
      assert.equal(b.length,128*72*(["shape.u32","distance.f32"].includes(f)?4:12));
      assert.equal(sha(b),receipt.files[f]);
    }
    hashes.push(receipt.files);
  }
  for(const name of ["distance.f32","normal.f32","shape.u32"])assert.equal(hashes[0][name],hashes[1][name]);
  for(const name of ["linear.f32","albedo.f32"])assert.notEqual(hashes[0][name],hashes[1][name]);
});

test("native dielectric response and isolated narrow-crop failure recovery",{skip:!py},()=>{
  execFileSync(py,["-I","-B","test/refractive_film.py"],{timeout:80000});
});
