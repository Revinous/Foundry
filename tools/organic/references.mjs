import { check, digest, key, sha, text } from "./evidence.mjs";

export const roles = ["scale","surface","motion"];
const stores = new WeakMap();
const valid = x => Number.isFinite(Date.parse(x)) && Date.parse(x) > Date.now();
function permitted(item, role, scope) {
  const r = item?.rights;
  return item?.role === role && text(item.id) && text(item.source) && text(item.terms) &&
    text(item.camera) && text(item.uncertainty) && digest(item.sha256) &&
    r?.scope === scope && r.context === true && r.review === true &&
    r.retention === "session" && text(r.receipt) && valid(r.expires);
}

// Query text must already be authorized. No project files, brief, identity or
// provider credentials are sent. A hit is metadata only until rights are checked.
export async function resolveReferences({brief,scope,supplied=[],permission},host={}) {
  check(text(scope) && text(brief) && Array.isArray(supplied),"Missing purpose or scope");
  const missing = [], records = [], media = new Map();
  const permit = role => permission?.scope === scope && text(permission.receipt) &&
    permission.lookup === true && valid(permission.expires) && text(permission.queries?.[role]);
  for (const role of roles) {
    let origin = "supplied";
    const provided = supplied.filter(item => item?.role === role);
    const approved=provided.filter(item=>permitted(item,role,scope));
    if (approved.length>1){
      missing.push({role,reason:"Select a supplied reference"}); continue;
    }
    let item = approved[0];
    let data = item?.bytes;
    if (item && data===undefined && typeof host.readSupplied==="function")
      data=await host.readSupplied(item);
    if (!provided.length && permit(role) && typeof host.lookup === "function") {
      origin = "host";
      const query = {scope, role, receipt:permission.receipt, query:permission.queries[role]};
      const hits = await host.lookup({...query});
      check(Array.isArray(hits), "Host lookup must return metadata");
      const usable = hits.filter(hit => permitted(hit,role,scope));
      if (usable.length === 1 && permit(role) && permission.queries[role]===query.query &&
          permission.receipt===query.receipt && permission.request === true && typeof host.request === "function") {
        item = structuredClone(usable[0]);
        data = await host.request({...query,id:item.id,sha256:item.sha256});
      } else if (usable.length > 1) {
        missing.push({role,reason:"Select a permitted reference"}); continue;
      }
    }
    if (!permitted(item,role,scope) || !(data instanceof Uint8Array) ||
        (origin === "host" && (!permit(role) || permission.request!==true))) {
      missing.push({role,reason:provided.length ? "Confirm supplied reference rights and content" :
        "Supply permitted media or authorize a scoped lookup and request"});
      continue;
    }
    const copy = Buffer.from(data);
    check(copy.length > 0 && sha(copy) === item.sha256,"Changed reference bytes");
    const {id,source,terms,camera,uncertainty,sha256,rights:{receipt,expires}}=item;
    records.push({role,id,source,terms,camera,uncertainty,sha256,receipt,expires,
      scope,origin,retention:"session",use:"context and review only",
      ...(origin==="host"?{lookupReceipt:permission.receipt,queryDigest:key(permission.queries[role])}:{})});
    media.set(role,copy);
  }
  const manifest = {scope,briefHash:key(brief),records,missing};
  const result = {...manifest,ready:!missing.length,lock:key(manifest)};
  stores.set(result,{checksum:key(result),media});
  return result;
}

export function contextFor(set,scope,brief) {
  const saved=stores.get(set);
  check(saved && saved.checksum===key(set) && set.scope===scope && set.briefHash===key(brief) &&
    set.records.every(item=>valid(item.expires)),"Expired or mismatched reference scope");
  return set.records.map(({role,sha256,camera,uncertainty})=>({
    role,sha256,camera,uncertainty,bytes:Buffer.from(saved.media.get(role)),
  }));
}

export function releaseReferences(set) {
  for (const buffer of stores.get(set)?.media.values() ?? []) buffer.fill(0);
  stores.delete(set);
}
