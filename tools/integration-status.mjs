// This projection also serves the offline progress tracker before a build.
const digest = s => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
const text = s => typeof s === "string" && s.trim().length > 0;

export const mandatory = Object.freeze([
  "implementation", "discovery", "understanding", "execution",
  "observation", "refinement", "persistence",
]);

// Keep independent preference and cross-subject generalization from the original
// release gate. No concatenating a near miss with evidence from an unrelated run.
function inspectRun({implementation:i, discovery:d, understanding:u, execution:e,
  observation:o, refinement:r, persistence:p}) {
  const checks = {
    implementation: digest(i?.source) && i.source === i.rebuilt && i.source === i.implementation,
    discovery: d?.unaided === true && digest(d.catalog) && digest(d.selection),
    understanding: digest(u?.selection) && u.selection === d?.selection &&
      text(u.rationale) && text(u.limitations),
    execution: e?.isolated === true && digest(e.grant) && digest(e.selection) &&
      e.selection === d?.selection && digest(e.before) && digest(e.after) && e.before !== e.after,
    observation: digest(o?.render) && digest(o.inspection) && digest(o.after) && o.after === e?.after &&
      new Set([o.render,o.after,e.before,o.inspection]).size === 4,
    refinement: r?.independent === true && r.verdict === "improved" && digest(r.review) &&
      digest(r.before) && r.before === e?.before && digest(r.after) && r.after === e?.after &&
      r.retained === r.after && digest(r.render) && r.render === o?.render &&
      ![r.before,r.after,r.render,o.inspection].includes(r.review),
    persistence: digest(p?.after) && p.after === r?.retained && p.after === p.reopened &&
      p.after === p.restart && p.after === p.handoff && p.duplicateCalls === 0,
  };
  return mandatory.filter(stage => !checks[stage]);
}

function blocked() {
  return {fully_integrated:false, outstanding:[...mandatory], generalized:false, qualifyingRuns:0};
}

// resolve(id) is a synchronous host trust boundary. It must verify the original
// bytes, lineage, scope and provenance before returning a normalized fact.
// A rejected/ambiguous receipt invalidates the submission, not the saved work.
export function integrationStatus(binding, receipts, resolve) {
  if (!text(binding?.capability) || !digest(binding.implementation) || !text(binding.model) ||
      !Array.isArray(receipts) || !receipts.length || typeof resolve !== "function" ||
      new Set(receipts).size !== receipts.length) return blocked();
  const runs = new Map();
  for (const id of receipts) {
    if (!digest(id)) return blocked();
    let fact;
    try { fact = structuredClone(resolve(id)); } catch { return blocked(); }
    if (fact?.receipt !== id || !mandatory.includes(fact.stage) || !text(fact.run) || !text(fact.subject) ||
        fact.run !== fact.run.trim() || fact.subject !== fact.subject.trim() ||
        fact.capability !== binding.capability || fact.implementation !== binding.implementation ||
        fact.model !== binding.model) return blocked();
    const run = runs.get(fact.run) ?? {subject:fact.subject};
    if (run.subject !== fact.subject || Object.hasOwn(run,fact.stage)) return blocked();
    run[fact.stage] = fact;
    runs.set(fact.run,run);
  }
  const subjects = new Set(), evidence = new Set();
  let outstanding = [...mandatory], qualifyingRuns = 0;
  for (const run of runs.values()) {
    const missing = inspectRun(run);
    if (missing.length < outstanding.length) outstanding = missing;
    if (missing.length) continue;
    for (const hash of [run.execution.after,run.observation.render,run.observation.inspection,
      run.discovery.selection,run.refinement.review]) {
      if (evidence.has(hash)) return blocked();
      evidence.add(hash);
    }
    subjects.add(run.subject);
    qualifyingRuns++;
  }
  const generalized = subjects.size >= 2;
  return {fully_integrated:generalized && !outstanding.length, outstanding, generalized, qualifyingRuns};
}
