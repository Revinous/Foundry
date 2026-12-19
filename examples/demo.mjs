import * as T from "./three.module.js";
import { editMotion } from "./author.mjs";
import {
  createMotionPlayer,
  applyEdits,
  compileSampler,
  sceneDigest,
  parseScene,
  importGLB,
  exportGLB,
} from "./dist/index.js";
import { balance, finishEdit } from "./balance.mjs";
import { createViewport, sampleMotion } from "./viewer/three.mjs";

const $ = (s) => document.querySelector(s);
const canvas = $("canvas"),
  seek = $("#seek"),
  play = $("#play");
const palette = { copper: [0.83, 0.25, 0.09], jade: [0.035, 0.46, 0.31], cobalt: [0.045, 0.15, 0.86] };
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
let view,
  scene,
  digest,
  sample,
  clip,
  active = "copper",
  isSample = false,
  parts = [],
  materials,
  meshes;
let busy = false,
  time = 0,
  frame,
  previous,
  extremes;
const hex = (m) => "#" + new T.Color(...m.baseColor).getHexString().toUpperCase();
const label = (o) => o.name || o.id;
function error(message) {
  playback(false);
  $("#alert").hidden = false;
  $("#alert").textContent = message + (digest ? " · Retained " + digest.slice(0, 12) : "");
}
let undo, player, operation, follow;
const normalHint = $("#hint").textContent;
async function connect() {
  player = operation = undefined;
  const source = clip;
  $("#hint").textContent = normalHint;
  if (source?.motion?.driver !== "event") return;
  const next = await createMotionPlayer(scene, source.id);
  if (clip !== source) return;
  player = next;
  $("#hint").textContent = "Select a moving part to travel · Clear to return";
}
function selectionEvent(id) {
  if (!player || reduce.matches) return;
  const moving = new Set(clip.motion.joints.map((j) => j.nodeId));
  const parents = new Map(scene.nodes.map((n) => [n.id, n.parentId]));
  while (id && !moving.has(id)) id = parents.get(id);
  if (!!id === !!operation) return;
  playback(false);
  const sequence = player.nextSequence,
    atMs = performance.now();
  operation ??= "selection-" + sequence;
  player.accept({ kind: id ? "start" : "finish", operation, atMs, sequence, id: String(sequence) });
  if (!id) operation = undefined;
  function update() {
    const pose = player.sample(performance.now());
    time = pose.timeMs;
    if (!view.show(pose)) return;
    clock();
    if (operation ? time < clip.durationMs : time > 0) follow = requestAnimationFrame(update);
  }
  follow = requestAnimationFrame(update);
}
function playback(on) {
  cancelAnimationFrame(follow);
  cancelAnimationFrame(frame);
  previous = undefined;
  frame = on && clip ? requestAnimationFrame(tick) : undefined;
  play.textContent = frame === undefined ? "Play" : "Pause";
}
function tick(now) {
  if (previous !== undefined) time += now - previous;
  previous = now;
  if (time >= clip.durationMs) {
    if (clip.loop) time %= clip.durationMs;
    else {
      time = clip.durationMs;
      playback(false);
    }
  }
  render();
  if (frame !== undefined) frame = requestAnimationFrame(tick);
}
function clock() {
  seek.value = time;
  $("output").value = clip ? (time / 1000).toFixed(2) + " s" : "Static";
  seek.setAttribute("aria-valuetext", $("output").value);
}
function render() {
  if (view.show(sample(time))) clock();
}
function jump(t) {
  playback(false);
  time = t;
  render();
}
play.onclick = () => {
  if (time >= clip.durationMs) time = 0;
  playback(frame === undefined);
};
seek.oninput = () => jump(+seek.value);
reduce.onchange = () => {
  if (reduce.matches) playback(false);
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) playback(false);
});

function timeline() {
  $("#clip").replaceChildren(...scene.clips.map((c) => new Option(label(c), c.id)));
  $("#clip").hidden = scene.clips.length < 2;
  if (clip) $("#clip").value = clip.id;
  seek.disabled = play.disabled = !clip;
  seek.max = clip?.durationMs ?? 1;
  extremes = clip ? sampleMotion(scene, clip, sample).peak : null;
  $("#extrema").hidden = !extremes;
  for (const side of ["low", "high"])
    if (extremes) {
      const button = $("#" + side);
      button.title =
        "Sampled " +
        extremes.axis.toUpperCase() +
        " " +
        side +
        " · " +
        extremes.id +
        " · " +
        (extremes[side] / 1000).toFixed(2) +
        " s";
      button.onclick = () => jump(extremes[side]);
    }
  clock();
}
$("#clip").onchange = async (e) => {
  playback(false);
  clip = scene.clips.find((c) => c.id === e.target.value);
  sample = compileSampler(scene, clip.id);
  time = 0;
  timeline();
  render();
  await connect();
};

