// The adapter accepts the host's Three.js instance. Scene data stays renderer-independent.
export async function buildModel(T, scene, revision) {
  const root = new T.Scene(),
    parts = new Map(),
    resources = new Set(),
    bitmaps = [];
  function own(item) {
    resources.add(item);
    return item;
  }
  let released = false;
  function dispose() {
    if (released) return;
    released = true;
    for (const r of resources) r.dispose();
    for (const bitmap of bitmaps) bitmap.close();
    root.clear();
  }
  try {
    const meshes = new Map();
    const finishes = new Map();
    for (const mesh of scene.meshes) {
      const geo = own(new T.BufferGeometry());
      geo.setAttribute("position", new T.Float32BufferAttribute(mesh.positions, 3));
      geo.setIndex(mesh.indices);
      if (mesh.normals) geo.setAttribute("normal", new T.Float32BufferAttribute(mesh.normals, 3));
      if (mesh.uv) geo.setAttribute("uv", new T.Float32BufferAttribute(mesh.uv, 2));
      geo.computeBoundingBox();
      meshes.set(mesh.id, geo);
    }
    for (const m of scene.materials) {
      const layered = m.clearcoat !== undefined || m.anisotropy !== undefined || m.transmission !== undefined;
      const Finish = layered ? T.MeshPhysicalMaterial : T.MeshStandardMaterial;
      const mat = own(
        new Finish({
          ...(layered ? { clearcoat: m.clearcoat ?? 0, clearcoatRoughness: m.clearcoatRoughness ?? 0,
            anisotropy: m.anisotropy ?? 0, transmission: m.transmission ?? 0 } : {}),
          emissiveIntensity: m.emissionStrength ?? 1,
          color: new T.Color(...m.baseColor),
          metalness: m.metallic,
          roughness: m.roughness,
          emissive: new T.Color(...(m.emission ?? [0,0,0])),
          opacity: m.opacity ?? 1,
          transparent: (m.opacity ?? 1) < 1,
          depthWrite: (m.opacity ?? 1) === 1,
        }),
      );
      if (m.baseColorPng) {
        const image = await createImageBitmap(
          new Blob([Uint8Array.from(m.baseColorPng)], { type: "image/png" }),
          { imageOrientation: "none", colorSpaceConversion: "none" },
        );
        bitmaps.push(image);
        const tex = own(new T.Texture(image));
        tex.flipY = false;
        tex.colorSpace = T.SRGBColorSpace;
        tex.wrapS = tex.wrapT = T.RepeatWrapping;
        tex.needsUpdate = true;
        mat.map = tex;
      }
      finishes.set(m.id, mat);
    }
    for (const node of scene.nodes) {
      if (!node.meshId) continue;
      const mesh = new T.Mesh(meshes.get(node.meshId), finishes.get(node.materialId));
      mesh.userData.id = node.id;
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = !mesh.material.transparent;
      mesh.receiveShadow = true;
      parts.set(node.id, mesh);
      root.add(mesh);
    }
    if (!parts.size) throw new Error("Scene has no drawable components");
    const key = new T.DirectionalLight(0xfff2db, 2.3);
    const rim = new T.DirectionalLight(0xd3e5ff, 1.8);
    const fill = new T.HemisphereLight(0xe3f1ff, 0xe5c8be, 0.8);
    root.add(key, key.target, rim, rim.target, fill);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.00035;
    own(key.shadow);
    const ground = new T.Mesh(own(new T.PlaneGeometry(1, 1)), own(new T.ShadowMaterial({ opacity: 0.34 })));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    root.add(ground);
    const rest = new Map(scene.meshes.map(m => [m.id, m]));
    let changed = new Set();
    function transform(pose) {
      if (
        pose.nodes.length !== scene.nodes.length ||
        pose.nodes.some(
          (n, i) =>
            scene.nodes[i].id !== n.id ||
            n.worldMatrix.length !== 16 ||
            !n.worldMatrix.every(Number.isFinite),
        )
      )
        throw new Error("Pose does not match this scene");
      if (changed.size || pose.meshSamples?.length) {
        const incoming = new Map();
        for (const { meshId, positions } of pose.meshSamples ?? []) {
          if (!rest.has(meshId) || incoming.has(meshId) ||
            positions.length !== rest.get(meshId).positions.length ||
            !positions.every(n => Number.isFinite(n) && Number.isFinite(Math.fround(n))))
            throw Error("Invalid posed mesh");
          incoming.set(meshId, positions);
        }
        for (const id of new Set([...changed, ...incoming.keys()])) {
          const geo = meshes.get(id), original = rest.get(id);
          geo.attributes.position.array.set(incoming.get(id) ?? original.positions);
          geo.attributes.position.needsUpdate = true;
          if (incoming.has(id)) geo.computeVertexNormals();
          else if (original.normals) {
            geo.attributes.normal.array.set(original.normals);
            geo.attributes.normal.needsUpdate = true;
          } else geo.deleteAttribute("normal");
          geo.computeBoundingBox();
          geo.computeBoundingSphere();
        }
        changed = new Set(incoming.keys());
      }
      for (const { id, worldMatrix, hidden } of pose.nodes) {
        const part = parts.get(id);
        if (part) {
          part.userData.hidden = hidden === true;
          part.matrix.fromArray(worldMatrix);
          part.matrixWorldNeedsUpdate = true;
        }
      }
      root.updateMatrixWorld(true);
    }
    function bounds(id) {
      const box = new T.Box3();
      for (const [name, obj] of parts) if (!id || name === id) box.expandByObject(obj);
      return box;
    }
    function setup(box) {
      const center = box.getCenter(new T.Vector3());
      const r = box.getSize(new T.Vector3()).length() / 2;
      if (!Number.isFinite(r) || r <= 0) throw new Error("No measurable geometry");
      ground.scale.setScalar(r * 8);
      ground.position.set(center.x, box.min.y - r * 0.001, center.z);
      key.target.position.copy(center);
      rim.target.position.copy(center);
      rim.position.set(2, 2, -3).multiplyScalar(r).add(center);
      Object.assign(key.shadow.camera, {
        left: -r * 1.3,
        right: r * 1.3,
        top: r * 1.3,
        bottom: -r * 1.3,
        near: 0.01 * r,
        far: r * 10,
      });
      key.shadow.camera.updateProjectionMatrix();
      key.shadow.normalBias = r * 0.001;
      return { r, center };
    }
    return { root, parts, revision, dispose, transform, bounds, setup, key, rim, fill, ground };
  } catch (error) {
    dispose();
    throw error;
  }
}

// Neutral studio reflections provide visible highlights even for fully metallic parts.
export function studio(T) {
  const width = 256,
    height = 128,
    data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = x / width,
        v = y / height;
      const strip = v > 0.38 && v < 0.85 && ((u > 0.12 && u < 0.18) || (u > 0.63 && u < 0.72));
      const value = strip ? 3.8 : v > 0.88 ? 1.6 : v < 0.48 ? 0.14 : 0.38;
      data.set([value, value * 1.02, value * 1.07, 1], 4 * (x + width * y));
    }
  const env = new T.DataTexture(data, width, height, T.RGBAFormat, T.FloatType);
  env.mapping = T.EquirectangularReflectionMapping;
  env.needsUpdate = true;
  return env;
}
