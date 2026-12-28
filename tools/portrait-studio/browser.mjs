import {TextureLoader} from "three";
import {physicalPortrait} from "../../viewer/physical-portrait.mjs";
import {bindPortrait} from "../../viewer/registered-portrait.mjs";
import {applyRegisteredIdentity} from "../../modeling/character/registered-identity.mjs";
import {localVisibility} from "../../modeling/character/local-visibility.mjs";
import {knitSurface} from "../../viewer/portrait-sweater.mjs";
import {registeredOptions,registeredControls} from "../workshop/portrait-options.mjs";

export const controls=registeredControls;
export async function mountPortrait(canvas,raw,light,params){
 const options=registeredOptions(params);
 const {head,lids,target,base,control,texture,groomBind}=JSON.parse(raw);
 if(!/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(texture)||lids.length!==2)throw Error("Expected a registered head and PNG.");
 const bytes=Uint8Array.from(atob(light),c=>c.charCodeAt(0));
 const width=Math.sqrt(bytes.length/2);
 if(!Number.isInteger(width)||width%2||width<16||width>4096)throw Error("Invalid light probe.");
 const face=head.scene.meshes[0];
 if(face.positions.length>1500000||face.indices.length>3000000||face.positions.length%3||face.indices.length%3||
   !face.positions.every(Number.isFinite)||face.indices.some(i=>!Number.isSafeInteger(i)||i<0||i*3>=face.positions.length))throw Error("Invalid face topology.");
 const {mesh,evidence}=applyRegisteredIdentity(face,options.anatomy);
 head.scene.meshes[0]=mesh;
 if(evidence.changedVertices){
  const body=head.anatomy?.body;
  head.localVisibility=[...localVisibility(mesh,{rays:96,occluder:knitSurface(104,40,
   {loft:body?.knitLoft??1,fold:body?.compression??1}),reach:(x,y)=>.019+.043*Math.min(1,Math.max(0,(-y-.078)/.039))})];
 }
 const tex=await new TextureLoader().loadAsync(texture);
 const view=physicalPortrait(canvas,head,bindPortrait(base,control,target),tex,{lids,groomBind,...options,probe:{...options.probe,width,height:width/2,bytes}});
 return {draw(angle,side,blink,zoom=1){view.setPose({blink});view.draw(angle,side,Math.min(4,Math.max(1,zoom)))},dispose(){view.dispose();tex.dispose()}};
}
