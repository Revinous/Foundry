import assert from "node:assert/strict";
import test from "node:test";
import { compileSampler, samplePose } from "../dist/index.js";

function node(id, parentId, overrides = {}) {
  return {
    id,
    parentId,
    transform: {
      translation: [0, 0, 0],
      scale: [1, 1, 1],
      rotation: [0, 0, 0, 1],
      pivot: [0, 0, 0],
      ...overrides,
    },
  };
}

function scene(tracks = [], loop = false) {
  return {
    version: 1, units: "m", up: "Y", meshes: [], materials: [],
    nodes: [
      node("tip", "arm", { translation: [2, 0, 0] }),
      node("base", null, { translation: [3, 4, 0] }),
      node("arm", "base", { pivot: [1, 0, 0] }),
    ],
    clips: tracks.length ? [{ id: "swing", durationMs: 1000, loop, tracks }] : [],
  };
}

function channel(channel, entries, interpolation = "linear") {
  return {
    nodeId: "arm", channel, interpolation,
    keys: entries.map(([timeMs, value]) => ({ timeMs, value })),
  };
}

function close(actual, expected) {
  assert.equal(actual.length, expected.length);
  for (const [i, v] of expected.entries()) {
    assert.ok(Math.abs(actual[i] - v) < 1e-10, `expected ${expected}, got ${actual}`);
  }
}

const position = (n) => n.worldMatrix.slice(12, 15);
const zRotation = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];

test("rest pose follows ancestors even when the first node is a grandchild", () => {
  const rest = samplePose(scene(), null, 125);
  assert.equal(rest.timeMs, 0);
  assert.deepEqual(rest.nodes.map((n) => n.id), ["tip", "base", "arm"]);
  close(position(rest.nodes[0]), [5, 4, 0]);
  close(position(rest.nodes[1]), [3, 4, 0]);
  close(position(rest.nodes[2]), [3, 4, 0]);
});

test("animated arm scales and rotates around its pivot without moving its base", () => {
  const s = scene([
    channel("rotation", [[0, zRotation(0)], [1000, zRotation(Math.PI)]]),
    channel("scale", [[0, [1, 1, 1]], [1000, [3, 1, 1]]]),
  ]);
  const pose = samplePose(s, "swing", 500);
  close(position(pose.nodes[0]), [4, 6, 0]);
  close(position(pose.nodes[1]), [3, 4, 0]);
  close(position(pose.nodes[2]), [4, 2, 0]);
  close(pose.nodes[2].local.rotation, zRotation(Math.PI / 2));
  close(pose.nodes[2].local.scale, [2, 1, 1]);
});

test("rotation uses constant angular velocity across the shorter arc", () => {
  const s = scene([channel("rotation", [
    [0, zRotation(0)], [1000, zRotation(3 * Math.PI / 2)],
  ])]);
  const pose = samplePose(s, "swing", 250);
  close(pose.nodes[2].local.rotation, zRotation(-Math.PI / 8));
});

test("opposite quaternion signs hold the same orientation instead of degenerating", () => {
  const s = scene([channel("rotation", [
    [0, [0, 0, 0, 1]], [1000, [0, 0, 0, -1]],
  ])]);
  const at = compileSampler(s, "swing");
  close(at(500).nodes[2].local.rotation, [0, 0, 0, 1]);
  close(position(at(1000).nodes[0]), [5, 4, 0]);
});

test("step stays on the earlier key until the exact next key and clamps outside the clip", () => {
  const at = compileSampler(scene([channel("translation", [
    [100, [1, 0, 0]], [500, [2, 0, 0]], [750, [3, 0, 0]],
  ], "step")]), "swing");
  assert.equal(at(-99).timeMs, 0);
  assert.equal(at(2000).timeMs, 1000);
  for (const [ms, x] of [[0, 1], [499.9, 1], [500, 2], [750, 3], [1200, 3]]) {
    close(at(ms).nodes[2].local.translation, [x, 0, 0]);
  }
});

test("loop wraps in either direction and samples independently of call order", () => {
  const s = scene([channel("translation", [[0, [0, 0, 0]], [1000, [4, 0, 0]]])], true);
  const at = compileSampler(s, "swing");
  assert.deepEqual(at(-1250), at(750));
  assert.deepEqual(at(0), at(1000));
  assert.deepEqual(at(-1000), at(0));
  assert.deepEqual(at(2250), samplePose(s, "swing", 250));
  close(position(at(2250).nodes[0]), [6, 4, 0]);
  close(position(at(-250).nodes[0]), [8, 4, 0]);
});

test("edits to the input or to a previous pose cannot change the compiled sampler", () => {
  const s = scene([channel("translation", [[0, [2, 0, 0]], [1000, [1, 0, 0]]])]);
  const original = structuredClone(s);
  const at = compileSampler(s, "swing");
  const frame = at(0);
  const expected = structuredClone(frame);
  frame.nodes[0].worldMatrix[12] = 50;
  frame.nodes[1].local.translation[0] = 12;
  frame.nodes[2].local.translation[0] = 13;
  frame.nodes[2].local.pivot[0] = 19;
  assert.deepEqual(s, original);
  s.clips[0].tracks[0].keys[0].value[0] = 5;
  s.nodes[0].transform.translation[0] = 100;
  s.nodes.reverse();
  assert.deepEqual(at(0), expected);
  assert.notDeepEqual(samplePose(s, "swing", 0), expected);
});

test("rejects missing clips, malformed tracks and nonfinite time including at rest", () => {
  assert.throws(() => compileSampler(scene(), "absent"), RangeError);
  const bad = scene([channel("translation", [[0, [0, 0, 0]], [0, [1, 0, 0]]])]);
  assert.throws(() => compileSampler(bad, "swing"));
  const at = compileSampler(scene(), null);
  for (const time of [NaN, Infinity, -Infinity]) assert.throws(() => at(time), RangeError);
});
