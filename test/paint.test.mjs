import test from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { importGLB, exportGLB } from "@revinous/foundry";
import { compileStudio, paintTile } from "@revinous/foundry/studio";
import { verify } from "../tools/verify.mjs";
const mark = ["#ff0000", 0.15, 1, [[0.25, 0.75]]];
const design = (axis, ...strokes) => ({
  version: 1,
  materials: {
    ink: ["#123456", 0, 0.4, [], { paint: [axis, ...strokes] }],
  },
  parts: [["tile", "ink", ["box", [0, 0, 0], [20, 12, 8], 0]]],
  joints: [],
});
function pixels(bytes) {
  const png = Buffer.from(bytes);
  assert.equal(png.readUInt32BE(16), 256);
  assert.equal(png.readUInt32BE(20), 512);
  const raw = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
  return (x, y) => raw.subarray(769 * y + 3 * x + 1, 769 * y + 3 * x + 4).toString("hex");
}
test("a local stroke lands on the chosen side and preserves the unpainted faces through GLB", async () => {
  const model = compileStudio(design("+z", mark));
  const t = model.materials[0].baseColorPng;
  const get = pixels(t);
  assert.equal(get(66, 66), "ff0000");
  assert.equal(get(190, 190), "123456");
  assert.equal(get(66, 322), "123456");
  const encoded = exportGLB(model).bytes;
  const imported = importGLB(encoded).scene;
  assert.deepEqual(imported.materials[0].baseColorPng, t);
  assert.deepEqual(imported.meshes[0].uv, model.meshes[0].uv.map(Math.fround));
  await verify(model);
});
test("all six projection directions isolate matching triangles and orient the visible mark", () => {
  for (const [index, key] of ["+x", "-x", "+y", "-y", "+z", "-z"].entries()) {
    const { indices, positions: p, uv } = compileStudio(design(key, mark)).meshes[0];
    const a = Math.floor(index / 2),
      b = (a + 1) % 3,
      c = (a + 2) % 3;
    let painted = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const [r, s, t] = indices.slice(i, i + 3);
      const delta = (id, dim) => p[id * 3 + dim] - p[r * 3 + dim];
      const normal = delta(s, b) * delta(t, c) - delta(s, c) * delta(t, b);
      const match = (index % 2 ? -normal : normal) > 0;
      for (const j of [r, s, t]) {
        assert.equal(uv[2 * j + 1] < 0.5, match);
        if (match) {
          const x = p[j * 3 + (a === 0 ? 2 : 0)],
            y = p[j * 3 + (a === 1 ? 2 : 1)];
          assert.equal(uv[2 * j] > 0.5, (key === "+x" || key === "-z" ? -x : x) > 0);
          assert.equal(
            uv[2 * j + 1] < 0.25,
            (key === "+y" ? -y : y) > 0,
            JSON.stringify([key, y, p.slice(3 * j, 3 * j + 3), uv.slice(2 * j, 2 * j + 2)]),
          );
        }
      }
      if (match) painted++;
    }
    assert.equal(painted, 2);
  }
});
test("one translucent stroke does not build up at joins, while separate layers do", () => {
  const stroke = [
    "#ffffff",
    0.1,
    0.5,
    [
      [0, 0.5],
      [0.5, 0.5],
      [1, 0.5],
    ],
  ];
  const rgb = (...strokes) => pixels(paintTile("#000000", [], 40, undefined, ["+y", ...strokes]));
  assert.equal(rgb(stroke)(128, 128), "808080");
  assert.equal(rgb(stroke, stroke)(128, 128), "c0c0c0");
});
test("malformed or over-budget projected paint cannot silently become a plain material", () => {
  for (const args of [
    ["front", mark],
    ["+z"],
    ["+y", ["#000000", 0, 1, [[0, 1]]]],
    ["+x", ["#000000", 0.3, 0.7, [[0, -1]]]],
    ["-x", ["#000000", 0.15, 1.01, [[0, 0]]]],
    ["+x", ["#000000", 1, 1, Array(100).fill([0.5, 0.5])]],
  ])
    assert.throws(() => compileStudio(design(...args)));
});
test("fine wear uses a pixel budget across strokes and paths with no truncation", async () => {
  const hairline = ["#4080ff", 0.01, 0.5, Array(180).fill([0.1, 0.1])];
  const layers = [...Array(120).fill(hairline), mark];
  const image = pixels(paintTile("#000000", [], 40, undefined, ["+y", ...layers]));
  assert.equal(image(66, 66), "ff0000");
  const scene = compileStudio(design("+y", ...layers));
  await verify(scene);
  const large = ["#000000", 1, 0.5, [[0.5, 0.5]]];
  assert.throws(() => compileStudio(design("+x", ...Array(90).fill(large))), /budget/);
  assert.throws(() => compileStudio(design("+x", ...layers, ["#ffffff", 0.04, 1, [[1.1, 0]]])), /normalized/);
});
