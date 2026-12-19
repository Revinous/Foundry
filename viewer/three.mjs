import { buildModel, studio } from "./resources.mjs";
export { sampleMotion, compareMotion } from "./motion.mjs";

// Render into a private surface. Commit the visible frame only after a successful draw.
export function createViewport(T, canvas, { onStatus = () => {} } = {}) {
  const screen = canvas.getContext("2d");
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  const surface = renderer.domElement;
  const gl = renderer.getContext();
  const camera = new T.OrthographicCamera(),
    ray = new T.Raycaster();
  let env = studio(T);
  const initial = () => ({
    yaw: 0.42,
    pitch: 0.27,
    zoom: 1,
    panX: 0,
    panY: 0,
    exposure: 1,
    light: -0.75,
    reflections: 1,
    softness: 0.22,
    selected: null,
    isolated: false,
  });
  let current,
    prefs = initial(),
    lastPose,
    frame = 0,
    epoch = 0,
    lost = false,
    disposed = false,
    failed = false;
  let stats, shaderError;
  function configure() {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.debug.onShaderError = () => {
      shaderError = true;
    };
  }
  configure();
  function report(error) {
    failed = true;
    onStatus({ error: error.message, revision: current?.revision });
  }
  function contextLost(e) {
    e.preventDefault();
    lost = true;
    current?.dispose();
    env.dispose();
    report(new Error("Graphics context lost"));
  }
  async function restore() {
    if (disposed) return;
    lost = false;
    configure();
    env = studio(T);
    if (current && (await replace(current.scene, current.revision, lastPose)))
      onStatus({ revision: current.revision, restored: true });
  }
  surface.addEventListener("webglcontextlost", contextLost);
  surface.addEventListener("webglcontextrestored", restore);

  function place(model, p, width, height) {
    const { center, r } = model;
    const target = p.focus ? new T.Vector3(...p.focus) : center;
    const half = model.span / p.zoom;
    const w = half * Math.max(1, width / height),
      h = half * Math.max(1, height / width);
    Object.assign(camera, {
      left: -w + p.panX,
      right: w + p.panX,
      bottom: -h + p.panY,
      top: h + p.panY,
      near: r * 0.01,
      far: r * 16,
    });
    camera.position.setFromSphericalCoords(5 * r, Math.PI / 2 - p.pitch, p.yaw).add(target);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    model.key.position
      .set(3 * Math.sin(p.light), 4, 3 * Math.cos(p.light))
      .multiplyScalar(r)
      .add(center);
    model.root.environmentIntensity = p.reflections;
    renderer.toneMappingExposure = p.exposure;
    model.ground.visible = !p.isolated;
    for (const [id, obj] of model.parts) obj.visible = !p.isolated || id === p.selected;
  }

  function project(obj) {
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    const { min, max } = obj.geometry.boundingBox;
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of [min.z, max.z]) {
          const pos = new T.Vector3(x, y, z).applyMatrix4(obj.matrixWorld).project(camera);
          const u = ((pos.x + 1) * surface.width) / 2,
            v = ((1 - pos.y) * surface.height) / 2;
          left = Math.min(left, u);
          right = Math.max(right, u);
          top = Math.min(top, v);
          bottom = Math.max(bottom, v);
        }
    return { left, right, top, bottom };
  }
  function mark(obj, ratio) {
    const { left, right, top, bottom } = project(obj);
    screen.beginPath();
    screen.lineWidth = 2 * ratio;
    screen.strokeStyle = "#ffab70";
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        const x = (i < 0 ? left : right) + i * 6 * ratio,
          y = (j < 0 ? top : bottom) + j * 6 * ratio;
        screen.moveTo(x - i * 9 * ratio, y);
        screen.lineTo(x, y);
        screen.lineTo(x, y - j * 9 * ratio);
      }
    screen.stroke();
  }
  function check() {
    if (shaderError || renderer.info.programs.some((program) => program.diagnostics?.runnable === false))
      throw new Error("Shader compilation failed");
    if (lost || gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error("Graphics device failed");
    if (!renderer.info.render.triangles) throw new Error("No triangles drawn");
  }
  function draw(model, pose, p, capture = false) {
    if (lost || disposed) throw new Error("Viewport unavailable");
    const start = performance.now(),
      ratio = Math.min(devicePixelRatio || 1, 2);
    const width = Math.round(canvas.clientWidth * ratio),
      height = Math.round(canvas.clientHeight * ratio);
    if (!width || !height) throw new Error("Viewport has no size");
    if (surface.width !== width || surface.height !== height) renderer.setSize(width, height, false);
    // A camera move, highlight or exposure adjustment does not move a shadow.
    renderer.shadowMap.needsUpdate =
      model !== current ||
      pose !== lastPose ||
      p.light !== prefs.light ||
      p.isolated !== prefs.isolated ||
      (p.isolated && p.selected !== prefs.selected);
    model.transform(pose);
    place(model, p, width, height);
    shaderError = false;
    renderer.render(model.root, camera);
    check();
    if (capture) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    screen.globalCompositeOperation = "copy";
    screen.drawImage(surface, 0, 0);
    screen.globalCompositeOperation = "source-over";
    if (p.selected) mark(model.parts.get(p.selected), ratio);
    stats = {
      frame: ++frame,
      elapsed: performance.now() - start,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      ...renderer.info.memory,
    };
    failed = false;
  }
  async function replace(scene, revision, pose, { preserve = true } = {}) {
    const job = ++epoch;
    let next;
    try {
      next = await buildModel(T, scene, revision);
      if (job !== epoch || disposed || lost) {
        next.dispose();
        return false;
      }
      next.scene = scene;
      next.root.environment = env;
      next.transform(pose);
      const box = next.bounds();
      Object.assign(next, next.setup(box));
      const size = box.getSize(new T.Vector3());
      next.span = preserve && current ? current.span : 0.64 * Math.max(size.x, size.y, size.z);
      if (preserve && current) next.center.copy(current.center);
      const p = preserve ? { ...prefs } : initial();
      if (!next.parts.has(p.selected)) {
        p.selected = null;
        p.isolated = false;
      }
      draw(next, pose, p);
      const previous = current;
      current = next;
      lastPose = pose;
      prefs = p;
      previous?.dispose();
      return true;
    } catch (error) {
      next?.dispose();
      if (job === epoch && !disposed) {
        if (current) place(current, prefs, surface.width, surface.height);
        report(error);
      }
      return false;
    }
  }
  function show(pose = lastPose, patch = {}) {
    if (!current || lost || disposed) return false;
    const p = { ...prefs, ...patch };
    if (!current.parts.has(p.selected)) {
      p.selected = null;
      p.isolated = false;
    }
    p.pitch = Math.max(-1.52, Math.min(1.52, p.pitch));
    p.zoom = Math.max(0.05, Math.min(500, p.zoom));
    try {
      draw(current, pose, p);
      lastPose = pose;
      prefs = p;
      return true;
    } catch (error) {
      report(error);
      return false;
    }
  }
  function intersect(u, v) {
    if (!current || failed) return null;
    ray.setFromCamera(new T.Vector2(2 * u - 1, 1 - 2 * v), camera);
    return (
      ray.intersectObjects(
        [...current.parts.values()].filter((o) => o.visible),
        false,
      )[0] ?? null
    );
  }
  function pick(u, v) {
    return intersect(u, v)?.object.userData.id ?? null;
  }
  // Store brush positions in mesh coordinates, even when an ancestor is animated.
  function surfaceHit(u, v) {
    const hit = intersect(u, v);
    if (!hit) return null;
    const object = hit.object;
    const local = object.worldToLocal(hit.point.clone());
    const right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const across = object.worldToLocal(
      hit.point.clone().addScaledVector(right, (camera.right - camera.left) / canvas.clientWidth),
    );
    return { id: object.userData.id, point: local.toArray(), unitsPerPixel: local.distanceTo(across) };
  }
  function focus(id = prefs.selected) {
    if (!current?.parts.has(id)) return false;
    const box = current.bounds(id);
    return show(lastPose, {
      selected: id,
      focus: box.getCenter(new T.Vector3()).toArray(),
      panX: 0,
      panY: 0,
      zoom: current.span / (0.64 * box.getSize(new T.Vector3()).length()),
    });
  }
  function pan(dx, dy) {
    const units = (2 * current.span) / prefs.zoom / Math.min(canvas.clientWidth, canvas.clientHeight);
    return show(lastPose, { panX: prefs.panX - dx * units, panY: prefs.panY + dy * units });
  }
  function reset() {
    const { yaw, pitch, zoom, panX, panY } = initial();
    return show(lastPose, { yaw, pitch, zoom, panX, panY, focus: null, isolated: false });
  }

  // Jitter the area light and subpixel position. The user's canvas, pose and camera stay intact.
  function still({width=1600,height=1200,samples=8,background="#222c39"}={}){
    if(!current||failed||lost||disposed)throw Error("No renderable scene");
    if(![width,height,samples].every(n=>Number.isSafeInteger(n)&&n>0)||width*height>16777216||samples>256||
      Math.max(width,height)>renderer.capabilities.maxTextureSize||!/^#[0-9a-f]{6}$/i.test(background))throw Error("Invalid still settings");
    const result=document.createElement("canvas");
    result.width=width;result.height=height;
    const ctx=result.getContext("2d"), {root,key,r}=current;
    const before=root.background, oldW=surface.width,oldH=surface.height;
    try{
      renderer.setSize(width,height,false);
      root.background=new T.Color(background);
      place(current,prefs,width,height);
      const center=key.position.clone();
      for(let i=0;i<samples;i++){
        const a=i*2.39996323, radius=samples>1?Math.sqrt((i+.5)/samples):0;
        const u=radius*Math.cos(a),v=radius*Math.sin(a);
        key.position.copy(center).addScaledVector(new T.Vector3(Math.cos(prefs.light)*u,v,-Math.sin(prefs.light)*u),r*4*prefs.softness);
        camera.setViewOffset(width,height,u*.48,v*.48,width,height);
        renderer.shadowMap.needsUpdate=true;
        renderer.render(root,camera);
        check();
        ctx.globalAlpha=1/(i+1);
        ctx.drawImage(surface,0,0);
      }
      return result;
    }finally{
      camera.clearViewOffset();
      root.background=before;
      renderer.setSize(oldW,oldH,false);
      place(current,prefs,oldW,oldH);
      renderer.shadowMap.needsUpdate=true;
      renderer.render(root,camera);
    }
  }

  // Diagnostic only. Draw a second, depth-tested ID mask to exclude hidden parts.
  function capture(id, clip) {
    if (failed || !current?.parts.has(id) || lost || disposed) return { ok: false };
    const { root, parts, ground } = current,
      materials = new Map();
    const white = new T.MeshBasicMaterial({ color: 0xffffff }),
      black = new T.MeshBasicMaterial({ color: 0 });
    const visible = ground.visible;
    try {
      draw(current, lastPose, prefs, true);
      const { width, height } = surface;
      function read() {
        const pixels = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        check();
        return pixels;
      }
      const rgba = read();
      for (const [key, obj] of parts) {
        materials.set(obj, obj.material);
        obj.material = key === id ? white : black;
      }
      ground.visible = false;
      renderer.render(root, camera);
      const mask = read();
      let count = 0;
      for (let i = 0; i < mask.length; i += 4) if (mask[i] > 127) count++;
      return {
        ok: true,
        id,
        revision: current.revision,
        clip,
        view: JSON.stringify(prefs),
        frame,
        matrix: parts.get(id).matrixWorld.toArray(),
        time: lastPose.timeMs,
        width,
        height,
        rgba,
        mask,
        visible: count,
      };
    } catch (error) {
      report(error);
      return { ok: false };
    } finally {
      ground.visible = visible;
      for (const [obj, mat] of materials) obj.material = mat;
      white.dispose();
      black.dispose();
    }
  }
  function dispose() {
    disposed = true;
    epoch++;
    surface.removeEventListener("webglcontextlost", contextLost);
    surface.removeEventListener("webglcontextrestored", restore);
    current?.dispose();
    current = null;
    lastPose = null;
    env.dispose();
    renderer.dispose();
  }
  return {
    replace,
    show,
    pick,
    surfaceHit,
    pan,
    focus,
    reset,
    capture,
    still,
    dispose,
    get state() {
      return structuredClone(prefs);
    },
    get stats() {
      return { ...stats };
    },
    get revision() {
      return current?.revision;
    },
  };
}
