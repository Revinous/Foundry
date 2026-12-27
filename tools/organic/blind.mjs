import { randomInt, randomUUID } from "node:crypto";
import { join } from "node:path";
import { bytes, check, digest, text } from "./evidence.mjs";

export const criteria = ["intent","structure","surfaces","light","cohesion","action","continuity","realism"];
const passed = result => ["pass","optional"].includes(result.verdict);

export function blindSlate(takes) {
  check(new Set(takes.map(t=>t.movie)).size===takes.length,"Identical movies cannot form a blind trial");
  const slate = takes.map(t=>({token:randomUUID(),take:t.id}));
  for (let n=slate.length-1; n>0; n--) {
    const j = randomInt(n+1);
    [slate[n],slate[j]]=[slate[j],slate[n]];
  }
  return slate;
}

function requireItems(result,slate) {
  check(Array.isArray(result) && result.length===slate.length &&
    slate.every(item=>result.filter(r=>r.token===item.token).length===1),"Missing or duplicate blind decision");
}
const actualFrame = (frame,take) => Number.isInteger(frame) && frame >= take.start && frame < take.stop;

// Only the host sees the role-to-token mapping. Media stays in memory.
export async function showMovies(slate,entries) {
  const items = [];
  for(const {token,take} of slate) {
    const {proof,paths} = entries.find(x=>x.proof.id===take);
    items.push({token,bytes:await bytes(join(paths.video,"film.mp4"),proof.movie)});
  }
  return items;
}

export function playback(response,slate,takes) {
  requireItems(response,slate);
  return slate.map(({token,take})=>{
    const item=response.find(i=>i.token===token), proof=takes.find(t=>t.id===take);
    check(item.fullSpeed===true && actualFrame(item.frame,proof) && text(item.motion),
      "Inspect normal speed playback first");
    return {token,frame:item.frame,motion:item.motion};
  });
}

export async function details(observations,slate,entries,frames) {
  const items=[];
  for (const {token,take} of slate) {
    const {proof,paths}=entries.find(x=>x.proof.id===take);
    const images=[];
    const selected=[...new Set([...frames,observations.find(o=>o.token===token).frame])];
    for (const frame of selected) {
      const name=String(frame).padStart(6,"0")+".png";
      images.push({frame,bytes:await bytes(join(paths.frames,name),proof.images[frame-proof.start])});
    }
    items.push({token,images});
  }
  return items;
}

export function judge({response,slate,takes,reviewer,plan,defect,observations,technical}) {
  requireItems(response,slate);
  const judgments = takes.map(take=>{
    const {token}=slate.find(x=>x.take===take.id);
    const item=response.find(i=>i.token===token);
    const seen=observations.find(x=>x.token===token);
    check(Number.isFinite(item.score) && item.score>=0 && item.score<=100 &&
          Array.isArray(item.answers) && item.answers.length===criteria.length,"Incomplete review");
    const answers=criteria.map(criterion=>{
      const answer=item.answers.find(a=>a.criterion===criterion);
      check(answer && ["pass","optional","unobserved","block"].includes(answer.verdict) &&
        ["high","low","medium"].includes(answer.confidence) && text(answer.observation) &&
        actualFrame(answer.frame,take) && (passed(answer)||text(answer.remedy)),
        "Missing time-coded observation or remedy for "+criterion);
      const {verdict,confidence,observation,frame,remedy}=answer;
      return {criterion,verdict,confidence,observation,frame,remedy,
        png:take.images[frame-take.start]};
    });
    return {take:take.id,score:item.score,answers,seen};
  });
  const [base,after,negative]=judgments;
  const blockers=[];
  const seed=negative.answers.find(a=>a.criterion===plan.negative.criterion);
  if (seed.verdict !== "block" || seed.frame<plan.negative.first || seed.frame>plan.negative.last ||
      seed.confidence==="low") blockers.push("Seeded defect missed");
  if (technical.take!==after.take || !digest(technical.receipt) ||
      !plan.checks.every(k=>Object.hasOwn(technical.checks,k) && technical.checks[k]===true))
    blockers.push("Technical proof incomplete");
  const unresolved = judgments.some(j=>j.answers.some(a=>a.confidence==="low"||a.verdict==="unobserved"));
  if (unresolved) blockers.push("Request another angle or adjudication");
  const before=base.answers.find(a=>a.criterion===defect.criterion);
  if (before.verdict!=="block" || before.frame<defect.first || before.frame>defect.last)
    blockers.push("Original defect not independently confirmed");
  for (const a of after.answers) if (!passed(a)) blockers.push("Unresolved "+a.criterion);
  if (after.score<base.score) blockers.push("Score regressed");
  if (after.score<plan.target) blockers.push("Below agreed target");
  const decision=blockers.length?"retain previous":"keep";
  return {reviewer,judgments,technical,blockers,decision,accepted:decision==="keep",
    band:decision==="keep"?(after.score>=85?"exceptional":"professional"):null};
}
