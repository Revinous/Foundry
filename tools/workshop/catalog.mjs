// Search the Studio operations rather than sending every signature with every turn.
// Every example is a complete recipe compiled in workshop-sculpt.test.mjs.
const origin = [0, 0, 0],
  up = [0, 1, 0];
const oval = ["ellipsoid", [0, 10, 0], [10, 10, 10]];
const bar = ["box", [0, 10, 0], [6, 20, 4]];
const panel = [
  "mesh",
  [
    [-5, 8, 15],
    [5, 8, 15],
    [5, 12, 15],
    [-5, 12, 15],
  ],
  [
    [0, 1, 2],
    [0, 2, 3],
  ],
];
const profile = [
  [-2, -1],
  [2, -1],
  [2, 1],
  [-2, 1],
];
const material = ["#b1673e", 0.73, 0.31];
const stack = (shape, ...ops) => ["stack", shape, ops];
const cut = ["subdivide", 2, "linear"];
const example = (shape, finish = material) => ({
  version: 1,
  materials: { bronze: finish },
  parts: [["piece", "bronze", shape]],
  joints: [],
});
const shape = (...args) => example(args);
const finish = (options) => example(oval, [...material, [], options]);
const ctrl = [0, 1, 2, 3].map((y) => [0, 1, 2, 3].map((x) => [x * 4, y * 4, x * (3 - x) + y]));
const fitted = example(stack(panel, cut, ["shrinkwrap", "host", [0, 0, -1], 18, 0.3], ["solidify", 0.25, 1]));
fitted.materials.base = ["#213457", 0.06, 0.35];
fitted.parts.unshift(["host", "base", oval]);
const base = ["box", [6, 10, 0], [3, 10, 3], 0.4];
const stroke = [[6, 10, 8]];
// Outward, right-handed triangular pyramid. Extrusion retains the selected cap index.
const pyramid = [
  "poly",
  [
    [0, 0, 0],
    [12, 0, 0],
    [0, 12, 0],
    [0, 0, 12],
  ],
  [
    [0, 2, 1],
    [0, 1, 3],
    [0, 3, 2],
    [1, 2, 3],
  ],
];
const rows = [
  [
    "box",
    "Bevel a rectangular block. Keep the bevel under half the shortest edge.",
    "box(centerXYZ, fullSizeXYZ, bevel?, rotateXYZ?)",
    "block bevel edges soften hard crate panel cube",
    example(base),
  ],
  [
    "poly",
    "Build a custom closed mesh with outward winding in millimetres.",
    "poly(verticesXYZmm, trianglesByZeroBasedIndex)",
    "indexed freeform arbitrary topology faces triangular manifold",
    example(pyramid),
  ],
  [
    "extrudeFace",
    "Push one triangle outward on a closed poly mesh. Use before other stack operations.",
    "extrudeFace(zeroBasedFaceIndex, positiveDistanceMm)",
    "extrude selected polygon extend face topology triangle",
    example(stack(pyramid, ["extrudeFace", 3, 2])),
  ],
  [
    "bevelVertex",
    "Clip a convex corner on a closed poly before other modifiers.",
    "bevelVertex(zeroBasedVertexIndex, depthMm)",
    "truncate vertex chamfer corner topology",
    example(stack(pyramid, ["bevelVertex", 3, 2])),
  ],
  [
    "bevelEdge",
    "Chamfer one convex edge on a closed poly before other modifiers.",
    "bevelEdge(zeroBasedVertexA, zeroBasedVertexB, depthMm)",
    "edge bevel chamfer topology",
    example(stack(pyramid, ["bevelEdge", 0, 1, 1])),
  ],
  [
    "loopCut",
    "Split a closed poly along one plane. Avoid vertices. Scale the new ring about its center.",
    "loopCut(planeNormalXYZ, signedOffsetMm, positiveRingScale?)",
    "loop cut ring section topology waist flare",
    example(stack(pyramid, ["loopCut", [0, 0, 1], 5, 1.15])),
  ],
  [
    "bevelFace",
    "Lift a triangular poly face and narrow the cap. Its index remains selectable.",
    "bevelFace(zeroBasedFaceIndex, heightMm, capScaleBetweenZeroAndOne)",
    "inset chamfer lip taper bevel topology cap",
    example(stack(pyramid, ["bevelFace", 3, 2, 0.65])),
  ],
  [
    "insetFace",
    "Inset a triangular poly face in its own plane. Extrude that index for a raised detail.",
    "insetFace(zeroBasedFaceIndex, capScaleBetweenZeroAndOne)",
    "inset rim lip cap topology",
    example(stack(pyramid, ["insetFace", 3, 0.7])),
  ],
  [
    "cylinder",
    "Build a round disc, shaft or beveled peg on any axis.",
    "cylinder(startXYZ, endXYZ, radius, bevel?)",
    "pin axle rod disc disk",
    shape("cylinder", origin, [0, 7, 0], 5, 0.25),
  ],
  [
    "ellipsoid",
    "Start a rounded organic mass with independent radii.",
    "ellipsoid(centerXYZ, radiiXYZ, rotateXYZ?)",
    "sphere ball egg body orb bead",
    example(oval),
  ],
  [
    "tube",
    "Taper a rounded cable through a series of control points.",
    "tube([[x,y,z,r], ...])",
    "wire curved branch tail pipe rope stem",
    shape("tube", [
      [0, 0, 0, 2],
      [2, 5, 0, 1],
      [8, 10, 0, 0.5],
    ]),
  ],
  [
    "loft",
    "Vary elliptical sections in order of increasing height.",
    "loft([[y,x,z,radiusX,radiusZ], ...])",
    "body vase silhouette height",
    shape("loft", [
      [0, 0, 0, 3, 2],
      [4, 0, 0, 6, 4],
      [10, 2, 0, 2, 1],
    ]),
  ],
  [
    "sweep",
    "Follow a cubic Bézier path with a convex cross-section.",
    "sweep(profileXY, [start,handle1,handle2,end], referenceXYZ, endScale)",
    "ribbon rail curved profile handle",
    shape("sweep", profile, [origin, [0, 6, 0], [5, 12, 2], [7, 14, 4]], [1, 0, 0], 0.5),
  ],
  [
    "revolve",
    "Turn a counterclockwise profile about local Y. Positive inner radii leave a bore.",
    "revolve(centerXYZ, [[radius,height], ...], segments)",
    "lathe ring circular symmetry axle wheel rim",
    shape(
      "revolve",
      origin,
      [
        [3, 0],
        [5, 0],
        [5, 2],
        [3, 2],
      ],
      32,
    ),
  ],
  [
    "extrude",
    "Give a simple concave or convex profile height along Y.",
    "extrude(baseXYZ, profileXZ, height, bevel?)",
    "outline solid prism bevel",
    shape("extrude", origin, profile, 9, 0.25),
  ],
  [
    "field",
    "Blend rounded masses or cut holes using volumetric booleans. Resolution is 24–80.",
    "field(resolution, seed, steps)",
    "union blend intersect subtract cut hollow hole organic fuse boolean",
    shape("field", 32, ["ball", [0, 10, 0], 9], [["blend", ["ball", [8, 10, 0], 6], 3]]),
  ],
  [
    "patch",
    "Shape a curved sheet with a 4×4 Bézier control net and a closed rim.",
    "patch(rowsOfXYZ, [cutsU,cutsV], thickness)",
    "wing cloth shell panel flowing surface curved bicubic",
    shape("patch", ctrl, [12, 12], 0.6),
  ],
  [
    "mesh",
    "Specify triangle faces by outward counterclockwise vertex index triples.",
    "mesh(verticesXYZ, triangles)",
    "custom polygon triangle topology",
    example(panel),
  ],
  [
    "stack",
    "Layer editable operations on one base shape. Keep all its operations in a single flat list.",
    "stack(baseShape, operations)",
    "modifier combine non destructive chain",
    example(stack(bar, cut, ["twist", 24])),
  ],
  [
    "subdivide",
    "Increase resolution. Loop rounds the form, linear keeps hard edges.",
    "subdivide(levels, loop|linear)",
    "subdivision smooth dense resolution facets round surface",
    example(stack(oval, ["subdivide", 1, "loop"])),
  ],
  [
    "lattice",
    "Deform a silhouette with a 3×3×3 cage. Control indices run from 0 through 2.",
    "lattice(minXYZ, maxXYZ, [[indexXYZ,offsetXYZ], ...])",
    "warp bend cage stretch profile reshape",
    example(
      stack(bar, cut, [
        "lattice",
        [-3, 0, -2],
        [3, 20, 2],
        [
          [
            [1, 2, 1],
            [1.5, 0, 0],
          ],
        ],
      ]),
    ),
  ],
  [
    "solidify",
    "Thicken a welded open sheet with an offset from -1 inside to 1 outside.",
    "solidify(thickness, offset?)",
    "shell thickness thicken hollow panel",
    example(stack(panel, ["solidify", 1, 0])),
  ],
  [
    "shrinkwrap",
    "Project a panel onto an earlier shape on the same joint. Every vertex must hit before solidifying.",
    "shrinkwrap(part, rayXYZ, maxDistance, offset)",
    "conform foil wrap curved decal surface inlay fit onto badge attach",
    fitted,
  ],
  [
    "refine",
    "Add local topology for brush work without subdividing the entire model.",
    "refine(pointsXYZ, radius)",
    "local detail increase density stroke sculpt",
    example(stack(oval, ["refine", stroke, 4])),
  ],
  [
    "brush",
    "Sculpt locally in the rest pose. Use positive strength up to 1. Refine first for fine strokes.",
    "brush(inflate|carve|pinch|smooth, pointsXYZ, radius, strength)",
    "sculpt stroke crease bulge dent soften smooth groove pinch inflate carve",
    example(stack(oval, ["refine", stroke, 4], ["brush", "carve", stroke, 4, 0.15])),
  ],
  [
    "bend",
    "Arc a subdivided shape built near the origin along Y.",
    "bend(degrees)",
    "curve bow flex",
    example(stack(bar, cut, ["bend", 20])),
  ],
  [
    "twist",
    "Spiral a subdivided form around its Y axis.",
    "twist(degrees)",
    "helix spiral torsion",
    example(stack(bar, cut, ["twist", 45])),
  ],
  [
    "taper",
    "Scale the upper cross section to narrow or flare a shape.",
    "taper(endScale)",
    "narrow cone tip flare",
    example(stack(bar, ["taper", 0.5])),
  ],
  [
    "mirror",
    "Reflect an extra copy across a plane. Keep both copies separate.",
    "mirror(normalXYZ, offset)",
    "symmetric symmetry reflect paired duplicate",
    example(stack(base, ["mirror", [1, 0, 0], 0])),
  ],
  [
    "array",
    "Repeat a part at a fixed interval, including the original in the count.",
    "array(count, stepXYZ)",
    "linear repeat row fence copies duplicate",
    example(stack(base, ["array", 5, [5, 0, 0]])),
  ],
  [
    "radial",
    "Repeat around an axis, including the original in the count.",
    "radial(count, centerXYZ, axisXYZ)",
    "repeat circle circular spokes around wheel gear teeth fan blades ring",
    example(stack(base, ["radial", 6, origin, up])),
  ],
  [
    "translate",
    "Move geometry without changing the motion pivot.",
    "translate(offsetXYZ)",
    "move shift position",
    example(stack(base, ["translate", [1, 0, 4]])),
  ],
  [
    "rotate",
    "Orient a shape around a pivot and axis.",
    "rotate(degrees, pivotXYZ, axisXYZ)",
    "turn tilt angle pivot orientation",
    example(stack(base, ["rotate", 45, origin, up])),
  ],
  [
    "paint",
    "Place colored strokes on one face in normalized image coordinates starting at bottom left.",
    "paint = [face, [hex,diameterFraction,opacity,pointsXY], ...]",
    "paint marking wear weathered weathering stripe surface scratch",
    finish({
      paint: [
        "+z",
        [
          "#fece78",
          0.06,
          0.9,
          [
            [0.2, 0.3],
            [0.8, 0.55],
          ],
        ],
      ],
    }),
  ],
  [
    "pattern",
    "Layer subtle grain, veins or brush lines below flecks and paint.",
    "pattern = [brush|vein|grain, hex, cycles, amount, seed]",
    "wood marble grain texture brushed metal",
    finish({ pattern: ["vein", "#ffa961", 6, 0.4, 7] }),
  ],
  [
    "finish",
    "Control surface response and highlights through roughness, metallic fraction and coatings.",
    "[hex, metallic, roughness, flecks?, options?]",
    "clearcoat roughness polished metal matte glossy glass transmission anisotropy material",
    finish({ clearcoat: 0.9, clearcoatRoughness: 0.15, anisotropy: 0.5 }),
  ],
  [
    "emission",
    "Make a surface self-luminous. Raster views do not light its neighbors.",
    "{emission: hex, emissionStrength: multiplier}",
    "glow luminous light lamp beacon",
    finish({ emission: "#fe8a44", emissionStrength: 1.3 }),
  ],
];

