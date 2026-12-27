import { buildModel, studio } from "./resources.mjs";
import { createCinema } from "./cinema.mjs";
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
  let cinema;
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
    cinema?.dispose();
    cinema = undefined;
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
    for (const [id, obj] of model.parts)
      obj.visible = !obj.userData.hidden && (!p.isolated || id === p.selected);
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
  function check(wireframe = false) {
    if (shaderError || renderer.info.programs.some((program) => program.diagnostics?.runnable === false))
      throw new Error("Shader compilation failed");
    if (lost || gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error("Graphics device failed");
    if (wireframe ? !renderer.info.render.lines : !renderer.info.render.triangles)
      throw new Error(wireframe ? "No edges drawn" : "No triangles drawn");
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
      renderer.shadowMap.needsUpdate || model !== current ||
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
    if (p.selected && model.parts.get(p.selected)?.visible) mark(model.parts.get(p.selected), ratio);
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

  // Sparse area samples cast a separate silhouette per sample. Use a single
  // filtered light for quick inspection. Dense renders still integrate the disk.
  function still({width=1600,height=1200,samples=8,background="#222c39"}={}){
    if(!current||failed||lost||disposed)throw Error("No renderable scene");
    if(![width,height,samples].every(n=>Number.isSafeInteger(n)&&n>0)||width*height>16777216||samples>256||
      Math.max(width,height)>renderer.capabilities.maxTextureSize||!/^#[0-9a-f]{6}$/i.test(background))throw Error("Invalid still settings");
    const result=document.createElement("canvas");
    result.width=width;result.height=height;
    const ctx=result.getContext("2d"), {root,key,r}=current;
    const before=root.background, oldW=surface.width,oldH=surface.height;
    const radiusBefore=key.shadow.radius;
    const area=samples>=16 && prefs.softness>0;
    let centeredShadow=false;
    try{
      renderer.setSize(width,height,false);
      root.background=new T.Color(background);
      place(current,prefs,width,height);
      const center=key.position.clone();
      if(!area) key.shadow.radius=radiusBefore+Math.max(0,Math.min(3, prefs.softness*10));
      for(let i=0;i<samples;i++){
        const a=i*2.39996323, radius=samples>1?Math.sqrt((i+.5)/samples):0;
        const u=radius*Math.cos(a),v=radius*Math.sin(a);
        if(area)key.position.copy(center).addScaledVector(new T.Vector3(Math.cos(prefs.light)*u,v,-Math.sin(prefs.light)*u),r*4*prefs.softness);
        camera.setViewOffset(width,height,u*.48,v*.48,width,height);
        renderer.shadowMap.needsUpdate=area || i===0;
        renderer.render(root,camera);
        check();
        centeredShadow=!area;
        ctx.globalAlpha=1/(i+1);
        ctx.drawImage(surface,0,0);
      }
      return result;
    }finally{
      key.shadow.radius=radiusBefore;
      camera.clearViewOffset();
      root.background=before;
      renderer.setSize(oldW,oldH,false);
      place(current,prefs,oldW,oldH);
      renderer.shadowMap.needsUpdate=!centeredShadow;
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
  // Sample the same poses as the film. Fit the union once so a moving part
  // never appears stationary because the camera refitted at every sample.
  function inspectFrames(frames, ids, { yaw = 0, pitch = 0, zoom = 1, wireframe = false } = {}) {
    if (!current || disposed || lost || !frames.length || frames.length > 6 ||
        frames.some(f => f.revision !== current.revision))
      throw Error("Expected one to six frames of this scene");
    if (![yaw,pitch,zoom].every(Number.isFinite) || Math.abs(yaw) > 360 || Math.abs(pitch) > 90 ||
        zoom < 0.05 || zoom > 8 || typeof wireframe !== "boolean")
      throw Error("Invalid inspection camera");
    const selected = new Set(ids);
    const { root, parts, ground } = current;
    if (!selected.size || [...selected].some(id => !parts.has(id))) throw Error("Unknown inspection node");
    const box = new T.Box3(), eye = new T.OrthographicCamera();
    const lines = wireframe ? new T.MeshBasicMaterial({
      wireframe: true, color: 0x8ee3ff, toneMapped: false,
    }) : null;
    const override = root.overrideMaterial, width = surface.width, height = surface.height;
    try {
      for (const frame of frames) {
        current.transform(frame.pose);
        for (const id of selected) {
          const obj = parts.get(id);
          if (obj.userData.hidden) throw Error("Requested inspection part hidden at this frame");
          box.expandByObject(obj);
        }
      }
      const r = box.getSize(new T.Vector3()).length() / 2;
      if (!Number.isFinite(r) || !r) throw Error("No measurable inspection bounds");
      const target = box.getCenter(new T.Vector3()), half = 1.1 * r / zoom;
      Object.assign(eye, {
        left: -half * 16 / 9, right: half * 16 / 9, top: half, bottom: -half, near: r, far: 5 * r,
      });
      const rad = Math.PI / 180;
      eye.position.setFromSphericalCoords(3 * r, (90 - pitch) * rad, yaw * rad).add(target);
      eye.lookAt(target);
      eye.updateProjectionMatrix();
      renderer.setSize(480, 270, false);
      place(current, initial(), 480, 270);
      ground.visible = false;
      root.overrideMaterial = lines;
      for (const [id, obj] of parts) obj.visible = selected.has(id);
      return frames.map(frame => {
        current.transform(frame.pose);
        renderer.shadowMap.needsUpdate = true;
        shaderError = false;
        renderer.render(root, eye);
        check(wireframe);
        if (gl.drawingBufferWidth !== 480 || gl.drawingBufferHeight !== 270)
          throw Error("Inspection resolution unavailable");
        const snapshot = document.createElement("canvas");
        snapshot.width = 480;
        snapshot.height = 270;
        const ctx = snapshot.getContext("2d");
        ctx.fillStyle = "#192030";
        ctx.fillRect(0,0,480,270);
        ctx.drawImage(surface,0,0);
        return snapshot;
      });
    } finally {
      root.overrideMaterial = override;
      lines?.dispose();
      renderer.setSize(width, height, false);
      current.transform(lastPose);
      place(current, prefs, width, height);
      renderer.shadowMap.needsUpdate = true;
    }
  }

  // A production viewport starts from replace(scene, digest, rest, {preserve:false}).
  // Keep projection, frame size and background independent of preview layout and DPI.
  const lens = new T.PerspectiveCamera();
  function cameraFor(frame, width, height) {
    const { r, center } = current;
    const { aim, lens: mm, yaw, pitch, distance } = frame.camera;
    const rad = Math.PI / 180;
    const target = new T.Vector3(...aim).multiplyScalar(r).add(center);
    lens.fov = 2 * Math.atan(12 / mm) / rad;
    lens.aspect = width / height;
    lens.near = .001 * r;
    lens.far = r * (distance + Math.hypot(...aim) + 100);
    lens.position.setFromSphericalCoords(distance * r, (90 - pitch) * rad, yaw * rad).add(target);
    lens.lookAt(target);
    lens.updateProjectionMatrix();
    return lens;
  }
  function filmFrame(frame, width, height) {
    if (!current || disposed || lost || current.revision !== frame.revision)
      throw Error("Film viewport unavailable or scene changed");
    if (![width, height].every(n => Number.isInteger(n) && n > 0) ||
        width * 9 !== height * 16 || width * height > 16777216)
      throw Error("Expected a 16:9 film frame");
    if (surface.width !== width || surface.height !== height) renderer.setSize(width, height, false);
    if (frame.look) {
      shaderError = false;
      cinema ??= createCinema(T, renderer);
      cinema.draw(current, frame, width, height, cameraFor, check);
      if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height)
        throw Error("Film resolution unavailable");
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      screen.drawImage(surface, 0, 0);
      return canvas;
    }
    const { root } = current;
    cameraFor(frame, width, height);
    current.transform(frame.pose);
    place(current, { ...initial(), isolated: false }, width, height);
    renderer.shadowMap.needsUpdate = true;
    shaderError = false;
    renderer.render(root, lens);
    check();
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height)
      throw Error("Film resolution unavailable");
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const bg = screen.createRadialGradient(width / 2, height * .42, 0, width / 2, height * .42, width * .63);
    bg.addColorStop(0, "#343949");
    bg.addColorStop(1, "#0b0c11");
    screen.fillStyle = bg;
    screen.fillRect(0, 0, width, height);
    screen.drawImage(surface, 0, 0);
    // The next ordinary frame must rebuild its own shadows.
    renderer.shadowMap.needsUpdate = true;
    return canvas;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    epoch++;
    surface.removeEventListener("webglcontextlost", contextLost);
    surface.removeEventListener("webglcontextrestored", restore);
    current?.dispose();
    current = null;
    lastPose = null;
    cinema?.dispose();
    env.dispose();
    renderer.dispose();
    // Only the renderer's private surface belongs to this viewport. A long
    // review can otherwise leave one context per draft pending collection.
    surface.width = surface.height = 1;
    if (!gl.isContextLost()) renderer.forceContextLoss?.();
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
    inspectFrames,
    filmFrame,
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
