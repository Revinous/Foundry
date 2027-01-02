import test from "node:test";
import assert from "node:assert/strict";
import { defaults, groom, maxFibers, root, segments, windAt } from "../examples/hair-geometry.mjs";

test("Hair Lab repeats the seeded tuft and retains existing guides when density rises", () => {
  const original = groom({ count: 80 });
  assert.deepEqual(groom({ count: 80, seed: defaults.seed }), original);
  assert.notDeepEqual(groom({ count: 80, seed: 438 }).position, original.position);
  const dense = groom({ count: 122 });
  assert.deepEqual(dense.position.subarray(0, original.position.length), original.position);
});

test("Curl and spread reshape the body without moving a single root off the mounting disk", () => {
  const initial = groom();
  for (const edit of [{ curl: 1 }, { spread: 0 }, { spread: 1, curl: 0 }]) {
    const { count, position, bend } = groom(edit);
    assert.notDeepEqual(position, initial.position);
    for (let i = 0; i < count; i++) {
      const v = i * (segments + 1) * 2;
      const p = v * 3;
      assert.deepEqual(position.subarray(p, p + 6), initial.position.subarray(p, p + 6));
      assert.equal(position[p + 1], Math.fround(root.y));
      assert.ok(Math.hypot(position[p] - root.x, position[p + 2]) < root.radius);
      assert.ok(bend.subarray(2 * v, 2 * v + 4).every(x => x === 0));
    }
  }
});

test("Wind deflects free tips over time and zero strength has no residual displacement", () => {
  const { bend } = groom({ count: 1 });
  const tip = ([x, y]) => x * bend.at(-2) + y * bend.at(-1);
  assert.ok(Math.abs(tip(windAt(0, .55)) - tip(windAt(1, .55))) > .01);
  for (const t of [0, 1, 12]) {
    assert.deepEqual(windAt(t, 0), [0, 0]);
    assert.equal(tip(windAt(t, .5)), .5 * tip(windAt(t, 1)));
  }
});

test("The mesh stays finite, indexed and bounded at extreme or malformed settings", () => {
  const { count, position, direction, bend, fiber, index } = groom({ count: 1e10, curl: 2, spread: 120 });
  assert.equal(count, maxFibers);
  assert.equal(position.length, maxFibers * (segments + 1) * 2 * 3);
  assert.equal(index.length, maxFibers * segments * 6);
  assert.ok(index.every(i => i < position.length / 3));
  for (const values of [position, direction, bend, fiber]) assert.ok(values.every(Number.isFinite));
  assert.equal(groom({ count: -1 }).count, 1);
  assert.equal(groom({ count: Infinity, curl: NaN }).count, defaults.count);
});
