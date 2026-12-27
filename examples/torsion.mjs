// A parametric desktop kinetic study. Only data crosses the artist boundary.
import { Session } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";
import { createRenderer } from "../tools/workshop/render.mjs";
import { exportDraft } from "../tools/workshop/export.mjs";
import { writeFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { strict as assert } from "node:assert";

const v = (name) => ({ $var: name });
const op = (...args) => ({ $op: args });
const id = (name) => ({ $id: [name, v("i")] });
const center = [0, 0, 0],
  up = [0, 1, 0];
const y = op("+", 24, op("*", v("i"), 5));
const angle = op("*", op("-", v("i"), 10), v("twist"));
const length = op("+", 26, op("*", 18, op("sin", op("rad", op("*", 9, v("i"))))));
const ring = (key, finish, profile) => [key, finish, ["revolve", center, profile, 80]];
const spin = (shape, extra = []) => ["stack", shape, [...extra, ["rotate", angle, center, up]]];
const program = {
  version: 1,
  params: { twist: 5 },
  materials: {
    basalt: ["#171c2d", 0.33, 0.32],
    bronze: ["#dda765", 0.83, 0.28],
    amber: ["#ff7439", 0.26, 0.23, [], { clearcoat: 0.7 }],
    porcelain: ["#fff4db", 0.13, 0.19, [], { clearcoat: 0.78 }],
    iris: ["#385ec3", 0.24, 0.21, [], { clearcoat: 0.8 }],
    jade: ["#008589", 0.32, 0.23, [], { clearcoat: 0.6 }],
  },
  joints: [
    [
      "drive",
      center,
      up,
      18,
      {
        kind: "rotor",
        easing: "linear",
        keys: [
          [0, 0],
          [1, 360],
        ],
      },
    ],
  ],
  parts: [
    ring("foot", "basalt", [
      [0, 0],
      [28, 0],
      [30, 2],
      [30, 7],
      [28, 9],
      [23, 9],
      [22, 10],
      [0, 10],
    ]),
    ring("rim", "bronze", [
      [29, 3],
      [30.3, 3],
      [30.3, 4.3],
      [29, 4.3],
    ]),
    ring("plinth", "jade", [
      [0, 10],
      [22, 10],
      [20, 14],
      [16, 16],
      [0, 16],
    ]),
    ring("axis", "bronze", [
      [0, 16],
      [16, 16],
      [16, 17.5],
      [11, 18],
      [6, 20],
      [4, 22],
      [4, 127],
      [6, 129],
      [5, 130],
      [0, 130],
    ]),
    ["cap", "amber", ["ellipsoid", [0, 132, 0], [4.5, 4.5, 4.5]]],
    {
      repeat: 21,
      index: "i",
      parts: [
        [
          id("blade-"),
          { $pick: [op("floor", op("/", v("i"), 7)), "iris", "jade", "porcelain"] },
          spin(["box", [0, y, 0], [op("*", 2, length), 3.4, 10], 1.5]),
          "drive",
        ],
        [
          id("tip-"),
          "bronze",
          spin(["cylinder", [op("-", length, 2), y, 0], [length, y, 0], 2, 0.3]),
          "drive",
        ],
        [id("counter-"), "amber", spin(["ellipsoid", [op("*", -1, length), y, 0], [2, 2, 2]]), "drive"],
      ],
    },
    [
      "index",
      "bronze",
      [
        "stack",
        [
          "poly",
          [
            [-4, 9, 26],
            [4, 9, 26],
            [0, 9, 20],
            [0, 11, 24],
          ],
          [
            [0, 2, 1],
            [0, 1, 3],
            [0, 3, 2],
            [1, 2, 3],
          ],
        ],
        [["extrudeFace", 0, 0.5]],
      ],
    ],
  ],
};

if (!process.argv[2]) throw Error("Pass a new destination directory.");
const out = resolve(process.argv[2]);
await mkdir(out);
const db = join(out, "draft.db");
const cache = await mkdtemp(join(tmpdir(), "foundry-torsion-"));
let session = new Session(db, { allowModeling: true });
let renderer;
try {
  let api = workshop(session);
  const initial = await api.call("create", { program, base: 0, request: "start" });
  session.close();
  session = new Session(db, { allowModeling: true });
  api = workshop(session);
  const edited = await api.call("edit", {
    base: 1,
    request: "twist",
    id: "blade-0",
    params: { twist: 14 },
  });
  assert.equal(edited.report.changed.length, 60);
  const glb = await exportDraft(session, 2, join(out, "Torsion.glb"));
  const receipts = { initial, edited, glb };
  if (process.env.FOUNDRY_CUDA_PYTHON) {
    renderer = await createRenderer({
      root: cache,
      tracePython: process.env.FOUNDRY_CUDA_PYTHON,
      cuda: true,
    });
    api = workshop(session, renderer, ["trace"]);
    for (const revision of [1, 2]) {
      const { receipt, png } = await api.call("trace", {
        device: "cuda",
        size: 480,
        samples: 96,
        denoise: true,
        revision,
        light: -40,
      });
      assert.equal(receipt.scene, revision === 1 ? initial.scene : edited.scene);
      if (revision === 2) assert.equal(receipt.glb, glb.sha256);
      await writeFile(join(out, "view-" + revision + ".png"), png, { flag: "wx" });
      receipts["view" + revision] = receipt;
    }
  }
  await writeFile(join(out, "program.json"), JSON.stringify(program, null, 2), { flag: "wx" });
  await writeFile(join(out, "receipts.json"), JSON.stringify(receipts, null, 2), { flag: "wx" });
  console.log(glb.sha256);
} finally {
  await renderer?.close();
  session.close();
  await rm(cache, { recursive: true, force: true });
}
