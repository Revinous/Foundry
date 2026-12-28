"""Reproducible local WebGL portrait review. No external requests."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import subprocess,base64,sys,json,hashlib,struct,time
d=Path(sys.argv[1]).resolve()
out=d/"overnight"/sys.argv[2]
if out.parent.resolve()!=d/"overnight": raise ValueError("local trial name required")
size=int(sys.argv[4]) if len(sys.argv)>4 else 1100
if not 512<=size<=4096:raise ValueError("Portrait dimension outside local review range")
timings={}
out.mkdir(exist_ok=False)
root=Path(__file__).resolve().parents[1]
name=sys.argv[3] if len(sys.argv)>3 else "fitClosed"
if name not in ("fitClosed","hybrid"):raise ValueError(name)
assets={"head":d/"gnm"/(name+".json"),"reference.png":d.parent/"reference.png","target":d/"reference.json","control":d/(name+"-normal-0.json")}
digest=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
assert digest(assets["reference.png"])==json.loads(assets["target"].read_text())["image"]
assert digest(d/"gnm/proof"/(name+"-normal-0.png"))==json.loads(assets["control"].read_text())["image"]
assets["base"]=assets["head"]
assets["head"]=out/"aperture.json"
assets["head"].write_bytes(subprocess.check_output(["node","--input-type=module","-e","import {oralLining,lipShelter} from './modeling/character/clay-contact.mjs';import {knitSurface} from './viewer/portrait-sweater.mjs';import {localVisibility} from './modeling/character/local-visibility.mjs';import {shapeAperture,shapeLowerFace,sculptEars,shapeExpressionPlanes} from './modeling/character/clay-aperture.mjs';import {readFileSync} from 'node:fs';const c=shapeExpressionPlanes(sculptEars(shapeLowerFace(shapeAperture(JSON.parse(readFileSync(process.argv[1])),{relax:.071,arch:.025,asymmetry:.16}))));c.oralLining=oralLining(c);c.shelter=lipShelter(c.scene.meshes[0],c.oralLining);c.localVisibility=localVisibility(c.scene.meshes[0],{occluder:knitSurface(104,40,{loft:0}),reach:(x,y)=>.019+.043*Math.min(1,Math.max(0,(-y-.078)/.039))});console.log(JSON.stringify(c))",str(assets["base"])],cwd=root))
assets["lids"]=out/"lids.json"
assets["lids"].write_bytes(subprocess.check_output(["node","--input-type=module","-e","import {lidAttachments} from './modeling/character/clay-contact.mjs';import {readFileSync} from 'node:fs';console.log(JSON.stringify(lidAttachments(JSON.parse(readFileSync(process.argv[1])))))",str(assets["head"])],cwd=root))
def serve(route):
    url=route.request.url.removeprefix("http://localhost/")
    if not url:
        return route.fulfill(content_type="text/html",body='<script type=importmap>{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script><canvas></canvas>')
    if url in assets:
        return route.fulfill(content_type="image/png" if url.endswith(".png") else "application/json",body=assets[url].read_bytes())
    path=(root/url).resolve()
    if root in path.parents and path.suffix in (".mjs",".js"):
        return route.fulfill(content_type="text/javascript",body=path.read_bytes())
    return route.abort()
with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True)
    tab=b.new_page()
    errs=[]
    tab.on("console",lambda m:errs.append(m.text) if m.type=="error" else None)
    tab.route("**/*",serve)
    tab.goto("http://localhost/")
    tab.evaluate("""async size=>{
      const {bindPortrait,portraitStage}=await import('/viewer/registered-portrait.mjs');
      const T=await import('three'),read=async p=>(await fetch(p)).json();
      const c=await read('head'),uv=bindPortrait(await read('base'),await read('control'),await read('target'));
      window.view=portraitStage(document.querySelector('canvas'),c,uv,await new T.TextureLoader().loadAsync('reference.png'),{size,lids:await read('lids')});
    }""",size)
    for key,angle,side,zoom in [('front',0,-1,1),('three',35,-1,1),('side',85,-1,1),('rear',174,-1,1),('opposite',-45,1,1),('relight',0,1,1),('detail',0,-1,1.94),('clay',0,-1,1),('clay-three',35,-1,1)]:
        start=time.perf_counter()
        data=tab.evaluate("""args=>{view.setClay(args.pop());view.draw(...args);return document.querySelector('canvas').toDataURL().split(',')[1]}""",[angle,side,zoom,key.startswith("clay")])
        if errs:raise ValueError(errs[0][:1400])
        png=base64.b64decode(data)
        if png[:4]!=b'\x89PNG' or struct.unpack(">II",png[16:24])!=(size,size):
            raise RuntimeError("Native canvas resolution unavailable")
        (out/(key+".png")).write_bytes(png)
        timings[key]={"angle":angle,"keySide":side,"zoom":zoom,"clay":key.startswith("clay"),"captureSeconds":round(time.perf_counter()-start,3),"sha256":digest(out/(key+".png"))}
    (out/"captures.json").write_text(json.dumps({"browFibres":tab.evaluate("view.browCount"),"nativePixels":size,"views":timings},indent=2))
    tab.evaluate("view.dispose()")
    b.close()
(out/"manifest.json").write_text(json.dumps({k:digest(v) for k,v in {**assets,"viewer":root/"viewer/registered-portrait.mjs"}.items()},indent=2))
(out/"registered-portrait.mjs").write_bytes((root/"viewer/registered-portrait.mjs").read_bytes())
(out/"portrait-groom.mjs").write_bytes((root/"viewer/portrait-groom.mjs").read_bytes())
(out/"portrait-sweater.mjs").write_bytes((root/"viewer/portrait-sweater.mjs").read_bytes())
(out/"clay-aperture.mjs").write_bytes((root/"modeling/character/clay-aperture.mjs").read_bytes())
(out/"local-visibility.mjs").write_bytes((root/"modeling/character/local-visibility.mjs").read_bytes())







(out/"clay-contact.mjs").write_bytes((root/"modeling/character/clay-contact.mjs").read_bytes())
(out/"registered-portrait.py").write_bytes(Path(__file__).read_bytes())
print(out)
