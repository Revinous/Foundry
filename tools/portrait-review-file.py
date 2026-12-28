"""Pack a private desktop WebGL review file with no runtime network dependencies."""
from pathlib import Path
import base64,sys,json,hashlib
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
p=Path(sys.argv[1]).resolve()
d=p.parents[1]
m=json.loads((p/'manifest.json').read_text())
assets={'reference.png':d.parent/'reference.png','head':p/'aperture.json','target':d/'reference.json','lids':p/'lids.json'}
for name in ('fitClosed','hybrid'):
    if hashlib.sha256((d/'gnm'/(name+'.json')).read_bytes()).hexdigest()==m['base']:
        assets.update(base=d/'gnm'/(name+'.json'),control=d/(name+'-normal-0.json'))
for k,v in assets.items():
    if hashlib.sha256(v.read_bytes()).hexdigest()!=m[k]:raise ValueError(k)
def data(kind,raw):return 'data:'+kind+';base64,'+base64.b64encode(raw).decode()
modules={}
def add(key,path):
    code=path.read_text().replace("'./three.core.js'","'three-core'").replace('"./lips.mjs"','"lips"').replace('"./surface.mjs"','"surface"').replace('"../modeling/character/dense-fit.mjs"','"dense"').replace('"./portrait-groom.mjs"','"groom"').replace('"./portrait-sweater.mjs"','"sweater"')
    modules[key]=data('text/javascript',code.encode())
for key,name in [('three-core','three.core.js'),('three','three.module.js')]:add(key,root/'node_modules/three/build'/name)
for key,name in [('dense','dense-fit'),('surface','surface'),('lips','lips')]:add(key,root/'modeling/character'/(name+'.mjs'))
for key,name in [('groom','portrait-groom'),('sweater','portrait-sweater'),('portrait','registered-portrait')]:add(key,p/(name+'.mjs'))
for key,name in [('viewer','registered-portrait'),('portrait-groom','portrait-groom'),('portrait-sweater','portrait-sweater')]:
    if key in m and hashlib.sha256((p/(name+'.mjs')).read_bytes()).hexdigest()!=m[key]:raise ValueError('Changed '+key)
