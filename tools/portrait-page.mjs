import {readFileSync} from "node:fs";
import {gzipSync} from "node:zlib";
import {fileURLToPath} from "node:url";
import {openTake} from "../modeling/character/production.mjs";
import {openPortrait,bakeRelief} from "../modeling/character/portrait.mjs";

// Development adapter. Inject the build tool from the caller so the library
// and its browser runtime do not depend on a compiler or an agent SDK.
export function portraitPage(master,reference,buildSync,registration){
const {character,report}=master.version===2?openTake(master,reference,registration):{character:openPortrait(master,reference)};
const params=(master.master??master).params;
const root=fileURLToPath(new URL("../",import.meta.url));
const license=readFileSync(new URL("./offline/THREE-LICENSE.txt",import.meta.url),"utf8");
const {scene,controls,world}=character;
// Encode sampled displacements in micrometres. Rest geometry and the saved master remain untouched.
for(const clip of scene.clips)for(const row of clip.meshSamples){
  const rest=scene.meshes.find(m=>m.id===row.meshId).positions;
  row.positions=row.positions.map(sample=>{
    const delta=Int16Array.from(sample,(v,i)=>{
      const n=Math.round((v-rest[i])*1e6);
      if(!Number.isFinite(n)||Math.abs(n)>32767)throw Error("Motion outside compact encoding");
      return n;
    });
    return Buffer.from(delta.buffer).toString("base64");
  });
}
const {pixels,...bump}=bakeRelief(scene.meshes.find(m=>m.id==='face'),controls.seed,2048);
bump.data=Buffer.from(pixels).toString('base64');
const buf=gzipSync(JSON.stringify({character:{scene,controls,world},params,bump,report}),{level:2});

const script=buildSync({stdin:{resolveDir:root,contents:`
import {portraitInput,portraitView} from './viewer/portrait.mjs';
async function run(){
const bytes=Uint8Array.from(atob(document.getElementById('packed').textContent),v=>v.charCodeAt(0));
const {character,params,bump,report}=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
bump.pixels=Uint8Array.from(atob(bump.data),v=>v.charCodeAt(0));
for(const clip of character.scene.clips)for(const row of clip.meshSamples){
 const rest=character.scene.meshes.find(m=>m.id===row.meshId).positions;
 row.positions=row.positions.map(s=>{
  const delta=new Int16Array(Uint8Array.from(atob(s),v=>v.charCodeAt(0)).buffer);
  return rest.map((x,i)=>x+delta[i]*1e-6);
 });
}
window.report=report;
const app=await portraitView(document.querySelector("canvas"),character,params,bump);
window.portrait=app;portraitInput(document.querySelector("canvas"),app);
window.calls=app.draw();document.title='ready';
}
run().catch(e=>{console.error(e);document.title='failed';document.body.innerText=e.stack});
`},write:false,bundle:true,minify:true,legalComments:'inline'}).outputFiles[0].text;
return ('<!doctype html><title>loading</title><style>body{margin:0;background:#343943}canvas{display:block;margin:auto;width:min(90vh,100vw);height:auto;cursor:grab;outline-offset:-3px}</style><canvas width="720" height="800"></canvas><script id="packed" type="application/octet-stream">'+buf.toString('base64')+'</script><script>'+script.replaceAll(/<\/script/gi,'<\\/script')+'</script><!--'+license+'-->');
}
