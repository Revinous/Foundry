import test from "node:test";
import assert from "node:assert/strict";
import { compileStudio, studioGuide } from "@revinous/foundry/studio";
import { inspectMotion, compileSampler, exportGLB, importGLB } from "@revinous/foundry";
import { verify } from "../tools/verify.mjs";

const rotor = (keys, easing = "linear", kind = "rotor") =>
  compileStudio({
    version: 1,
    materials: { steel: ["#c0c0c0", 0.8, 0.4] },
    parts: [["arm", "steel", ["box", [10, 0, 0], [20, 3, 2]], "pivot"]],
    joints: [["pivot", [0, 0, 0], [0, 0, 1], 24, { kind, easing, keys }]],
  });
test("a continuous rotor keeps its signed travel across the loop and GLB reimport", async () => {
  assert.match(studioGuide, /"rotor"/);
  for (const angle of [360, -360, 720, -720]) {
    const keys =
      Math.abs(angle) === 360
        ? [
            [0, 0],
            [1, angle],
          ]
        : [
            [0, 0],
            [0.5, angle / 2],
            [1, angle],
          ];
    const s = rotor(keys),
      clip = s.clips[0],
      at = compileSampler(s, clip.id);
    const [range] = inspectMotion(s, clip.id).ranges;
    assert.equal(range.unit, "rad");
    assert(Math.abs(range.high.value - range.low.value - (Math.abs(angle) * Math.PI) / 180) < 1e-8);
    let travel = 0,
      prev = 0;
    for (let i = 1; i <= 96; i++) {
      const { worldMatrix: m } = at(i * 250).nodes.find((n) => n.id === "pivot");
      const q = Math.atan2(m[1], m[0]),
        d = Math.atan2(Math.sin(q - prev), Math.cos(q - prev));
      assert(Math.sign(d) === Math.sign(angle));
      travel += d;
      prev = q;
    }
    assert(Math.abs(travel - (angle * Math.PI) / 180) < 1e-8);
    const out = importGLB(exportGLB(s).bytes).scene;
    assert.deepEqual(out.clips[0].motion, clip.motion);
    await verify(s);
  }
});
test("rotors support dwell and easing without allowing reversals, incomplete arcs or invalid timing", async () => {
  await verify(
    rotor(
      [
        [0, 0],
        [0.2, 0],
        [0.8, -360],
        [1, -360],
      ],
      "smootherstep",
    ),
  );
  for (const keys of [
    [
      [0, 0],
      [1, 180],
    ],
    [
      [0, 0],
      [1, 720],
    ],
    [
      [0, 0],
      [0.4, 135],
      [0.6, 120],
      [1, 360],
    ],
    [
      [0, 0],
      [0.5, 180],
      [0.5, 360],
    ],
    [
      [0, 0],
      [1, 0],
    ],
  ])
    assert.throws(() => rotor(keys));
  assert.throws(() =>
    rotor(
      [
        [0, 0],
        [1, 360],
      ],
      "linear",
      "hinge",
    ),
  );
});
