// Small render calibration targets. A public fixture never needs client assets.
import { writeFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { exportGLB } from "../../dist/index.js";

const tile = new PNG({ width: 16, height: 16 });
for (let y = 0; y < 16; y++) {
  for (let x = 0; x < 16; x++) {
    const rgba = y < 8 ? (x < 8 ? [255,0,0] : [0,255,0]) : (x < 8 ? [0,0,255] : [255,255,255]);
    tile.data.set([...rgba, 255], 4 * (16*y + x));
  }
}
const texture = [...PNG.sync.write(tile, { colorType: 2 })];
for (const name of ["plain", "metal", "tilt", "texture", "glow", "rear"]) {
  const normal = name === "tilt" ? [.8, 0, .6] : [0, 0, 1];
  const scene = {
    version: 1, units: "m", up: "Y", clips: [],
    meshes: [{ id: "card", positions: [-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],
      indices: [0,1,2,0,2,3], normals: Array(4).fill(normal).flat(), uv: [0,1,1,1,1,0,0,0] }],
    nodes: [{ id: "tile", meshId: "card", materialId: "ink", parentId: null,
      transform: {translation: [0,0,0], rotation: name === "rear" ? [0,1,0,0] : [0,0,0,1], scale: [1,1,1], pivot: [0,0,0]} }],
    materials: [{ id: "ink", metallic: name === "metal" ? 1 : 0, roughness: .23,
      baseColor: [.75, .75, .75], ...(name === "glow" ? {emission: [1,0,0], emissionStrength: 2} : {}), ...(name === "texture" ? { baseColorPng: texture } : {}) }],
  };
  await writeFile(name + ".glb", exportGLB(scene).bytes, { flag: "wx" });
}
