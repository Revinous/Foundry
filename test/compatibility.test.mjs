import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { openArchive, importGLB, parseScene, sceneDigest, samplePose, serializeScene } from "@revinous/foundry";

// Fixed output of Phase C. Never regenerate with the implementation being tested.
const fixture = new URL("fixtures/archive-833e954.json", import.meta.url);
const { manifest, snapshot, glb } = JSON.parse(await readFile(fixture, "utf8"));
const original = Buffer.from(snapshot);
const bytes = Buffer.from(glb, "base64");

test("Phase C archive, JSON and GLB retain the same animated component", async () => {
  const archive = await openArchive({ manifest, snapshot, original, glb: bytes });
  assert.equal(serializeScene(archive.scene), snapshot);
  assert.equal(await sceneDigest(parseScene(snapshot)), manifest.snapshot);
  const reopened = importGLB(bytes).scene;
  assert.equal(serializeScene(reopened), snapshot);
  assert.equal(reopened.nodes[1].materialId, "copper");
  assert.equal(samplePose(reopened, "slide", 500).nodes[1].worldMatrix[12], .5);
});

test("unknown schema and changed derivatives fail without migrating the original", async () => {
  assert.throws(() => parseScene(JSON.stringify({ ...JSON.parse(snapshot), version: 2 })));
  const damaged = Buffer.from(bytes);
  damaged[damaged.length - 1] ^= 1;
  await assert.rejects(openArchive({ manifest, snapshot, original, glb: damaged }), /mismatch/);
  await assert.rejects(openArchive({ manifest: { ...manifest, format: "foundry-archive-2" },
    snapshot, original, glb: bytes }), /mismatch/);
  assert.equal(original.toString(), snapshot);
  assert.equal(bytes.toString("base64"), glb);
});
