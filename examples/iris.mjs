// Entirely procedural. The scene recipe is plain data and the motion is a separate clip.

function ellipse(a, b, count) {
  return Array.from({ length: count }, (_, i) => {
    const angle = (Math.PI * 2 * i) / count;
    return [a * Math.cos(angle), b * Math.sin(angle)];
  });
}
function disc(radius, height, bevel) {
  return {
    kind: "extrude",
    profile: ellipse(radius, radius, 64),
    height,
    bevel: { radius: bevel, segments: 4 },
  };
}
function turn(angle) {
  return [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
}
function transform(y = 0, angle = 0) {
  return { translation: [0, y, 0], rotation: turn(angle), scale: [1, 1, 1], pivot: [0, 0, 0] };
}
export function irisDesign() {
  const materials = [
    ["onyx", "Satin graphite", [0.044, 0.053, 0.066], 0.64, 0.29],
    ["gold", "Champagne gold", [0.92, 0.5, 0.16], 0.83, 0.22],
    ["jade", "Peacock enamel", [0.016, 0.33, 0.32], 0.46, 0.21],
    ["blue", "Deep lagoon", [0.01, 0.14, 0.23], 0.58, 0.27],
    ["pearl", "Apricot opal", [1, 0.56, 0.26], 0.22, 0.19],
  ].map(([id, name, baseColor, metallic, roughness]) => ({ id, name, baseColor, metallic, roughness }));
  const nodes = [{ id: "crown", name: "Petal assembly", parentId: null, transform: transform() }];
  const meshes = [];
  function part(id, name, materialId, shape, y = 0, angle = 0, parentId = null) {
    meshes.push({ id, shape });
    nodes.push({ id, name, meshId: id, materialId, transform: transform(y, angle), parentId });
  }
  part("foot", "Plinth", "onyx", disc(0.135, 0.026, 0.004));
  part("inlay", "Inlaid band", "gold", disc(0.1355, 0.003, 0.001), 0.012);
  part("seat", "Turntable", "gold", disc(0.095, 0.009, 0.002), 0.026);
  part("hub", "Hub", "onyx", disc(0.078, 0.018, 0.004), 0.035);
  part(
    "stem",
    "Spindle",
    "gold",
    {
      kind: "loft",
      sections: [
        [0, 0.06],
        [0.01, 0.042],
        [0.026, 0.028],
        [0.07, 0.012],
        [0.13, 0.008],
        [0.166, 0.024],
        [0.172, 0.04],
      ].map(([y, r]) => ({ y, profile: ellipse(r, r, 48) })),
    },
    0.051,
  );
  const sphere = Array.from({ length: 25 }, (_, i) => {
    const t = ((i - 12) / 12) * 1.535;
    const r = Math.cos(t) * 0.064;
    return { y: Math.sin(t) * 0.064, profile: ellipse(r, r, 48) };
  });
  part("heart", "Opal core", "pearl", { kind: "loft", sections: sphere }, 0.272);
  for (let i = 0; i < 9; i++) {
    const angle = (i * Math.PI * 2) / 9;
    const shape = {
      kind: "sweep",
      segments: 36,
      reference: [1, 0, 0],
      endScale: 0.13,
      curve: [
        [0, 0.049, 0.05],
        [0.045, 0.112, 0.18],
        [0.14, 0.228, 0.128],
        [0.083, 0.31, 0.07],
      ],
    };
    part(
      "petal-" + i,
      "Enamel blade " + (i + 1),
      i % 3 === 0 ? "blue" : "jade",
      { ...shape, profile: ellipse(0.037, 0.005, 16) },
      0,
      angle,
      "crown",
    );
    part(
      "wire-" + i,
      "Gold filament " + (i + 1),
      "gold",
      { ...shape, profile: ellipse(0.0022, 0.0022, 8).map(([x, z]) => [x, z + 0.005]) },
      0,
      angle,
      "crown",
    );
  }
  return { version: 1, units: "m", up: "Y", nodes, materials, meshes, clips: [] };
}

export function iris({ buildDesign, authorMotion }) {
  const scene = buildDesign(irisDesign());
  const clip = authorMotion(scene, {
    id: "bloom",
    name: "Iris oscillation",
    durationMs: 14000,
    loop: true,
    motion: {
      version: 1,
      driver: "timeline",
      fixed: ["foot", "stem"],
      joints: [
        {
          id: "turntable",
          nodeId: "crown",
          kind: "hinge",
          axis: [0, 1, 0],
          min: -1.8,
          max: 1.8,
          easing: "smoothstep",
          keys: [
            { timeMs: 0, value: 0 },
            { timeMs: 3500, value: 1.7 },
            { timeMs: 10500, value: -1.7 },
            { timeMs: 14000, value: 0 },
          ],
        },
      ],
    },
  });
  return { ...scene, clips: [clip] };
}
