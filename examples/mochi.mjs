// A palm-sized moon rabbit in celadon and gold. All dimensions are in metres.
export function mochiDesign() {
  const materials = [
    ["jade", "Celadon", [0.17, 0.62, 0.52], 0.12, 0.32],
    ["cream", "Ivory slip", [1, 0.85, 0.61], 0.08, 0.36],
    ["ink", "Black glass", [0.014, 0.01, 0.024], 0.14, 0.14],
    ["rose", "Peach glaze", [1, 0.29, 0.19], 0.1, 0.32],
    ["gold", "Gilding", [0.95, 0.49, 0.11], 0.82, 0.24],
    ["foot", "Midnight glaze", [0.019, 0.075, 0.093], 0.45, 0.26],
  ].map(([id, name, baseColor, metallic, roughness]) => ({ id, name, baseColor, metallic, roughness }));
  const meshes = [],
    nodes = [];
  function part(id, name, materialId, shape, translation = [0, 0, 0], angle = 0) {
    meshes.push({ id, shape });
    nodes.push({
      id,
      name,
      materialId,
      meshId: id,
      parentId: null,
      transform: {
        translation,
        rotation: [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)],
        scale: [1, 1, 1],
        pivot: [0, 0, 0],
      },
    });
  }
  function disc(radius, height, bevel) {
    return {
      kind: "extrude",
      profile: Array.from({ length: 72 }, (_, i) => [
        radius * Math.cos((i * Math.PI) / 36),
        radius * Math.sin((i * Math.PI) / 36),
      ]),
      height,
      bevel: { radius: bevel, segments: 4 },
    };
  }
  const egg = (center, radii) => ({ kind: "ellipsoid", center, radii });
  // Thin glaze details need a smooth contour even at small thicknesses.
  const oval = (x, y, z) => ({
    kind: "loft",
    sections: Array.from({ length: 23 }, (_, i) => {
      const latitude = ((i - 11) * Math.PI) / 22.5;
      const r = Math.cos(latitude);
      return {
        y: y * Math.sin(latitude),
        profile: Array.from({ length: 32 }, (_, j) => [
          x * r * Math.cos((j * Math.PI) / 16),
          z * r * Math.sin((j * Math.PI) / 16),
        ]),
      };
    }),
  });
  const blend = (solid, width) => ({ op: "blend", solid, width });
  part("stand", "Lacquer base", "foot", disc(0.058, 0.012, 0.004));
  part("band", "Gold rim", "gold", disc(0.0582, 0.0018, 0.0005), [0, 0.006, 0]);
  const steps = [blend(egg([0, 0.041, 0], [0.037, 0.037, 0.03]), 0.013)];
  for (const sign of [-1, 1]) {
    const side = sign < 0 ? "Left" : "Right",
      x = sign;
    const ear = sign < 0 ? 0.42 : 0.14;
    const dx = Math.sin(ear) * x,
      dy = Math.cos(ear);
    steps.push(
      blend(
        {
          kind: "capsule",
          center: [0.019 * x + 0.015 * dx, 0.108 + 0.015 * dy, -0.005],
          halfAxis: [0.02 * dx, 0.02 * dy, 0],
          radius: 0.012,
        },
        0.008,
      ),
    );
    part(
      side + "-ear",
      side + " ear inlay",
      "rose",
      oval(0.0065, 0.015, 0.003),
      [0.019 * x + 0.021 * dx, 0.108 + 0.021 * dy, 0.007],
      -x * ear,
    );
    part(side + "-eye", side + " eye", "ink", oval(0.0042, 0.0054, 0.0037), [x * 0.018, 0.083, 0.0305]);
    part(side + "-star", side + " catchlight", "cream", oval(0.00145, 0.00145, 0.0012), [
      x * 0.018 - 0.001,
      0.085,
      0.03365,
    ]);
    part(side + "-blush", side + " cheek", "rose", oval(0.006, 0.0032, 0.0038), [x * 0.025, 0.075, 0.0274]);
    part(side + "-paw", side + " paw", "cream", oval(0.014, 0.01, 0.017), [x * 0.022, 0.02, 0.018]);
    part(side + "-arm", side + " arm", "jade", oval(0.01, 0.015, 0.011), [x * 0.021, 0.045, 0.026], -x * 0.63);
  }
  part("coat", "Celadon body", "jade", {
    kind: "boolean",
    resolution: 50,
    seed: egg([0, 0.084, 0], [0.045, 0.034, 0.035]),
    steps,
  });
  part("belly", "Bib", "cream", oval(0.024, 0.022, 0.009), [0, 0.039, 0.024]);
  part("nose", "Nose", "ink", oval(0.0033, 0.0021, 0.002), [0, 0.079, 0.0348]);
  part("bell", "Moon bell", "gold", oval(0.008, 0.008, 0.008), [0, 0.054, 0.034]);
  part("tail", "Pom tail", "cream", oval(0.015, 0.015, 0.015), [0, 0.033, -0.031]);
  return { version: 1, units: "m", up: "Y", nodes, materials, meshes, clips: [] };
}
