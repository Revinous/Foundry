import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { buildModel } from "../viewer/resources.mjs";
import { createProduction, openProduction } from "../dist/production.js";
import { createFilmPasses } from "../dist/passes.js";

const width = 160,
  height = 90,
  middle = 45 * width + 80;
const transform = { translation: [0, 0, 0], pivot: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
function panel() {
  return {
    version: 1,
    units: "m",
    up: "Y",
    materials: [{ id: "paint", baseColor: [0.5, 0.5, 1], metallic: 0, roughness: 0.5 }],
    meshes: [{ id: "panel", positions: [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], indices: [0, 1, 2, 0, 2, 3] }],
    nodes: [{ id: "back", meshId: "panel", materialId: "paint", parentId: null, transform }],
    clips: [{ id: "action", durationMs: 1000, loop: false, tracks: [] }],
  };
}
const camera = { frame: 0, yaw: 0, pitch: 0, distance: 3, lens: 24, aim: [0, 0, 0], ease: "linear" };

async function compile(scene, keys = [camera]) {
  const production = await createProduction(scene),
    cut = production.start();
  const first = cut.shots[0];
  Object.assign(first, { frames: 4, keys });
  cut.shots.push({ ...first, id: "another" });
  const film = production.compile(cut);
  return { film, cut, production, passes: await createFilmPasses(scene, film, width, height) };
}

test("surface passes agree with the viewport's Three pinhole camera and ray intersections", async () => {
  const scene = panel();
  const rot = new T.Quaternion().setFromEuler(new T.Euler(0.13, -0.2, 0.82));
  scene.nodes[0].transform = {
    ...transform,
    rotation: rot.toArray(),
    scale: [1.4, 0.7, 0.6],
    translation: [1, 0.2, -3],
  };
  const keys = [{ ...camera, yaw: 27, pitch: -10, aim: [0.04, -0.1, 0], lens: 35 }];
  const { film, production, passes } = await compile(scene, keys);
  const model = await buildModel(T, scene, production.revision);
  try {
    model.transform(production.rest());
    const { r, center } = model.setup(model.bounds());
    const { lens, yaw, pitch, aim, distance } = film.sample(0).camera;
    const rad = Math.PI / 180,
      target = new T.Vector3(...aim).multiplyScalar(r).add(center);
    const eye = new T.PerspectiveCamera((2 * Math.atan(12 / lens)) / rad, width / height, 0.001 * r, 110 * r);
    eye.position.setFromSphericalCoords(distance * r, (90 - pitch) * rad, yaw * rad).add(target);
    eye.lookAt(target);
    eye.updateMatrixWorld(true);
    const image = passes.sample(0),
      ray = new T.Raycaster();
    assert.equal(image.valid.some(Boolean), false);
    const expectedNormal = new T.Vector3(0, 0, 1).applyQuaternion(rot);
    let hits = 0;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        ray.setFromCamera(new T.Vector2(((x + 0.5) * 2) / width - 1, 1 - ((y + 0.5) * 2) / height), eye);
        const [hit] = ray.intersectObject(model.parts.get("back"));
        assert.equal(image.ids[image.mask[i]], hit ? "back" : null);
        if (hit) {
          hits++;
          const z = -hit.point.clone().applyMatrix4(eye.matrixWorldInverse).z;
          assert.ok(Math.abs(image.depth[i] - z) < 1e-5);
          assert.ok(new T.Vector3().fromArray(image.normals, 3 * i).distanceTo(expectedNormal) < 1e-6);
        } else assert.equal(image.depth[i], 0);
      }
    assert.ok(hits > 500);
  } finally {
    model.dispose();
  }
});

test("motion includes deformation and camera travel, respects subpixels, and resets on cuts", async () => {
  const scene = panel(),
    positions = scene.meshes[0].positions;
  scene.clips[0].meshSamples = [
    {
      meshId: "panel",
      timesMs: [0, 1000],
      positions: [positions, positions.map((v, i) => v + [0.6, 0.1, 0][i % 3])],
    },
  ];
  const { passes, cut, production } = await compile(scene, [camera, { ...camera, frame: 3, aim: [0.03, 0.03, 0] }]);
  const p = passes.sample(1);
  assert.equal(p.valid[middle], 1);
  const pixelsPerMeter = height / (3 * Math.SQRT2);
  assert.ok(Math.abs(p.motion[middle * 2] - (0.15 - 0.01 * Math.SQRT2) * pixelsPerMeter) < 1e-5);
  assert.ok(Math.abs(p.motion[middle * 2 + 1] + (0.025 - 0.01 * Math.SQRT2) * pixelsPerMeter) < 1e-5);
  assert.ok(!passes.sample(4).valid.some(Boolean));
  assert.deepEqual(passes.sample(1), p);
  const restored = await openProduction(production.save(cut));
  const again = await createFilmPasses(
    restored.production.scene(),
    restored.production.compile(restored.cut),
    width,
    height,
  );
  assert.deepEqual(again.sample(1), p);
});

