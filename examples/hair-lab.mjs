import {freezeGroom, solid, studyScene} from "./study-mesh.mjs";
import * as T from "./three.module.js";
import { defaults, groom, root, segments, windAt } from "./hair-geometry.mjs";

function ribbons(options) {
  const data = groom(options);
  const geometry = new T.BufferGeometry();
  for (const [name, size] of Object.entries({ position: 3, direction: 3, fiber: 4, bend: 2 })) {
    geometry.setAttribute(name, new T.BufferAttribute(data[name], size));
  }
  geometry.setIndex(new T.BufferAttribute(data.index, 1));
  return geometry;
}

// View-facing tapered ribbons. The two highlight bands depend on the fiber
// tangent and eye direction. Pigment and root occlusion vary independently.
function auburn() {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { wind: { value: new T.Vector2() }, sheen: { value: defaults.sheen } },
    vertexShader: `
      attribute vec3 direction;
      attribute vec4 fiber;
      attribute vec2 bend;
      uniform vec2 wind;
      uniform float sheen;
      varying vec3 radiance;
      void main() {
        float t = fiber.w;
        vec3 displacement = vec3(dot(wind,bend), -.42 * dot(wind,bend), .37 * dot(wind, vec2(-bend.y,bend.x)));
        vec3 p = position + displacement;
        vec3 tangent = normalize(direction + displacement * .082 / max(t, .02));
        vec3 eye = normalize(cameraPosition - p);
        vec3 right = normalize(cross(eye, tangent) + vec3(.00001));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p + right * fiber.x, 1.);
        vec3 key = normalize(vec3(-.68,.76,.44));
        vec3 rim = normalize(vec3(.95,.43,-.7));
        float kd = dot(tangent, key);
        float diffuse = sqrt(max(0., 1. - kd*kd));
        float h = dot(tangent, normalize(eye + key)) + .045;
        float h2 = dot(tangent, normalize(eye + rim)) - .09;
        float spec = exp(-95. * h*h) + .27 * exp(-15. * h*h);
        float edge = exp(-62. * h2*h2);
        float outer = smoothstep(.2,.96,fiber.z);
        float light = (.15 + .85 * smoothstep(.0,.29,t)) * (.39 + .61 * outer);
        float shade = light * fiber.y * fiber.y;
        vec3 base = mix(vec3(.09,.013,.006), vec3(.54,.12,.026), (diffuse*.68 + .32*t));
        radiance = shade * (base + sheen * (vec3(1.15,.66,.35)*spec + vec3(.92,.40,.13)*edge));
      }`,
    fragmentShader: `
      varying vec3 radiance;
      void main() {
        gl_FragColor = vec4(radiance,1.);
        #include <colorspace_fragment>
      }`,
  });
}

function studio(scene) {
  const backdrop = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    depthTest: false, depthWrite: false,
    vertexShader: `varying vec2 coord;
      void main() {
        coord = position.xy;
        gl_Position = vec4(coord,0.,1.);
      }`,
    fragmentShader: `varying vec2 coord;
      void main() {
        vec2 delta = coord - vec2(-.23,.18);
        float halo = exp(-1.75*dot(delta,delta));
        gl_FragColor = vec4(vec3(.004,.005,.007) + vec3(.028,.032,.038)*halo,1.);
        #include <colorspace_fragment>
      }`,
  }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1;
  scene.add(backdrop, new T.HemisphereLight(0xffefdf, 0x655965, 1.4));
  for (const [x, y, z, color] of [[-3, 4, 3, 0xffdfba], [3, 2, -1, 0xbce4ff]]) {
    const light = new T.DirectionalLight(color, 3.4);
    light.position.set(x, y, z);
    scene.add(light);
  }
  // Small turned sample holder with a dark inset and thin copper retaining bands.
  const metal = new T.MeshStandardMaterial({ color: 0xb96f3c, roughness: .31, metalness: .63 });
  const inset = new T.MeshStandardMaterial({ color: 0x39353b, roughness: .42, metalness: .47 });
  function ring(y, height, radius, material) {
    const mesh = new T.Mesh(new T.CylinderGeometry(radius, radius, height, 80), material);
    mesh.position.set(root.x, root.y + y, 0);
    scene.add(mesh);
  }
  ring(-.17, .345, .254, inset);
  ring(-.021, .055, .271, metal);
  ring(-.076, .009, .259, metal);
  ring(-.284, .009, .259, metal);
  ring(-.326, .041, .271, metal);
}