for (const [name, description, tags, keys] of [
  [
    "hinge",
    "Rock a group around a pivot. Values are degrees.",
    "wave swing flap door hinge",
    [
      [0, 0],
      [0.25, 40],
      [0.75, -20],
      [1, 0],
    ],
  ],
  [
    "slider",
    "Translate along an axis with keyed travel in mm.",
    "piston slide linear travel",
    [
      [0, 0],
      [0.5, 5],
      [1, 0],
    ],
  ],
  [
    "rotor",
    "Spin continuously in one direction by whole turns.",
    "spin turn propeller wheel windmill rotate continuously",
    [
      [0, 0],
      [1, 360],
    ],
  ],
]) {
  const scene = example(base);
  scene.parts[0].push("motion");
  scene.joints.push([
    "motion",
    origin,
    up,
    3,
    { kind: name, easing: name === "rotor" ? "linear" : "smootherstep", keys },
  ]);
  rows.push([
    name,
    description,
    "joint(id, pivotXYZ, unitAxisXYZ, periodSeconds, track)",
    "animate animation movement motion loop " + tags,
    scene,
  ]);
}

const filler = new Set(
  "and are can for the this that give get how into want some with about out using from make could help its".split(
    " ",
  ),
);
function words(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !filler.has(w))
    .map((w) => w.replace(/(ing|s)$/, ""));
}

export function discover(query = "") {
  if (typeof query !== "string") throw Error("Search by name or artistic intent");
  const key = query.trim().toLowerCase();
  if (!key || key === "*") return rows.map(([name, purpose]) => ({ name, purpose }));
  const exact = rows.find((row) => row[0].toLowerCase() === key);
  const terms = new Set(words(key));
  const ranked = exact
    ? [exact]
    : rows
        .map((row) => {
          const [name, purpose, , tags] = row;
          const aliases = new Set(words(tags));
          const label = new Set(words(name));
          const prose = new Set(words(purpose));
          let score = 0;
          for (const word of terms)
            score += label.has(word) ? 5 : aliases.has(word) ? 3 : prose.has(word) ? 1 : 0;
          return { row, score };
        })
        .filter((hit) => hit.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map((hit) => hit.row);
  return ranked.map(([name, purpose, signature, , example]) => ({
    name,
    purpose,
    signature,
    example: structuredClone(example),
  }));
}
