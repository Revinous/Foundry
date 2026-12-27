import { createProduction, inspectClearance } from "../../dist/index.js";
import { filmDraft } from "./stage.mjs";
import { hash } from "./session.mjs";

const side = { type: "array", items: {type:"string",pattern:"^[A-Za-z0-9][A-Za-z0-9._-]*$"},
  minItems:1, maxItems:512, uniqueItems:true };
export const groupSchema = { type:"array", minItems:1, maxItems:512, items:{
  type:"object", additionalProperties:false, required:["a","b"], properties:{a:side,b:side},
} };

export async function scanFilm(session, {revision, groups}) {
  const draft = await filmDraft(await session.read(revision));
  if (!draft.film) throw Error("Create a film before checking clearance");
  const {film,scene,assembly}=draft;
  const timeline = (await createProduction(scene)).compile(film.cut);
  const paths = assembly?.paths ?? [{id:null,nodes:Object.fromEntries(scene.nodes.map(n=>[n.id,n.id]))}];
  const source = new Map();
  // Resolve the same protected surfaces on every copy, including across actors.
  const resolve = ids => paths.flatMap(actor => ids.map(part=>{
    if (!Object.hasOwn(actor.nodes,part)) throw Error("Unknown source part: " + part);
    const node = actor.nodes[part];
    source.set(node,{actor:actor.id,part});
    return node;
  }));
  const expanded = groups.map(({a,b})=>({a:resolve(a), b:resolve(b)}));
  const scan = inspectClearance(scene,timeline,expanded);
  return {revision:draft.revision, production:hash(JSON.stringify(film)), scene:draft.digest,
    groups, actors:paths.map(p=>p.id), frames:scan.frames,
    contacts:scan.contacts.map(({a,b,...hit})=>({...hit,a:source.get(a),b:source.get(b)}))};
}