meta={k:json.loads(v.read_bytes()) for k,v in assets.items() if k!='reference.png'}
meta['texture']=data('image/png',assets['reference.png'].read_bytes())
html="""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Foundry • Shipwright</title>
<style>
*{box-sizing:border-box}body{background:#171718;color:#f4efe8;margin:auto;font:15px system-ui;max-width:1200px;padding:2vh 3vw}
header,nav{display:flex;gap:18px;align-items:center;justify-content:space-between;flex-wrap:wrap}header{margin-bottom:2vh}h1{margin:0;font:normal 29px Georgia}small{letter-spacing:2px;color:#e8ae8b}
canvas{display:block;width:min(94vw,74vh);margin:auto;cursor:grab;touch-action:none;border-radius:8px}canvas:active{cursor:grabbing}nav{margin:2vh auto}label{display:flex;align-items:center;gap:10px}input{accent-color:#fea980;width:11vw}button{background:#443b35;color:white;border:1px solid #847061;border-radius:7px;padding:8px 14px}p{color:#b9b6b1;font-size:13px}
</style>
<header><h1>The Shipwright</h1><small>FOUNDRY &nbsp; / &nbsp; PORTRAIT STUDY</small></header>
<canvas aria-label="Drag to rotate the shipwright"></canvas><nav>
<label>Orbit<input id="angle" type="range" min="-180" max="180" value="0"></label>
<label>Gaze<input id="gaze" type="range" min="-240" max="240" value="0" step="12"></label>
<label> Blink<input id="blink" type="range" min="0" max="100" value="0"></label>
<label>Lip pressure<input id="closure" type="range" min="0" max="100" value="0"></label>
<label>Open jaw<input id="jaw" type="range" min="0" max="100" value="0"></label>
<label>Tongue lift<input id="tongue" type="range" min="0" max="100" value="0"></label>
<label>Light<input id="side" type="range" min="-100" max="100" value="-100"></label>
<label>Zoom<input id="zoom" type="range" min="75" max="215" value="100"></label>
<label><input style="width:auto" id="clay" type="checkbox">Clay skin</label><button>Reset view</button></nav>
<p id="status">Preparing the head and strand geometry…</p>
<script type="importmap">MODULES</script>
<script type="module">
import {TextureLoader} from 'three';
import {bindPortrait,portraitStage} from 'portrait';
const {head,lids,target,base,control,texture}=DATA;
const canvas=document.querySelector('canvas'),by=k=>document.getElementById(k),a=by('angle'),l=by('side'),z=by('zoom');
const view=portraitStage(canvas,head,bindPortrait(base,control,target),await new TextureLoader().loadAsync(texture),{lids});
if(!view.setPose)for(const id of ['blink','closure'])by(id).parentNode.remove();
if(!head.jaw)for(const id of ['jaw','tongue'])by(id).parentNode.remove();
let queued=false;
function draw(){queued=false;view.setClay(by("clay").checked);const fixation=[by("gaze").value/1000,-.045,1.18];if(view.setPose)view.setPose({blink:+by("blink").value/100,closure:+by("closure").value/100,fixation,jaw:head.jaw?+by("jaw").value/100:0,tongue:head.jaw?+by("tongue").value/100:0});else view.setFixation(fixation);view.draw(+a.value,l.value/100,z.value/100)}
function request(){if(!queued){queued=true;requestAnimationFrame(draw)}}
document.oninput=request;
let start;
canvas.onpointerdown=e=>{start=[e.clientX,+a.value];canvas.setPointerCapture(e.pointerId)};
canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)){a.value=start[1]+(e.clientX-start[0])*.45;request()}};
canvas.onwheel=e=>{e.preventDefault();z.value=+z.value-Math.sign(e.deltaY)*8;request()};
document.querySelector('button').onclick=()=>{a.value=0;if(head.jaw)by("jaw").value=by("tongue").value=0;if(view.setPose)by("blink").value=by("closure").value=0;by("clay").checked=false;by("gaze").value=0;l.value=-100;z.value=100;request()};
draw();
by('status').textContent="Drag to orbit. Facial color uses a single synthetic reference. Unseen anatomy, hair and side textures are estimates. Lighting is approximate.";
window.addEventListener('pagehide',()=>view.dispose(),{once:true});
</script></html>""".replace('MODULES',json.dumps({'imports':modules})).replace('DATA;',json.dumps(meta)+';')
out=p/'Shipwright.html'
out.write_text(html+'<!--'+(root/'node_modules/three/LICENSE').read_text()+'-->',encoding='utf8')
with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True)
    t=b.new_page()
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)[:240]))
    t.on('console',lambda m:errors.append(m.text[:240]) if m.type=='error' else None)
    t.route("https://**",lambda r:r.abort())
    t.goto(out.as_uri())
    if errors:raise RuntimeError(errors[:2])
    t.wait_for_function("document.querySelector('#status').textContent.startsWith('Drag')")
    def draw():return t.evaluate("async()=>{await new Promise(requestAnimationFrame);return document.querySelector('canvas').toDataURL()}")
    front=draw()
    t.locator('#clay').check()
    assert front!=draw()
    t.locator('button').click()
    assert front==draw()
    for k in ['angle','side','zoom','gaze']+(['blink','closure'] if t.locator('#blink').count() else [])+(['jaw'] if t.locator('#jaw').count() else []):
        t.locator('#'+k).press('End' if k in ['blink','closure','jaw'] else 'ArrowRight')
        assert front!=draw(),k
        t.locator('button').click()
        assert front==draw(),k
    if errors:raise RuntimeError(errors[:2])
    b.close()
print('Offline clay, orbit, light, zoom, gaze and reset checked',out.stat().st_size)
