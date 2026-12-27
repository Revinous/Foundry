// An editable table orrery. All dimensions are millimetres. No external assets.
export function heliotrope() {
  const zero = [0, 0, 0],
    X = [1, 0, 0],
    Y = [0, 1, 0],
    Z = [0, 0, 1],
    sun = [0, 93, 0];
  const parts = [];
  const put = (name, finish, shape, joint) => parts.push([name, finish, shape, ...(joint ? [joint] : [])]);
  const stack = (shape, ...ops) => ["stack", shape, ops];
  const lathe = (profile) => ["revolve", zero, profile, 80];
  const band = (r, thick, depth, x = 0, y = 0) =>
    stack(
      [
        "revolve",
        zero,
        [
          [r - thick, -depth / 2],
          [r - 0.22, -depth / 2],
          [r, -depth / 2 + 0.22],
          [r, depth / 2 - 0.22],
          [r - 0.22, depth / 2],
          [r - thick, depth / 2],
        ],
        96,
      ],
      ["rotate", 90, zero, X],
      ["rotate", x, zero, X],
      ["rotate", y, zero, Y],
      ["translate", sun],
    );
  const ellipse = (c, r) => ["ellipsoid", c, r];
  const rod = (a, b, r) => ["cylinder", a, b, r, 0.14];
  put(
    "plinth",
    "slate",
    lathe([
      [0, 0],
      [37, 0],
      [39, 1],
      [39, 4],
      [38, 5],
      [36, 6],
      [36, 11],
      [33, 13],
      [0, 13],
    ]),
  );
  put(
    "foot",
    "gold",
    lathe([
      [35, 5],
      [38, 5],
      [38, 5.8],
      [36, 6.4],
      [35, 6.4],
    ]),
  );
  put(
    "crown",
    "gold",
    lathe([
      [29, 12],
      [34, 12],
      [34, 13.3],
      [32, 14],
      [29, 14],
    ]),
  );
  put(
    "steps",
    "blue",
    lathe([
      [0, 13],
      [31, 13],
      [31, 15],
      [24, 17],
      [16, 18],
      [0, 18],
    ]),
  );
  put(
    "pillar",
    "gold",
    lathe([
      [0, 17],
      [18, 17],
      [18, 19],
      [15, 20],
      [12, 21],
      [9, 24],
      [8, 27],
      [11, 28],
      [11, 30],
      [0, 30],
    ]),
  );
  put("flutes", "gold", stack(rod([36, 6, 0], [36, 10.9, 0], 0.56), ["radial", 72, zero, Y]));
  const cross = [
    [-1, -1],
    [1, -1],
    [1.7, 0],
    [1, 1],
    [-1, 1],
    [-1.7, 0],
  ];
  for (const [name, material, path] of [
    [
      "cradle",
      "gold",
      [
        [21, 15, 0],
        [69, 23, 0],
        [69, 46, 0],
        [69, 93, 0],
      ],
    ],
    [
      "brace",
      "patina",
      [
        [29, 13, 0],
        [65, 19, 0],
        [75, 48, 0],
        [69, 90, 0],
      ],
    ],
  ])
    put(name, material, stack(["sweep", cross, path, Z, 1.35], ["mirror", X, 0]));
  put("outer", "patina", band(65, 4, 6));
  put("outerLip", "gold", band(65.5, 1.1, 6.5));
  put("innerLip", "gold", band(61.6, 0.85, 6.45));
  put("markers", "gold", stack(["box", [0, 156, 3.1], [0.6, 2, 0.45], 0.12], ["radial", 96, sun, Z]));
  put("jewels", "opal", stack(ellipse([0, 156, 3.6], [1.25, 1.5, 0.82]), ["radial", 12, sun, Z]));
  put("bearings", "gold", stack(rod([62, 93, 0], [73, 93, 0], 3.4), ["mirror", X, 0]));
  put("bearingGems", "blue", stack(ellipse([73, 93, 0], [2, 3, 3]), ["mirror", X, 0]));
  put("orbit", "gold", band(56, 2.3, 3, 0, 27), "precession");
  put("orbitEdge", "patina", band(53, 1.1, 1.1, 0, 27), "precession");
  put(
    "planet",
    "opal",
    stack(ellipse([0, 147, 0], [4, 4, 4]), ["rotate", 48, sun, Z], ["rotate", 27, sun, Y]),
    "precession",
  );
  put("polarShaft", "gold", stack(rod([0, 54.8, 0], [0, 62, 0], 1.55), ["mirror", Y, 0], ["translate", sun]));
  put(
    "pegs",
    "gold",
    stack(
      rod([0, 51.8, 0], [0, 55, 0], 0.65),
      ["radial", 8, zero, Z],
      ["rotate", 27, zero, Y],
      ["translate", sun],
    ),
    "precession",
  );
  put("dial", "gold", band(46, 1.1, 2), "dialTurn");
  put("cloud", "gold", band(25, 1.4, 1, 0, 0), "dialTurn");
  const ray = [
    "extrude",
    zero,
    [
      [-2, 0],
      [0, -1.3],
      [2, 0],
      [0, 1.3],
    ],
    17,
  ];
  put(
    "rays",
    "gold",
    stack(
      ray,
      ["subdivide", 2, "linear"],
      ["taper", 0.045],
      ["twist", 31],
      ["bend", 12],
      ["translate", [0, 119, 0]],
      ["radial", 16, sun, Z],
    ),
    "dialTurn",
  );
  put(
    "sparks",
    "opal",
    stack(ellipse([0, 126, 0], [0.85, 3.3, 0.8]), ["rotate", 11.25, sun, Z], ["radial", 16, sun, Z]),
    "dialTurn",
  );
  put("sun", "blue", ellipse(sun, [20, 20, 20]));
  put(
    "axis",
    "gold",
    stack(rod([0, 0, 0], [0, 46, 0], 0.63), ["radial", 4, zero, Z], ["translate", sun]),
    "dialTurn",
  );
  put(
    "sparkMounts",
    "gold",
    stack(
      rod([0, 24.7, 0], [0, 31.8, 0], 0.34),
      ["rotate", 11.25, zero, Z],
      ["radial", 16, zero, Z],
      ["translate", sun],
    ),
    "dialTurn",
  );
  put("post", "gold", rod([0, 30, -4], [0, 156, -4], 0.62));
  put("halo", "gold", band(21.5, 1, 1.1, 58, 18), "precession");
  put(
    "finial",
    "gold",
    lathe([
      [0, 156],
      [4, 156],
      [4, 159],
      [2, 160],
      [2, 164],
      [0, 168],
    ]),
  );
  return {
    version: 1,
    materials: {
      slate: ["#192738", 0.22, 0.35, [], { pattern: ["vein", "#607585", 4, 0.48, 17] }],
      blue: [
        "#153f6a",
        0.42,
        0.23,
        [
          ["#77d3e0", 0.16, 0.036, 13],
          ["#fff0bd", 0.22, 0.012, 19],
        ],
        { clearcoat: 0.8, clearcoatRoughness: 0.14 },
      ],
      gold: ["#f2b263", 0.78, 0.27, [], { clearcoat: 0.24 }],
      opal: ["#4ef3db", 0.24, 0.18, [], { emission: "#0bb69f", emissionStrength: 0.21, clearcoat: 0.7 }],
      patina: ["#16484b", 0.51, 0.4, [], { pattern: ["brush", "#4eaba1", 19, 0.29, 13] }],
    },
    parts,
    joints: [
      ["precession", sun, Y, 6, 24],
      [
        "dialTurn",
        sun,
        Z,
        6,
        {
          kind: "hinge",
          easing: "smootherstep",
          keys: [
            [0, 0],
            [0.31, 22],
            [0.74, -19],
            [1, 0],
          ],
        },
      ],
    ],
  };
}
