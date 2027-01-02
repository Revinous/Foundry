import {test} from "node:test";
import assert from "node:assert/strict";
import {sculptBust} from "../examples/human-geometry.mjs";

test("Human Studio keeps finite, bounded vertex data and stable topology at both extremes", () => {
  const reference = sculptBust();
  const count = reference.positions.length / 3;
  assert.ok(count > 0 && count < 100_000);
  assert.equal(reference.indices.length % 3, 0);
  assert.ok(reference.indices.every(i => Number.isInteger(i) && i >= 0 && i < count));
  for (const n of [-1, 1]) {
    const model = sculptBust({jaw:n, cheeks:n, smile:n, bridge:n});
    assert.deepEqual(model.indices, reference.indices);
    assert.equal(model.positions.length, count*3);
    assert.equal(model.colors.length, count*3);
    assert.ok(model.colors.every(c => c >= 0 && c <= 1));
    assert.ok(model.positions.every((p, i) => Math.abs(p) < (i%3 === 1 ? 1.9 : 1.4)));
  }
});

test("Human Studio changes jaw width head-on and sculpts each facial feature in profile", () => {
  const neutral = sculptBust().positions;
  // Inspect displacement projected along the image horizontal at 0 and 90 degrees.
  for (const [name, x, y, angle, minimum] of [
    ["jaw", .52, -.70, 0, .06],
    ["cheeks", .44, -.14, Math.PI/2, .055],
    ["bridge", 0, -.25, Math.PI/2, .08],
    ["smile", .22, -.55, Math.PI/2, .03]
  ]) {
    const moved = sculptBust({[name]:1}).positions;
    let largest = 0;
    for (let i = 0; i < neutral.length; i += 3) {
      if (Math.abs(neutral[i] - x) > .04 || Math.abs(neutral[i+1] - y) > .04 || neutral[i+2] < 0) continue;
      const dx = moved[i] - neutral[i], dz = moved[i+2] - neutral[i+2];
      largest = Math.max(largest, Math.abs(dx*Math.cos(angle) + dz*Math.sin(angle)));
    }
    assert.ok(largest > minimum, name);
  }
});

test("Human Studio rejects unbounded anatomy values before building a loft", () => {
  for (const key of ["jaw", "cheeks", "bridge", "smile"]) {
    for (const value of [NaN, Infinity, -1.01, 1.01, "1"]) {
      assert.throws(() => sculptBust({[key]:value}), RangeError);
    }
  }
});
