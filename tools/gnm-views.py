"""Capture matched offline clay views and time synchronous draw plus readback."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import base64,sys,json,statistics,hashlib

p=Path(sys.argv[1]).resolve()
root=Path(__file__).resolve().parents[1]
out=p/"proof"
out.mkdir(exist_ok=True)
def serve(route):
    name=route.request.url.removeprefix("http://localhost/")
    if not name:
        return route.fulfill(content_type="text/html",body='<script type=importmap>{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script><canvas></canvas>')
    path=(root/name).resolve()
    if root in path.parents and path.suffix in (".mjs",".js"):
        return route.fulfill(content_type="text/javascript",body=path.read_bytes())
    return route.abort()

results={}
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True)
    for name in sys.argv[2:] or ["fitClosed","gnmFinal","gnmFit","fit","gnmIdentity"]:
        page=browser.new_page()
        page.route("**/*",serve)
        page.goto("http://localhost/")
        result=page.evaluate("""async raw=>{
          const {inspectBust}=await import('/viewer/clay-bust.mjs');
          const c=JSON.parse(raw),canvas=document.querySelector('canvas'),frames=[],times={};
          const gl=canvas.getContext('webgl2',{antialias:true,preserveDrawingBuffer:true});
          const info=gl.getExtension('WEBGL_debug_renderer_info');
          const device=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):"unknown";
          const px=new Uint8Array(4),angles=[0,45,-45,90,-90,180,"mouth"];
          for(const shadow of ["normal","contact"]){
            const v=inspectBust(canvas,c,{contactShadows:shadow==="contact"});
            const draw=a=>{v.draw(a==="mouth"?0:a,a==="mouth");gl.readPixels(360,400,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px)};
            for(const a of angles){
              draw(a);
              frames.push([shadow,a,canvas.toDataURL().split(',')[1]]);
            }
            times[shadow]=[];
            for(let i=0;i<3;i++)for(const a of angles){
              const t=performance.now();draw(a);times[shadow].push(performance.now()-t);
            }
            v.dispose();
          }
          return {frames,times,device};
        }""",(p/(name+".json")).read_text())
        frames=result.pop("frames")
        for shadow,angle,data in frames:
            raw=base64.b64decode(data)
            path=out/f"{name}-{shadow}-{angle}.png"
            path.write_bytes(raw)
            if name.startswith("fit"):
                assert raw==(p.parent/"anatomy/restproof"/path.name).read_bytes(),path
        print(name,result["device"],{k:statistics.median(v) for k,v in result["times"].items()},flush=True)
        results[name]=result
        page.close()
    (p/("hybrid-renders.json" if "hybrid" in sys.argv[2:] else "prediction-renders.json" if sys.argv[2:] else "renders.json")).write_text(json.dumps(results,indent=2))
    browser.close()