test("an occluded surface has no motion history when revealed, including under a transparent layer", async () => {
  const scene = panel();
  scene.materials.push({ ...scene.materials[0], id: "glass", opacity: 0.2 });
  scene.nodes.push({
    id: "front",
    parentId: null,
    transform: { ...transform, translation: [0, 0, 0.5] },
    meshId: "panel",
    materialId: "glass",
  });
  scene.clips[0].tracks.push({
    nodeId: "front",
    channel: "translation",
    interpolation: "linear",
    keys: [
      { timeMs: 0, value: [0, 0, 0.5] },
      { timeMs: 250, value: [2, 0, 0.5] },
    ],
  });
  const { passes } = await compile(scene);
  const first = passes.sample(0),
    shifted = passes.sample(1),
    settled = passes.sample(2);
  assert.equal(first.ids[first.mask[middle]], "front");
  assert.equal(shifted.ids[shifted.mask[middle]], "back");
  assert.equal(shifted.valid[middle], 0);
  assert.equal(shifted.motion[2 * middle], 0);
  assert.equal(settled.valid[middle], 1);
  const moved = middle + 45;
  assert.equal(shifted.ids[shifted.mask[moved]], "front");
  assert.equal(shifted.valid[moved], 1);
  assert.ok(shifted.motion[2 * moved] > 43);
  scene.materials[1].opacity = 0;
  const hidden = (await compile(scene)).passes.sample(0);
  assert.equal(hidden.ids[hidden.mask[middle]], "back");
});

test("near-plane crossing stays bounded; stale and oversized pass requests fail closed", async () => {
  const scene = panel();
  scene.meshes[0].positions = [-1, -1, 0, 1, -1, 0, 1, 1, 1, -1, 1, 1];
  const { passes, film } = await compile(scene, [{ ...camera, distance: 0.1, lens: 3 }]);
  const image = passes.sample(0);
  assert.ok(image.mask.some(Boolean) && image.mask.some((x) => x === 0));
  assert.ok(image.depth.every((x) => !x || (Number.isFinite(x) && x >= 0.00149)));
  assert.throws(() => passes.sample(-1));
  await assert.rejects(createFilmPasses(scene, film, 3872, 2178), /16:9/);
  scene.nodes[0].id = "different";
  await assert.rejects(createFilmPasses(scene, film, width, height), /revision/);
});

test("instanced populations charge resident geometry once and bound total traversal", async () => {
  const scene=panel();
  const node=scene.nodes[0];
  scene.nodes=Array.from({length:250},(_,i)=>({...node,id:"tree"+i}));
  scene.meshes[0].indices=Array.from({length:5000},()=>[0,1,2,0,2,3]).flat();
  const {passes}=await compile(scene);
  assert.ok(passes);
  scene.nodes=Array.from({length:1250},(_,i)=>({...node,id:"tree"+i}));
  await assert.rejects(compile(scene),/instance traversal/);
});

test("native UHD samples use the full sensor grid and preserve framing", async () => {
  const { prepare } = await import("../tools/offline/film-plan.mjs");
  const { production, cut } = await compile(panel());
  const file=production.save(cut);
  const at=width=>prepare(file,{}, {width,height:width*9/16,start:0,count:1,steps:1});
  const cam=async width=>(await at(width)).sample(0).samples[0].camera;
  const full=await cam(3840);
  assert.deepEqual(full,{...await cam(1920),width:3840,height:2160});
  await assert.rejects(at(3872),/dimensions/);
});

test("thin diagonal layers charge covered spans instead of repeated full-frame boxes", async () => {
  const sample = async (layers) => {
    const scene = panel();
    scene.meshes[0].positions = [-1, -1, 0, 1, 1, 0, 0.98, 1, 0];
    scene.meshes[0].indices = Array.from({ length: layers }, () => [0, 1, 2]).flat();
    const { film } = await compile(scene, [{ ...camera, distance: 1, lens: 70 }]);
    return (await createFilmPasses(scene, film, 512, 288)).sample(0);
  };
  // Bounding rectangles alone used to exceed 150 million visits here.
  const one = await sample(1), many = await sample(1100);
  assert.ok(one.mask.some(Boolean) && one.mask.some((x) => !x));
  assert.deepEqual(many.mask, one.mask);
  assert.deepEqual(many.depth, one.depth);
});
