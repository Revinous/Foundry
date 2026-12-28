import {readFileSync} from "node:fs";
import {sha,key,check} from "../organic/evidence.mjs";
import {registeredBuilder} from "../workshop/registered.mjs";
import {applyRegisteredIdentity} from "../../modeling/character/registered-identity.mjs";
import {meshDigest} from "../../modeling/character/multiview.mjs";
import {localVisibility} from "../../modeling/character/local-visibility.mjs";
import {knitSurface} from "../../viewer/portrait-sweater.mjs";

// Only compile the fixed source graph. Never import a module named by an asset.
function sourceMap(){
  const modules={};
  const files=["viewer/registered-portrait","viewer/portrait-sweater","viewer/portrait-groom",
    "viewer/physical-portrait","viewer/intrinsic-skin","viewer/auricle-detail","viewer/measured-skin",
    "viewer/portrait-hdr","modeling/character/portrait-traits","modeling/character/dense-fit",
    "modeling/character/lips","modeling/character/surface"];
  const read=name=>readFileSync(new URL("../../"+name,import.meta.url),"utf8");
  const uri=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
  modules.three=uri(read("node_modules/three/build/three.module.js").replaceAll("'./three.core.js'","'three-core'"));
  modules["three-core"]=uri(read("node_modules/three/build/three.core.js"));
  for(const name of files){
    const code=read(name+".mjs").replace(/from\s*["'](\.\.?\/[^"']+)\.mjs["']/g,(_,rel)=>{
      const id=new URL(rel,"https://local/"+name).pathname.slice(1);
      check(files.includes(id),"Unexpected module dependency");
      return 'from "' +id+'"';
    });
    modules[name]=uri(code);
  }
  return modules;
}
export function preparePortrait(grant,master,probe,receipt){
  check(sha(master)===grant.master&&sha(probe)===grant.probe,"Source asset mismatch");
  const {proof,options}=registeredBuilder(grant).compile(receipt.params);
  check(key(proof)===key(receipt.proof),"Stale registered edit");
  const payload=JSON.parse(master);
  const {head,texture}=payload;
  check(/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(texture),"Expected local portrait PNG");
  const width=Math.sqrt(probe.length/2);
  check(Number.isInteger(width)&&width%2===0&&width>=16&&width<=4096,"Invalid probe");
  // The source adapter has already solved the approved cameras. Verify the
  // exact fitted surface before applying any new artist changes to it.
  if(grant.views)check(meshDigest(head.scene.meshes[0])===proof.views.result,
    "Calibrated surface mismatch");
  const {mesh,evidence}=applyRegisteredIdentity(head.scene.meshes[0],options.anatomy);
  head.scene.meshes[0]=mesh;
  if(evidence.changedVertices||grant.views){
    const body=head.anatomy?.body;
    head.localVisibility=[...localVisibility(mesh,{rays:96,occluder:knitSurface(104,40,
      {loft:body?.knitLoft??1,fold:body?.compression??1}),reach:(x,y)=>.019+.043*Math.min(1,Math.max(0,(-y-.078)/.039))})];
  }
  return {payload,evidence,options,proof,width};
}
export function studioDocument(grant,master,probe,receipt){
  const {payload,evidence,options,proof,width}=preparePortrait(grant,master,probe,receipt);
  const sources=sourceMap(), safe=v=>JSON.stringify(v).replaceAll("<","\\u003c");
  const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Foundry · Portrait studio</title>
<style>body{background:#191919;color:#eee;font:16px system-ui;margin:2vh auto;width:min(94vw,900px)}canvas{display:block;width:min(94vw,73vh);margin:auto;touch-action:none;border-radius:9px}nav{display:flex;flex-wrap:wrap;justify-content:center;gap:18px;margin:20px auto}label{display:flex;gap:8px}input{accent-color:#edc08f}button{color:inherit;background:#514338;border:0;padding:6px 14px;border-radius:5px}p{text-align:center;color:#dfc9b6}</style>
<script type="importmap">${safe({imports:sources})}</script>
<canvas aria-label="Editable portrait"></canvas><nav>
<label>Orbit<input type="range" min="-180" max="180" value="0" id="angle"></label>
<label>Light<input type="range" min="-100" max="100" value="-100" id="side"></label>
<label>Blink<input type="range" min="0" max="100" value="0" id="blink"></label>
<button>Reset view</button></nav><p id="status">Preparing portrait…</p>
<script type="module">
import {TextureLoader} from "three";
import {physicalPortrait} from "viewer/physical-portrait";
import {bindPortrait} from "viewer/registered-portrait";
const {head,lids,target,base,control,texture,groomBind}=${safe(payload)};
const options=${safe(options)};
options.probe={...options.probe,width:${width},height:${width/2},bytes:Uint8Array.from(atob("${Buffer.from(probe).toString("base64")}"),c=>c.charCodeAt(0))};
const canvas=document.querySelector('canvas');
const view=physicalPortrait(canvas,head,bindPortrait(base,control,target),await new TextureLoader().loadAsync(texture),{lids,groomBind,...options});
const el=id=>document.getElementById(id);
function draw(){view.setPose({blink:+el("blink").value/100});view.draw(+el("angle").value,+el("side").value/100)}
document.oninput=draw;
document.querySelector('button').onclick=()=>{el("angle").value=el("blink").value=0;el("side").value=-100;draw()};
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId)};
canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)){el("angle").value=+el("angle").value+e.movementX;draw()}};
draw();el("status").textContent="Drag to orbit. Unseen anatomy and skin reflectance are estimates.";
window.addEventListener('pagehide',()=>view.dispose(),{once:true});
</script></html>`;
  return {html,diagnostics:{proof,evidence,viewer:sha(html),modules:key(sources),geometry:key(payload.head.scene.meshes[0])}};
}
