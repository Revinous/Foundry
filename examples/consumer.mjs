// Standalone client exercising the contract proposed for Syncore.
import assert from "node:assert/strict";
import { applyEdits, compileSampler, parseScene, sceneDigest, serializeScene } from "@revinous/foundry";
import { balance, finishEdit } from "./balance.mjs";

const source = balance();
const base = await sceneDigest(source);
const proposal = await applyEdits(source, finishEdit(source, base, [.07,.48,.35]));
// A production host commits only if its stored revision still matches.
const reopened = parseScene(serializeScene(proposal.scene));
assert.equal(await sceneDigest(reopened), proposal.digest);
const sample = compileSampler(reopened, "rock");
const y = (pose, id) => pose.nodes.find(n => n.id === id).worldMatrix[13];
const low = sample(1500), high = sample(4500);
assert.equal(y(low, "base"), y(high, "base"));
assert.ok(y(high, "weight") - y(low, "weight") > .06);
console.log(JSON.stringify({
  parent: proposal.parent, digest: proposal.digest,
  material: reopened.materials.find(m => m.id === "copper"),
  travelMetres: y(high, "weight") - y(low, "weight"),
  supportMetres: y(low, "base"),
}, null, 2));
