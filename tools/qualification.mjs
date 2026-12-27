// Release projection only. Workshop availability is not an autonomy claim.
// A consumer must first verify original receipts, not accept agent-supplied reports.
import { discover } from "./workshop/catalog.mjs";
import { workshop } from "./workshop/actions.mjs";

export const mandatory = Object.freeze([
  "implementation", "discovery", "execution", "verification", "generalization",
]);

export function integrationStatus(verified = {}) {
  const outstanding = mandatory.filter((k) => !Object.hasOwn(verified,k) || verified[k] !== true);
  return { fully_integrated: outstanding.length === 0, outstanding };
}

export function workshopInventory() {
  const unavailable = () => { throw Error("Inventory only"); };
  const renderer = { preview: unavailable, trace: unavailable, movie: unavailable, dailies: unavailable };
  const { tools } = workshop({ canEdit: true }, renderer, ["film","preview","trace"], {videoPixels:1});
  return [
    ...tools.map(({name}) => "workshop." + name),
    ...discover("*").map(({name}) => "model." + name),
  ].sort();
}

export async function releaseScope() {
  // Additional operations default to open on first discovery. No private
  // study data is shipped with the public source or used to certify a release.
  const { openOrganicWorkshop } = await import("./workshop/organic.mjs");
  const { resolveReferences,releaseReferences } = await import("./organic/review.mjs");
  const context = {scope:"release-inventory",brief:"Inspect supported operations."};
  const references = await resolveReferences(context);
  let host;
  try {
    host = openOrganicWorkshop({...context,database:":memory:",references,allowModeling:true});
    const {builders}=await host.call("discover",{});
    const available=builders.flatMap(b=>Object.keys(b.params).map(k=>b.id+"."+k));
    const scoped=["capture.skinResponse","capture.lidContact","capture.skinRepair"];
    const inventory=[...new Set([...workshopInventory(),...available,...scoped])].sort();
    return {required:mandatory,unqualifiedByDefault:inventory};
  } finally {
    host?.close();
    releaseReferences(references);
  }
}
