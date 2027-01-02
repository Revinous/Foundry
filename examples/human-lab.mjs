import {solid, studyScene} from "./study-mesh.mjs";
import * as T from "./three.module.js";
import {sculptBust} from "./human-geometry.mjs";

const finishes = {
  Alabaster: [0xe7cfb9, 0],
  Terracotta: [0xba6243, .04],
  Celadon: [0x81b9aa, .12],
  Bronze: [0xb08353, .61]
};

export function mount({canvas, panel, status}) {
  const events = new AbortController();
  const on = (target, type, fn) => target.addEventListener(type, fn, {signal:events.signal});
  const renderer = new T.WebGLRenderer({canvas, antialias:true});
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(24, 1, .1, 50);
  const backdrop = document.createElement("canvas");
  backdrop.width = backdrop.height = 512;
  const ctx = backdrop.getContext("2d");
  const halo = ctx.createRadialGradient(203, 189, 30, 256, 256, 351);
  halo.addColorStop(0, "#454b50");
  halo.addColorStop(1, "#0d1015");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 512, 512);
  scene.background = new T.CanvasTexture(backdrop);
  scene.background.colorSpace = T.SRGBColorSpace;

  const group = new T.Group();
  scene.add(group);
  const skin = new T.MeshStandardMaterial({vertexColors:true});
  const geometry = new T.BufferGeometry();
  const bust = new T.Mesh(geometry, skin);
  bust.castShadow = bust.receiveShadow = true;
  group.add(bust);
  for (const [y, h, radius, color] of [
    [-1.91, .09, 1.20, 0x343234], [-1.965, .02, 1.19, 0xd7a65a],
    [-2.01, .07, 1.21, 0x232429]
  ]) {
    const base = new T.Mesh(new T.CylinderGeometry(radius, radius, h, 128),
      new T.MeshStandardMaterial({color, metalness:.4, roughness:.34}));
    base.scale.z = .65;
    base.position.set(0, y, -.09);
    base.receiveShadow = true;
    group.add(base);
  }
  const key = new T.DirectionalLight(0xffeccd);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {left:-2.6, right:2.6, top:2.6, bottom:-2.6, near:.1, far:12});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = .006;
  const rim = new T.DirectionalLight(0xb6dcff, 3.6);
  rim.position.set(1.6, .6, -1.8);
  scene.add(key, rim, new T.HemisphereLight(0xffffff, 0xada3a3, .64));

  let yaw, pitch, zoom, drag, frame, dirty, disposed = false;
  const controls = {};
  function render() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (dirty) {
      const {positions, colors, indices} = sculptBust(controls);
      if (!geometry.index) {
        geometry.setIndex(indices);
        geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
        geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
      } else {
        for (const [name, data] of [["position", positions], ["color", colors]]) {
          const attribute = geometry.getAttribute(name);
          attribute.array.set(data);
          attribute.needsUpdate = true;
        }
      }
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      dirty = false;
    }
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    const scale = Math.min(devicePixelRatio, 2, 2400/Math.max(w,h));
    const width = Math.ceil(w*scale), height = Math.ceil(h*scale);
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
    camera.aspect = w/h;
    camera.zoom = zoom*Math.min(1, camera.aspect/.74);
    camera.updateProjectionMatrix();
    camera.position.set(0, -.34, 9.35);
    group.rotation.set(pitch, yaw, 0, "XYZ");
    const [color, metalness] = finishes[controls.finish];
    skin.color.setHex(color);
    skin.metalness = metalness;
    skin.roughness = controls.roughness/100;
    const angle = controls.azimuth*Math.PI/180;
    key.position.set(4*Math.sin(angle), 3.5, 4*Math.cos(angle));
    key.intensity = controls.intensity/25;
    renderer.render(scene, camera);
  }
  function request() {
    if (!disposed && !frame) frame = requestAnimationFrame(render);
  }
  function orbit(dx, dy, dz = 1) {
    yaw += dx;
    pitch = T.MathUtils.clamp(pitch + dy, -.72, .72);
    zoom = T.MathUtils.clamp(zoom*dz, .7, 2.6);
    request();
  }
  on(canvas, "pointerdown", e => {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(e.pointerId);
    drag = e;
  });
  on(canvas, "pointermove", e => {
    if (drag?.pointerId !== e.pointerId) return;
    orbit((e.clientX - drag.clientX)*.009, (e.clientY - drag.clientY)*.009);
    drag = e;
  });
  on(canvas, "lostpointercapture", () => { drag = null; });
  on(canvas, "wheel", e => {
    if (e.ctrlKey) return;
    e.preventDefault();
    orbit(0, 0, Math.exp(-.001*e.deltaY));
  });
  on(canvas, "keydown", e => {
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    const moves = {ArrowLeft:[-.13,0], ArrowRight:[.13,0], ArrowUp:[0,-.10],
      ArrowDown:[0,.10], "+":[0,0,1.1], "=":[0,0,1.1], "-":[0,0,.91]};
    if (!Object.hasOwn(moves, e.key)) return;
    e.preventDefault();
    orbit(...moves[e.key]);
  });

  function add(parent, tag, text = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  }
  panel.replaceChildren();
  add(panel, "h2", "Human Studio");
  add(panel, "p", "Drag or use the arrow keys to orbit. Scroll or press + and − to zoom.");
  const defaults = [];
  function section(title) {
    const group = add(panel, "fieldset");
    add(group, "legend", title);
    return group;
  }
  const anatomy = section("Anatomy");
  function range(parent, name, title, value, min = -100, max = 100, unit = "%") {
    const label = add(parent, "label", title);
    const readout = add(label, "output");
    const input = add(label, "input");
    Object.assign(input, {type:"range", name, min, max, value});
    input.id = label.htmlFor = "human-" + name;
    readout.htmlFor.add(input.id);
    input.setAttribute("aria-label", title);
    function change() {
      const n = input.valueAsNumber;
      readout.value = n + unit;
      controls[name] = parent === anatomy ? n/100 : n;
      if (parent === anatomy) dirty = true;
    }
    defaults.push(() => { input.value = value; change(); });
    on(input, "input", () => { change(); request(); });
  }
  range(anatomy, "jaw", "Jaw width", 0);
  range(anatomy, "cheeks", "Cheekbones", 12);
  range(anatomy, "bridge", "Nose projection", 0);
  range(anatomy, "smile", "Mouth corners", 15);
  const surface = section("Surface");
  const finish = add(add(surface, "label", "Finish"), "select");
  finish.name = "finish";
  for (const name of Object.keys(finishes)) add(finish, "option", name);
  on(finish, "change", () => { controls.finish = finish.value; request(); });
  range(surface, "roughness", "Roughness", 54, 12);
  const lighting = section("Key light");
  range(lighting, "azimuth", "Azimuth", -48, -140, 140, "°");
  range(lighting, "intensity", "Intensity", 90, 0, 180);
  add(panel, "p", "An original procedural sculpture. Curved sections and symmetric relief approximate the features and closed lids. Proportions are artistic estimates.");

  function reset() {
    yaw = -.39;
    pitch = -.025;
    zoom = 1;
    controls.finish = finish.value = "Alabaster";
    defaults.forEach(fn => fn());
    render();
    status("Sculpture, lighting and camera reset.");
  }
  reset();
  status("Human Studio · Procedural portrait");
  const observer = new ResizeObserver(request);
  observer.observe(canvas);
  return {
    reset,
    freeze() {
      render();
      return studyScene(group.children.map((mesh,i)=>solid(mesh,"bust-"+i,
        ["Sculpture","Plinth","Inlay","Foot"][i],.1)));
    },
    exportPNG() {
      render();
      const link = document.createElement("a");
      link.download = "foundry-portrait.png";
      link.href = canvas.toDataURL("image/png");
      link.click();
      status("Portrait PNG download requested.");
    },
    dispose() {
      disposed = true;
      if (drag && canvas.hasPointerCapture(drag.pointerId)) canvas.releasePointerCapture(drag.pointerId);
      observer.disconnect();
      events.abort();
      cancelAnimationFrame(frame);
      for (const mesh of group.children) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      scene.background.dispose();
      key.shadow.dispose();
      renderer.resetState();
      renderer.dispose();
      panel.replaceChildren();
    }
  };
}
