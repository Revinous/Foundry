// A kinetic specimen in vitreous enamel and brass. The edges, wires and
// cabochons ride on the same editable bicubic panels at any camber.
export function vesper({ camber = 9, lift = 43 } = {}) {
  const parts = [],
    joints = [];
  const materials = {
    midnight: ["#0e1831", 0.32, 0.34],
    sapphire: ["#024fb6", 0.39, 0.24, [], { clearcoat: 0.6, clearcoatRoughness: 0.3 }],
    surf: ["#13b6cd", 0.34, 0.26, [], { clearcoat: 0.5, clearcoatRoughness: 0.33 }],
    brass: ["#e9ac59", 0.8, 0.33],
    milk: ["#ffe9bb", 0.22, 0.28],
    ember: ["#fb693e", 0.18, 0.28],
    jade: ["#007069", 0.48, 0.22],
  };
  const put = (name, finish, shape, bind) => parts.push([name, finish, shape, ...(bind ? [bind] : [])]);
  const egg = (p, r, q = [0, 0, 0]) => ["ellipsoid", p, r, q];
  const wire = (knots) => ["tube", knots];
  const range = (n) => Array.from({ length: n }, (_, i) => i);
  const blend = (t) => [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
  const round = (x) => Math.round(10000 * x) / 10000;
  const nets = [
    [
      [4, 0, 16, 1],
      [20, -7, 49, 12],
      [48, -13, 58, -4],
      [60, 17, 53, 1],
    ],
    [
      [4, -11, 0, 0],
      [12, -38, -4, 5],
      [40, -49, -12, 3],
      [48, -20, 4, -2],
    ],
  ];
  for (const side of [-1, 1]) {
    const hand = side > 0 ? "right" : "left";
    const bind = hand + "Pin",
      k = side > 0 ? 1 : 0.965;
    joints.push([
      bind,
      [3 * side, 55, 0],
      [0, -side, 0],
      6,
      {
        kind: "hinge",
        easing: "smootherstep",
        keys: [
          [0, 0],
          [0.19, lift * k],
          [0.34, -5],
          [0.44, 10],
          [0.57, 0],
          [0.74, lift * 0.84 * k],
          [0.94, 0],
          [1, 0],
        ],
      },
    ]);
    for (const lobe of [0, 1]) {
      const tag = hand + (lobe ? "Lower" : "Upper");
      const attach = (id, finish, shape) => put(tag + id, finish, shape, bind);
      const net = range(4).map((j) =>
        nets[lobe].map(([x, low, high, z], i) => {
          const mid = i === 1 || i === 2;
          return [
            (x + (i === 3 ? (lobe ? [0, 1.5, 4, -4] : [0, 3, 7, -2])[j] : 0)) * side,
            55 + low + ((high - low) * j) / 3,
            (lobe ? -3 : 0) + camber * (z / 12 + (j === 1 || j === 2 ? 0.44 : 0)) * (mid ? 1 : 0.5),
          ].map(round);
        }),
      );
      const pos = (u, v, h = 0) =>
        range(3).map((d) =>
          round(
            net.reduce(
              (sum, row, j) => sum + row.reduce((a, p, i) => a + p[d] * blend(u)[i], 0) * blend(v)[j],
              0,
            ) + (d === 2 ? h : 0),
          ),
        );
      attach("Shell", lobe ? "sapphire" : "surf", ["patch", net, [26, 20], 0.8]);
      const arc = (id, mat, path, r, h) =>
        attach(
          id,
          mat,
          wire(
            range(9).map((i) => [...pos(...path(i / 8), h), round(typeof r === "number" ? r : r(i / 8))]),
          ),
        );
      for (const i of [0, 1]) {
        arc("Lip" + i, "midnight", (t) => [t, i], 0.95, 0);
        arc("Gold" + i, "brass", (t) => [t, i], 0.25, 0.9);
      }
      arc("Edge", "midnight", (t) => [1, t], 2.1, 0);
      arc("EdgeInlay", "brass", (t) => [1, t], 0.26, 2);
      arc(
        "Border",
        "midnight",
        (t) => [0.85 - 0.045 * Math.sin(t * Math.PI), t],
        (t) => 2 + Math.sin(t * Math.PI) * 1.4,
        0.32,
      );
      arc("Inner", "brass", (t) => [0.76 - 0.04 * Math.sin(t * Math.PI), t], 0.35, 0.6);
      const n = lobe ? 5 : 7;
      for (let i = 1; i < n; i++) {
        const f = i / n;
        const path = (t) => [t, 0.45 * (1 - t) ** 2 + 2 * t * (1 - t) * (f - 0.19) + t * t * f];
        arc("Vein" + i, "midnight", path, (t) => 1.1 - t * 0.67, 0.32);
        arc("Filament" + i, "brass", path, (t) => 0.32 - t * 0.19, 0.73);
      }
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const u = 0.85 - 0.045 * Math.sin(t * Math.PI);
        const color = i === 1 || i === n - 2 ? "ember" : "milk";
        const v = pos(u, t, 2.5);
        attach("Stone" + i, color, egg(v, [1.24, 1.8, 1.37]));
        attach("Pearl" + i, "milk", egg(pos(0.97, t, 1.5), [0.62, 0.78, 0.62]));
        const ray = range(5).map((j) => {
          const x = 0.22 + j * 0.125;
          return [
            ...pos(x, 0.45 * (1 - x) ** 2 + 2 * x * (1 - x) * (t - 0.19) + x * x * t, 0.42),
            [0.1, 0.64, 1.05, 0.92, 0.16][j],
          ];
        });
        attach("Ray" + i, lobe ? "surf" : "sapphire", wire(ray));
      }
    }
    put(hand + "Pivot", "brass", ["cylinder", [side * 3, 42, 0], [side * 3, 59, 0], 1.65, 0.22]);
    put(hand + "Eye", "midnight", egg([side * 2.5, 65, 2.2], [1.55, 2, 1.4]));
    put(hand + "Glint", "milk", egg([side * 2.35, 65.8, 3.45], [0.33, 0.34, 0.28]));
    put(
      hand + "Antenna",
      "brass",
      wire([
        [side * 1.6, 66, 1.8, 0.45],
        [side * 4, 74, 3, 0.35],
        [side * 9.5, 78, 4, 0.28],
        [side * 15, 80, 5, 0.22],
      ]),
    );
    put(hand + "Tip", "ember", egg([side * 15, 80, 5], [1.5, 0.75, 0.8], [0, 0, side * 22]));
  }
  put("Thorax", "midnight", egg([0, 54, 1], [4.8, 8, 4.4]));
  put("Head", "jade", egg([0, 64, 1], [3.8, 4.1, 3.3]));
  put("Collar", "brass", egg([0, 60, 1], [4.2, 1.5, 4]));
  put("Enamel", "sapphire", egg([0, 54, 4.4], [2.6, 5.2, 1.6]));
  for (let i = 0; i < 8; i++) {
    const r = 3.45 - 0.26 * i;
    put("Scale" + i, i % 2 ? "midnight" : "jade", egg([0, 46 - 3.1 * i, 0.3], [r, 2.7, r]));
    put("Trim" + i, "brass", egg([0, 44.4 - 3.1 * i, 0.3], [r - 0.08, 0.74, r - 0.08]));
  }
  return { version: 1, materials, parts, joints };
}
