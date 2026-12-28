import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync,writeFileSync,existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {validateScene,exportGLB} from "../dist/index.js";
import {openHeadData} from "../modeling/character/flame-open.mjs";

const reader=fileURLToPath(new URL("../tools/flame-open.py",import.meta.url));
const sha=b=>createHash("sha256").update(b).digest("hex");
const python=(...args)=>execFileSync(process.env.PYTHON??"python",["-I",...args],{stdio:"pipe"});
function setup(t){
  const dir=mkdtempSync(join(tmpdir(),"foundry-head-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return [join(dir,"flame2023_Open.pkl"),join(dir,"out.fhead")];
}

test("synthetic numeric data reaches a Foundry scene, GLB and model-bound reopen",t=>{
  const [input,out]=setup(t);
  const zip=join(input,"..","FLAME2023Open.zip");
  python("-c",[
    "import sys,numpy as np,pickle,zipfile",
    "v=np.zeros((5023,3),dtype=np.float64)",
    "v[1::3,0]=v[2::3,1]=.1",
    "v[:,2]=np.arange(5023)*.000001",
    "v[-1]=[.1,.1,.005]",
    "b=np.zeros((5023,3,400),dtype=np.float32,order='F')",
    "b[1,0,0]=.001",
    "b[2,1,300]=.002",
    "triangles=np.arange(5022,dtype=np.int64).reshape(-1,3)",
    "f=np.resize(triangles,(9976,3))",
    "f[-1]=[5020,5022,5021]",
    "for protocol in [2,4]:",
    " with open(sys.argv[2]+str(protocol),'wb') as file: pickle.dump(dict(v_template=v,shapedirs=b,f=f),file,protocol=protocol)",
    "with zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED) as z:",
    " z.writestr('models/flame2023_Open.pkl',pickle.dumps(dict(v_template=v,shapedirs=b,f=f),protocol=5))"
  ].join("\n"),zip,input);
  python(reader,zip,out,"--confirmed-open");
  const bytes=readFileSync(out),id=sha(bytes),provider=openHeadData(bytes,id);
  for(const protocol of [2,4]){
    const path=out+protocol+".fhead";
    writeFileSync(input,readFileSync(input+protocol));
    python(reader,input,path,"--confirmed-open");
    assert.deepEqual(readFileSync(path).subarray(40),bytes.subarray(40));
    assert.throws(()=>python(reader,input,path,"--confirmed-open"),/exists/);
  }
  const result=provider.build({shape:[2],expression:[-1]});
  validateScene(result.scene);
  const face=result.scene.meshes[0];
  assert.ok(Math.abs(face.positions[3]-.102)<1e-7&&Math.abs(face.positions[7]-.098)<1e-7);
  const saved=JSON.stringify(result.recipe);
  assert.ok(saved.length<1800&&!saved.includes(input));
  assert.deepEqual(provider.reopen(JSON.parse(saved)),result);
  assert.equal(Buffer.from(exportGLB(result.scene).bytes).toString("ascii",0,4),"glTF");
  assert.match(result.recipe.notice.citation,/3130800/);
  assert.match(result.recipe.notice.license,/by\/4\.0/);
  assert.throws(()=>provider.build({shape:[NaN]}));
  assert.throws(()=>provider.build({shape:[-200]}));
  assert.throws(()=>provider.build({expression:new Array(101).fill(0)}));
  assert.throws(()=>provider.reopen({...result.recipe,sourceSha256:"different"}));
  const tool=fileURLToPath(new URL("../tools/flame-head.mjs",import.meta.url));
  const first=out+".first",again=out+".again";
  writeFileSync(out+".json",JSON.stringify({shape:[2],expression:[-1]}));
  execFileSync(process.execPath,[tool,out,id,first,out+".json"]);
  execFileSync(process.execPath,[tool,out,id,again,join(first,"recipe.json")]);
  assert.deepEqual(readFileSync(join(first,"head.glb")),readFileSync(join(again,"head.glb")));
  assert.match(readFileSync(join(first,"NOTICE.txt"),"utf8"),/Max-Planck/);
  assert.deepEqual(JSON.parse(readFileSync(join(first,"recipe.json"),"utf8")),result.recipe);
  bytes[40]^=1;
  assert.throws(()=>openHeadData(bytes,id));
  assert.deepEqual(provider.reopen(JSON.parse(saved)),result);
});

test("reader rejects unconfirmed, wrong-edition and executable input without producing a cache",t=>{
  const [input,out]=setup(t);
  const mark=out+".marker";
  writeFileSync(input,"cos\nsystem\n(S'echo unsafe > "+mark.replaceAll("\\","/")+"'\ntR.");
  assert.throws(()=>python(reader,input,out),/confirmed/);
  assert.throws(()=>python(reader,input,out,"--confirmed-open"),/No usable/);
  assert.ok(!existsSync(mark)&&!existsSync(out));
  const old=join(input,"..","flame2023.pkl");
  writeFileSync(old,"not Open");
  assert.throws(()=>python(reader,old,out,"--confirmed-open"),/Expected/);
});
