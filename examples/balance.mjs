// An editable desktop mobile. All dimensions in metres, Y up.
const spin = angle => [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)];

function disk(id, radius, thickness) {
  // Turn a bevel profile around Z, closing both ends.
  const b = Math.min(thickness / 5, radius / 12);
  const h = thickness / 2;
  const rings = [[radius - b, -h], [radius, b - h], [radius, h - b], [radius - b, h]];
  const positions = [0, 0, -h, 0, 0, h], indices = [];
  const sides = 64;
  for (const [r, z] of rings) {
    for (let i = 0; i < sides; i++) {
      const a = 2 * Math.PI * i / sides;
      positions.push(r * Math.cos(a), r * Math.sin(a), z);
    }
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const last = 2 + sides * (rings.length - 1);
    indices.push(0, 2 + j, 2 + i, 1, last + i, last + j);
    for (let k = 2; k < last; k += sides) {
      const a = k + i, b = k + j;
      indices.push(a, b, b + sides, a, b + sides, a + sides);
    }
  }
  return { id, positions, indices };
}

// Loft rectangular cross-sections to make tapered supports and a curved arm.
function beam(id, sections) {
  const positions = [], indices = [0, 1, 2, 0, 2, 3];
  for (const [x, y, dx, dy, z] of sections) {
    const offset = positions.length / 3;
    positions.push(x-dx,y-dy,-z, x-dx,y-dy,z, x+dx,y+dy,z, x+dx,y+dy,-z);
    if (!offset) continue;
    for (let i = 0; i < 4; i++) {
      const a = offset + i, b = offset + (i + 1) % 4;
      indices.push(a-4, a, b, a-4, b, b-4);
    }
  }
  const q = positions.length / 3 - 4;
  indices.push(q, q+2, q+1, q, q+3, q+2);
  return { id, positions, indices };
}

export function balance() {
  const armY = x => -1.85 * x * x;
  const steps = Array.from({ length: 65 }, (_, i) => {
    const x = -.115 + .305 * i / 64;
    return [x, armY(x), 0, .0044 - .0018 * i / 64, .006];
  });
  const nodes = [];
  function add(id, parentId, translation, meshId, materialId, rotation = spin(0)) {
    nodes.push({ id, parentId, transform: { translation, rotation, scale: [1,1,1], pivot: [0,0,0] },
      ...(meshId ? { meshId, materialId } : {}) });
  }
  const horizontal = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
  add("base", null, [0,.012,0], "plinth", "porcelain", horizontal);
  add("collar", null, [0,.026,0], "shoe", "steel", horizontal);
  add("tower", null, [0,.029,0], "taper", "steel");
  add("axle", null, [0,.198,.012], "pin", "brass");
  add("hinge", null, [0,.198,.021]);
  add("arm", "hinge", [0,0,0], "arc", "steel");
  add("pivot-cap", "hinge", [0,0,.009], "hub", "steel");
  add("pivot-stud", "hinge", [0,0,.014], "stud", "brass");
  add("weight", "hinge", [-.115,armY(-.115),.014], "coin", "copper");
  add("inlay", "weight", [0,0,.008], "face", "copper");
  add("rivet", "weight", [0,0,.012], "stud", "brass");
  add("tip", "hinge", [.19,armY(.19),0], "stud", "brass");
  const durationMs = 6000;
  const keys = Array.from({ length: 33 }, (_, i) => ({
    timeMs: i * durationMs / 32, value: spin(.28 * Math.sin(i * Math.PI / 16)),
  }));
  return {
    version: 1, units: "m", up: "Y", nodes,
    materials: [
      { id: "copper", baseColor: [.83,.25,.09], metallic: .83, roughness: .27 },
      { id: "steel", baseColor: [.055,.099,.122], metallic: .72, roughness: .32 },
      { id: "brass", baseColor: [.89,.53,.19], metallic: .8, roughness: .28 },
      { id: "porcelain", baseColor: [.81,.79,.7], metallic: 0, roughness: .66 },
    ],
    meshes: [
      disk("plinth",.089,.024), disk("shoe",.032,.006), disk("coin",.044,.016),
      disk("face",.038,.004), disk("hub",.012,.008), disk("stud",.004,.005),
      disk("pin",.009,.034),
      beam("arc",steps),
      beam("taper",[[0,0,-.023,0,.015],[0,.006,-.019,0,.012],[0,.17,-.006,0,.006]]),
    ],
    clips: [{ id: "rock", durationMs, loop: true, tracks: [
      { nodeId: "hinge", channel: "rotation", interpolation: "linear", keys },
    ] }],
  };
}

export function finishEdit(scene, base, color) {
  const material = scene.materials.find(m => m.id === "copper");
  return { base, edits: [{ op: "replace", table: "materials",
    value: { ...material, baseColor: color } }] };
}
