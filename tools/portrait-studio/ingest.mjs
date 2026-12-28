import {readFileSync as read,writeFileSync as write} from "node:fs";
import {resolve} from "node:path";
import {registeredCapture} from "./registered-capture.mjs";
import {portraitAsset} from "./asset.mjs";
import {reconstructPairs,registeredPairs} from "../../modeling/character/polarized.mjs";

const [mode,folder,authority,source,output,probe]=process.argv.slice(2);
if(!["geometry","material","studio"].includes(mode)||!output)throw Error("Expected mode folder authority.json source.json output [studio.rgbe]");
const reg=JSON.parse(read(authority));
reg.approved=new Map(Object.entries(reg.approved));
const files=new Map();
for(const id of reg.approved.keys()){
  if(!/^[a-f0-9]{64}$/.test(id))throw Error("Expected a local file digest");
  files.set(id,read(resolve(folder,id+".png")));
}
const file=name=>read(resolve(folder,name));
const save=(path,data)=>write(path,JSON.stringify(data),{flag:"wx"});
if(mode==="geometry"){
  if(!output.endsWith(".fportrait"))throw Error("Expected .fportrait destination");
  const {asset,receipt}=registeredCapture(read(source),read(probe),file("capture.json"),files,reg,
    reg.dense?file("dense.json"):undefined);
  save(output,asset);
  save(output+".receipt.json",receipt);
}else{
  const {pin,master,subject,approved}=reg;
  if(mode==="studio"){
    if(!output.endsWith(".fportrait"))throw Error("Expected .fportrait destination");
    const {output:bytes,receipt}=registeredPairs(read(source),file("polarized.json"),{files,pin,master,subject,approved});
    if(reg.grant.master!==master)throw Error("Different original");
    const asset=portraitAsset(bytes,read(probe),{...reg.grant,master:receipt.output});
    save(output,asset);
    save(output+".receipt.json",receipt);
  }else{
  const result=reconstructPairs(read(source),file("polarized.json"),{files,pin,master,subject,approved});
  save(output,result);
  }
}
