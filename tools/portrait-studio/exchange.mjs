import {check,digest,sha,key,text} from "../organic/evidence.mjs";

const types=new Set(["discover","author","inspect","compare"]);

// JSON interchange only. No code, filenames, host permissions or raw mesh.
export function portraitPacket(subject,phase,png,context){
  check(digest(subject)&&types.has(phase)&&Buffer.isBuffer(png)&&png.length>=42&&
    png.length<=12000000&&png.subarray(0,8).toString("hex")==="89504e470d0a1a0a"&&
    png.subarray(-8,-4).toString()==="IEND","Invalid portrait study");
  const [w,h]=[png.readUInt32BE(16),png.readUInt32BE(20)];
  check(Math.min(w,h)>=256&&Math.max(w,h)<=8192&&w*h<=20000000,"Unsupported dimensions");
  const body=typeof context==="string"?context:JSON.stringify(context);
  check(text(body)&&body.length<=24000,"Invalid study context");
  const data=JSON.parse(body);
  check(data&&typeof data==="object"&&!Array.isArray(data),"Invalid directions");
  if(phase==="discover"||phase==="compare")check(!data.catalog,"Catalog in blind study");
  else check(data.catalog?.builder?.id==="registeredPortrait","Expected registered catalog");
  return {subject,phase,frame:png.toString("base64"),context:body};
}

// Resolve from trusted original app records only. A pasted result without
// independent provenance cannot count as verified evidence or mutate a model.
export async function inspectDecision(session,revision,packet,receiptId,resolve){
  check(text(receiptId)&&typeof resolve==="function","Original receipt required");
  const stored=structuredClone(await resolve(receiptId));
  const png=Buffer.from(packet.frame,"base64");
  const checked=portraitPacket(packet.subject,packet.phase,png,packet.context);
  check(key(checked)===key(packet)&&stored?.receipt===receiptId&&digest(stored.scope)&&
    stored.provider==="codex_sdk"&&text(stored.model)&&
    Number.isSafeInteger(stored.usage?.total_tokens)&&stored.usage.total_tokens>0&&
    stored.subject===packet.subject&&stored.context===sha(packet.context)&&
    stored.frame===sha(png)&&stored.phase===packet.phase,"Unbound portrait response");
  const catalog=await session.discover();
  const current=await session.inspect(catalog.identity,revision);
  check(current.proof.master===packet.subject,"Wrong subject");
  const context=JSON.parse(packet.context);
  const d=stored.decision;
  if(packet.phase==="compare"){
    check(["left","right","tie"].includes(d.preference)&&typeof d.left_photographic==="boolean"&&
      typeof d.right_photographic==="boolean"&&text(d.observation),"Invalid comparison");
  }else{
    check(Array.isArray(d.changes)&&text(d.reason)&&text(d.observation)&&text(d.limitations)&&
      (packet.phase==="discover"?["discover","abstain"]:["edit","restore","retain","abstain","discover"]).includes(d.action)&&
      ((d.action==="edit")===(d.changes.length>0)),"Invalid decision");
    if(packet.phase!=="discover"){
      check(key(context.catalog)===key(catalog)&&(context.revision??0)===revision&&
        (!revision||key(context.applied)===key(current.params)),"Stale portrait context");
      const seen=new Set();
      for(const {name,value} of d.changes){
        const params=catalog.builder.params;
        check(Object.hasOwn(params,name)&&!seen.has(name),"Unauthorized change");
        seen.add(name);
        const spec=params[name];
        check(spec.type==="boolean"?typeof value==="boolean":Number.isFinite(value)&&
          value>=spec.minimum&&value<=spec.maximum&&(spec.type!=="integer"||Number.isSafeInteger(value)),
          "Invalid adjustment");
      }
    }
  }
  return d;
}

// The consumer keeps the expected sheet independently of the proposed response.
// Validate and apply the resolved decision in one operation. Never reread an
// untrusted scratch file between these steps. The Workshop supplies replay.
export async function applyStudioDecision(session,expected,packet,receiptId,resolve){
  const {identity,revision,sheet,subject,context}=expected;
  check(Number.isSafeInteger(revision)&&revision>=0&&text(identity)&&
    packet.phase===(revision?"inspect":"author")&&subject===packet.subject&&
    digest(sheet)&&sheet===sha(Buffer.from(packet.frame,"base64"))&&
    digest(context)&&context===sha(packet.context),"Different portrait study");
  const decision=await inspectDecision(session,revision,packet,receiptId,resolve);
  check(decision.action==="edit","No approved edit");
  return session.apply(identity,revision,decision);
}