export function mount({ canvas, panel, status }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  const camera = new T.PerspectiveCamera(32, 1, .1, 40);
  const scene = new T.Scene();
  studio(scene);
  const tuft = new T.Mesh(ribbons(defaults), auburn());
  scene.add(tuft);
  const options = { ...defaults };
  const events = new AbortController();
  const listen = (target, type, fn) => target.addEventListener(type, fn, { signal: events.signal });
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let paused = motion.matches, elapsed = 0, timestamp, frame, dirty = false, disposed = false;
  let yaw = 0, pitch = .14, zoom = 1, drag;

  panel.innerHTML = `
    <h2>Hair Lab</h2>
    <p>Drag to orbit. Use arrow keys to turn and + or − to zoom.</p>
    <fieldset><legend>Groom</legend>
      <p></p>
    </fieldset>
    <fieldset><legend>Light &amp; motion</legend>
      <button id="hair-pause" type="button"></button>
    </fieldset>
    <p>Each strand grows from a fixed root. A damped spring estimates bending in gusts. Highlights follow the strand direction. This synthetic study omits collisions and measured hair data.</p>`;
  const groups = panel.querySelectorAll("fieldset");
  const toggle = panel.querySelector("#hair-pause");
  const controls = [];
  for (const [name, label, group] of [["curl", "Curl", 0], ["spread", "Spread", 0], ["sheen", "Sheen", 1], ["wind", "Wind", 1]]) {
    const row = document.createElement("label");
    row.htmlFor = "hair-" + name;
    const input = document.createElement("input");
    input.type = "range";
    input.id = row.htmlFor;
    input.min = 0;
    input.max = 100;
    const value = document.createElement("output");
    value.htmlFor.add(input.id);
    row.append(label, value, input);
    groups[group].insertBefore(row, group ? toggle : groups[group].querySelector("p"));
    controls.push(() => {
      input.value = Math.round(options[name] * 100);
      value.value = input.value + "%";
    });
    listen(input, "input", () => {
      options[name] = input.valueAsNumber / 100;
      value.value = input.value + "%";
      if (!group) dirty = true;
      schedule();
    });
  }
  const info = groups[0].querySelector("p");
  info.textContent = defaults.count.toLocaleString("en-US") + " fibers · " + segments + " segments each";
  function refresh() {
    for (const sync of controls) sync();
    toggle.textContent = paused ? "Resume wind" : "Pause wind";
  }
  function draw() {
    if (dirty) {
      tuft.geometry.dispose();
      tuft.geometry = ribbons(options);
      dirty = false;
    }
    const distance = 5.4 / (zoom * Math.min(1, camera.aspect));
    camera.position.set(.15 + distance * Math.sin(yaw) * Math.cos(pitch),
      .1 + distance * Math.sin(pitch), distance * Math.cos(yaw) * Math.cos(pitch));
    camera.lookAt(.15, .1, 0);
    tuft.material.uniforms.wind.value.set(...windAt(elapsed, options.wind));
    tuft.material.uniforms.sheen.value = options.sheen;
    renderer.render(scene, camera);
  }
  function schedule() {
    if (disposed || frame || document.hidden || !canvas.clientWidth || !canvas.clientHeight) return;
    frame = requestAnimationFrame(now => {
      frame = undefined;
      if (disposed || document.hidden || !canvas.clientWidth || !canvas.clientHeight) return;
      const playing = !paused && options.wind > 0;
      if (playing && timestamp !== undefined) elapsed += Math.min(.08, (now - timestamp) / 1000);
      timestamp = playing ? now : undefined;
      draw();
      if (playing) schedule();
    });
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || disposed) return;
    const scale = Math.min(devicePixelRatio, 2, 2560 / Math.max(w, h));
    renderer.setSize(Math.round(w * scale), Math.round(h * scale), false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    schedule();
  }
  function orbit(dx, dy, factor = 1) {
    yaw += dx;
    pitch = T.MathUtils.clamp(pitch + dy, -1.38, 1.38);
    zoom = T.MathUtils.clamp(zoom * factor, .72, 2.7);
    schedule();
  }
  listen(canvas, "pointerdown", e => {
    if (e.button !== 0 || drag) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    drag = e;
  });
  listen(canvas, "pointermove", e => {
    if (drag?.pointerId !== e.pointerId) return;
    orbit((drag.clientX - e.clientX) * .009, (e.clientY - drag.clientY) * .009);
    drag = e;
  });
  listen(canvas, "lostpointercapture", e => {
    if (e.pointerId === drag?.pointerId) drag = undefined;
  });
  listen(canvas, "wheel", e => {
    if (e.ctrlKey) return;
    e.preventDefault();
    orbit(0, 0, Math.exp(-Math.sign(e.deltaY) * .1));
  });
  listen(canvas, "keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const moves = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, .12],
      ArrowDown: [0, -.12], "+": [0, 0, 1.12], "=": [0, 0, 1.12], "-": [0, 0, 1 / 1.12] };
    if (!Object.hasOwn(moves, e.key)) return;
    e.preventDefault();
    orbit(...moves[e.key]);
  });
  listen(toggle, "click", () => {
    paused = !paused;
    timestamp = undefined;
    refresh();
    schedule();
    status(paused ? "Wind paused." : options.wind ? "Wind resumed." : "Raise Wind to start motion.");
  });
  listen(document, "visibilitychange", schedule);
  listen(motion, "change", () => {
    if (motion.matches) {
      paused = true;
      refresh();
      schedule();
    }
  });
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  refresh();
  resize();
  draw();
  status("Hair Lab · Procedural auburn tuft");
  return {
    reset() {
      Object.assign(options, defaults);
      dirty = true;
      yaw = elapsed = 0;
      zoom = 1;
      pitch = .14;
      timestamp = undefined;
      paused = motion.matches;
      refresh();
      schedule();
      status("Groom and camera reset.");
    },
    freeze() {
      const fibers=freezeGroom(groom(options),segments,windAt(elapsed,options.wind),options.sheen,.05);
      const base=scene.children.filter(m=>m.material?.isMeshStandardMaterial)
        .map((m,i)=>solid(m,"mount-"+i,i?"Band "+i:"Holder",.05));
      return studyScene([...fibers,...base]);
    },
    exportPNG() {
      draw();
      const link = document.createElement("a");
      link.download = "foundry-hair-lab.png";
      link.href = canvas.toDataURL("image/png");
      link.click();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      if (drag && canvas.hasPointerCapture(drag.pointerId)) canvas.releasePointerCapture(drag.pointerId);
      observer.disconnect();
      events.abort();
      const materials = new Set();
      scene.traverse(node => {
        node.geometry?.dispose();
        if (node.material) materials.add(node.material);
      });
      for (const material of materials) material.dispose();
      renderer.resetState();
      renderer.dispose();
      panel.replaceChildren();
    },
  };
}