function inspect() {
  const { selected, isolated } = view.state;
  const n = parts.find((n) => n.id === selected);
  $("#component").textContent = n ? label(n) : "Select a component";
  $("#identity").textContent = n
    ? n.id + " · " + (meshes.get(n.meshId).indices.length / 3).toLocaleString() + " triangles"
    : "Pick a surface or choose from the list.";
  $("#focus").disabled = $("#isolate").disabled = $("#clear").disabled = !n;
  $("#isolate").setAttribute("aria-pressed", String(isolated));
  $("#material").hidden = !n;
  if (n) {
    const m = materials.get(n.materialId);
    $("#name").textContent = label(m);
    $("#name").title = m.id;
    $("#hex").textContent = hex(m) + (m.baseColorPng ? " · RGB texture" : "");
    $("#color").style.backgroundColor = hex(m);
    for (const [field, value] of [
      ["#metal", m.metallic],
      ["#rough", m.roughness],
    ]) {
      $(field).textContent = value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
      $(field).title = value.toString();
    }
  }
  for (const b of $("#parts").children) b.setAttribute("aria-pressed", String(b.dataset.id === selected));
  for (const b of document.querySelectorAll(".swatch"))
    b.setAttribute("aria-pressed", String(active === b.id));
}
function stored() {
  try {
    localStorage.setItem("foundry.selection." + digest, view.state.selected ?? "");
  } catch {}
}
function reveal() {
  const list = $("#parts"),
    button = list.querySelector('[aria-pressed="true"]');
  if (!button) return;
  const rect = button.getBoundingClientRect(),
    outer = list.getBoundingClientRect();
  if (rect.top < outer.top || rect.bottom > outer.bottom)
    list.scrollTop += rect.top - outer.top - list.clientHeight / 2;
}
function select(id) {
  if (!view.show(undefined, { selected: id })) return;
  if (id && $("#search").value && ![...$("#parts").children].some((b) => b.dataset.id === id)) {
    $("#search").value = "";
    populate();
  }
  inspect();
  reveal();
  stored();
  selectionEvent(id);
}
function populate() {
  const filter = $("#search").value.toLowerCase();
  const items = parts.filter((n) => (label(n) + " " + n.id).toLowerCase().includes(filter));
  $("#count").textContent = items.length;
  $("#parts").replaceChildren(
    ...items.map((n) => {
      const b = document.createElement("button");
      b.dataset.id = n.id;
      b.textContent = label(n);
      b.title = n.id;
      b.style.setProperty("--chip", hex(materials.get(n.materialId)));
      b.onclick = () => select(n.id);
      b.ondblclick = () => view.focus(n.id);
      return b;
    }),
  );
  inspect();
}
$("#search").oninput = populate;
$("#parts").onkeydown = (e) => {
  const b =
    e.key === "ArrowDown"
      ? e.target.nextElementSibling
      : e.key === "ArrowUp"
        ? e.target.previousElementSibling
        : null;
  if (b) {
    e.preventDefault();
    b.focus();
    b.click();
  }
};
$("#focus").onclick = () => view.focus();
$("#isolate").onclick = () => {
  view.show(undefined, { isolated: !view.state.isolated });
  inspect();
};
$("#clear").onclick = () => select(null);
$("#reset").onclick = () => {
  view.reset();
  inspect();
};
for (const prop of ["light", "exposure"])
  $("#" + prop).oninput = (e) => view.show(undefined, { [prop]: +e.target.value });
function zoom(factor) {
  view.show(undefined, { zoom: view.state.zoom * factor });
}
$("#in").onclick = () => zoom(1.25);
$("#out").onclick = () => zoom(0.8);
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom(Math.exp(-Math.sign(e.deltaY) * 0.14));
};
function orbit(dx, dy) {
  const { yaw, pitch } = view.state;
  view.show(undefined, { yaw: yaw - dx * 0.009, pitch: pitch + dy * 0.009 });
}
let drag;
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onpointerdown = (e) => {
  if (!scene || !e.isPrimary) return;
  canvas.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button !== 0, moved: false };
};
canvas.onpointermove = (e) => {
  if (!drag || !canvas.hasPointerCapture(e.pointerId)) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  drag.moved = true;
  drag.x = e.clientX;
  drag.y = e.clientY;
  if (drag.pan) view.pan(dx, dy);
  else orbit(dx, dy);
};
canvas.onpointercancel = () => (drag = null);
canvas.onpointerup = (e) => {
  if (!drag || !canvas.hasPointerCapture(e.pointerId)) return;
  if (!drag.moved && !drag.pan) {
    const box = canvas.getBoundingClientRect();
    select(view.pick((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height));
  }
  drag = null;
};
canvas.ondblclick = () => view.focus();
canvas.onkeydown = (e) => {
  if (!scene) return;
  const dir = { ArrowLeft: [-14, 0], ArrowRight: [14, 0], ArrowUp: [0, -14], ArrowDown: [0, 14] }[e.key];
  if (dir) e.shiftKey ? view.pan(...dir) : orbit(...dir);
  else if (e.key === "Home") $("#reset").click();
  else if (e.key === "Escape") select(null);
  else if (e.key.toLowerCase() === "f") view.focus();
  else if (e.key === "+" || e.key === "=" || e.key === "-") zoom(e.key === "-" ? 0.8 : 1.25);
  else if (e.key === "[" || e.key === "]") {
    const i = parts.findIndex((n) => n.id === view.state.selected);
    select(
      parts[((i < 0 && e.key === "[" ? 0 : i) + (e.key === "]" ? 1 : -1) + parts.length) % parts.length].id,
    );
  } else return;
  e.preventDefault();
};

$("#motion").onclick = () => {
  if (busy) return;
  playback(false);
  const title = $("#title").textContent;
  editMotion({
    scene,
    clip,
    digest,
    selected: view.state.selected,
    commit: async (next, id) => {
      const previous = { scene, id: clip?.id };
      if (!(await load(next, title, isSample, true, id))) throw Error("Could not display motion");
      undo = previous;
    },
    undo:
      undo &&
      (async () => {
        if (!(await load(undo.scene, title, isSample, true, undo.id)))
          throw Error("Could not restore motion");
        undo = undefined;
      }),
  });
};
async function load(next, title, example, edit = false, authoredId) {
  const resume = edit && frame !== undefined;
  playback(false);
  const hash = await sceneDigest(next),
    nextClip = edit ? next.clips.find((c) => c.id === (authoredId ?? clip?.id)) : next.clips[0];
  const at = compileSampler(next, nextClip?.id ?? null);
  const t = edit && !authoredId && nextClip ? time : 0;
  if (!(await view.replace(next, hash, at(t), { preserve: edit }))) return false;
  undo = undefined;
  $("#motion").disabled = !next.nodes.length;
  scene = next;
  digest = hash;
  clip = nextClip;
  sample = at;
  time = t;
  isSample = example;
  materials = new Map(next.materials.map((m) => [m.id, m]));
  meshes = new Map(next.meshes.map((m) => [m.id, m]));
  parts = next.nodes.filter((n) => n.meshId);
  let selected = edit ? view.state.selected : example ? "weight" : null;
  if (!edit)
    try {
      selected = localStorage.getItem("foundry.selection." + hash) ?? selected;
    } catch {}
  if (!view.show(undefined, { selected: selected || null })) return false;
  $("#title").textContent = title;
  $("#palette").hidden = !example;
  $("#sample").hidden = example;
  $("#alert").hidden = true;
  $("#export").disabled = false;
  $("#status").textContent = "Scene revision";
  $("code").textContent = hash.slice(0, 12);
  for (const key of ["light", "exposure"]) $("#" + key).value = view.state[key];
  $("#search").value = "";
  populate();
  $("#parts").scrollTop = 0;
  reveal();
  timeline();
  stored();
  await connect();
  playback(edit ? resume && !authoredId : !!clip && !reduce.matches && example);
  return true;
}
async function transaction(work) {
  if (busy) return;
  busy = true;
  try {
    await work();
  } catch (err) {
    error(err.message);
  } finally {
    busy = false;
  }
}
async function example() {
  let s = balance(),
    choice = "copper";
  try {
    const saved = localStorage.getItem("foundry.balance.v1");
    if (Object.hasOwn(palette, saved)) choice = saved;
  } catch {}
  if (choice !== "copper")
    s = (await applyEdits(s, finishEdit(s, await sceneDigest(s), palette[choice]))).scene;
  if (await load(s, "Balance", true)) {
    active = choice;
    inspect();
  }
}
$("#sample").onclick = () => transaction(example);
for (const b of document.querySelectorAll(".swatch"))
  b.onclick = () =>
    transaction(async () => {
      if (!isSample || active === b.id) return;
      const next = await applyEdits(scene, finishEdit(scene, digest, palette[b.id]));
      if (await load(next.scene, "Balance", true, true)) {
        active = b.id;
        inspect();
        try {
          localStorage.setItem("foundry.balance.v1", active);
        } catch {}
      }
    });
$("#open").onclick = () => $("#file").click();
$("#file").onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (file)
    transaction(async () => {
      const next = file.name.toLowerCase().endsWith(".json")
        ? parseScene(await file.text())
        : importGLB(new Uint8Array(await file.arrayBuffer())).scene;
      await load(next, file.name, false);
    });
};
$("#export").onclick = () =>
  transaction(async () => {
    const { bytes } = exportGLB(scene);
    const selection = view.state.selected ?? "";
    // Float32 export can legitimately change the document hash.
    const savedHash = await sceneDigest(importGLB(bytes).scene);
    try {
      localStorage.setItem("foundry.selection." + savedHash, selection);
    } catch {}
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes], { type: "model/gltf-binary" }));
    a.download = "foundry-" + savedHash.slice(0, 12) + ".glb";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
transaction(async () => {
  view = createViewport(T, canvas, {
    onStatus: (r) => {
      if (r.error) error(r.error);
      else if (r.restored) $("#alert").hidden = true;
    },
  });
  await example();
  new ResizeObserver(() => {
    if (scene && canvas.clientHeight && canvas.clientWidth) view.show();
  }).observe(canvas);
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) {
      playback(false);
      view.dispose();
    }
  });
});
