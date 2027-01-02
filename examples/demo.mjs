import { workspaces } from "./workspaces.mjs";
import { directFilm } from "./film.mjs";
import { editStage } from "./stage.mjs";
import { openAssembly, openProduction } from "./dist/index.js";
import { latticeEditor } from "./lattice.mjs";
import { sculptTools, isStroke } from "./sculpt.mjs";
import { mochiDesign } from "./mochi.mjs";
import {compileStudio} from "./dist/studio.js";
import { iris } from "./iris.mjs";
import { buildDesign, modifyGeometry } from "./dist/geometry.js";
import { authorMotion } from "./dist/index.js";
import { gallery, finishChanges, readModel, sceneCode } from "./playground.mjs";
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
const scenes = new Map();
let currentKey,
  original,
  shapes = new Map();
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
let view,
  scene,
  digest,
  sample,
  clip,
  active = "copper",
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
  seek.hidden = play.hidden = $("output").hidden = !clip;
  $("#staticHint").hidden = !!clip;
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
  $("#palette").hidden = currentKey !== "balance";
  const n = parts.find((n) => n.id === selected);
  $("#component").textContent = n ? label(n) : "Select a component";
  $("#identity").textContent = n
    ? n.id + " · " + (meshes.get(n.meshId).indices.length / 3).toLocaleString() + " triangles"
    : "Pick a surface or choose from the list.";
  const shared = n && parts.some((other) => other !== n && n.meshId === other.meshId);
  $("#sculpt").disabled = $("#shape").disabled = !n || shared;
  sculpt.refresh();
  $("#shape").title = shared ? "Shared geometry requires a separate binding" : "Edit mesh geometry";
  $("#focus").disabled = $("#isolate").disabled = $("#clear").disabled = !n;
  $("#isolate").setAttribute("aria-pressed", String(isolated));
  $("#material").hidden = !n;
  if (n) {
    const m = materials.get(n.materialId);
    $("#name").textContent = label(m);
    $("#name").title = m.id;
    $("#hex").textContent = hex(m) + (m.baseColorPng ? " · RGB texture" : "");
    $("#color").value = hex(m);
    $("#metallic").value = m.metallic;
    $("#roughness").value = m.roughness;
    $("#opacity").value = $("#alpha").textContent = m.opacity ?? 1;
    $("#emission").value = "#" + new T.Color(...(m.emission ?? [0,0,0])).getHexString();
    for (const [field, value] of [
      ["#metal", m.metallic],
      ["#rough", m.roughness],
    ]) {
      $(field).textContent = value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
      $(field).title = value.toString();
    }
  }
  for (const b of $("#parts").children) b.setAttribute("aria-pressed", String(b.dataset.id === selected));
  for (const b of document.querySelectorAll(".swatch")) b.setAttribute("aria-pressed", String(active === b.id));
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
  frameSample();
  inspect();
};
for (const prop of ["light", "exposure", "reflections", "softness"])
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
canvas.ondblclick = () => {
  if ($("#brushes").hidden) view.focus();
};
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
  sculpt.finish();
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
      if (!(await load(next, title, currentKey, true, id))) throw Error("Could not display motion");
      undo = previous;
    },
    undo:
      undo &&
      (async () => {
        if (!(await load(undo.scene, title, currentKey, true, undo.id)))
          throw Error("Could not restore motion");
        undo = undefined;
      }),
  });
};
function frameSample() {
  if (gallery[currentKey]) {
    const { zoom, yaw, pitch } = gallery[currentKey];
    view.show(undefined, { zoom, yaw, pitch });
  }
}
async function load(next, title, key, edit = false, authoredId) {
  if (!edit) sculpt.finish();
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
  currentKey = key;
  if (!edit) {
    original = scenes.get(key)?.original ?? next;
    shapes = scenes.get(key)?.shapes ?? new Map();
    frameSample();
  }
  materials = new Map(next.materials.map((m) => [m.id, m]));
  meshes = new Map(next.meshes.map((m) => [m.id, m]));
  parts = next.nodes.filter((n) => n.meshId);
  let selected = edit ? view.state.selected : (gallery[key]?.selected ?? parts[0]?.id ?? null);
  if (!edit)
    try {
      selected = localStorage.getItem("foundry.selection." + hash) ?? selected;
    } catch {}
  if (!view.show(undefined, { selected: selected || null })) return false;
  $("#title").textContent = title;
  if (key) {
    scenes.set(key, { original, scene, shapes });
    active = Object.keys(palette).find(
      (k) => JSON.stringify(palette[k]) === JSON.stringify(materials.get("copper")?.baseColor),
    );
  }
  $("#stats").textContent =
    parts.length +
    " parts   ·   " +
    next.meshes.reduce((s, m) => s + m.indices.length / 3, 0).toLocaleString() +
    " triangles";
  for (const button of document.querySelectorAll("[data-model]"))
    button.setAttribute("aria-pressed", String(key === button.dataset.model));
  $("#restore").disabled = $("#code").disabled = false;
  $("#alert").hidden = true;
  $("#export").disabled = false;
  $("#film-open").disabled = false;
  $("#stage-open").disabled = false;
  $("#status").textContent = "Revision";
  $("code").textContent = hash.slice(0, 12);
  for (const key of ["light", "exposure","reflections","softness"]) $("#" + key).value = view.state[key];
  $("#search").value = "";
  populate();
  $("#parts").scrollTop = 0;
  reveal();
  timeline();
  stored();
  await connect();
  playback(edit ? resume && !authoredId : !!clip && !reduce.matches && !!key);
  return true;
}
async function transaction(work) {
  if (busy) return;
  busy = true;
  document.querySelector("main").setAttribute("aria-busy", "true");
  for (const button of document.querySelectorAll("[data-model]")) button.disabled = true;
  try {
    return await work();
  } catch (err) {
    error(err.message);
  } finally {
    document.querySelector("main").removeAttribute("aria-busy");
    for (const button of document.querySelectorAll("[data-model]")) button.disabled = false;
    busy = false;
  }
}
async function example(key) {
  if (scenes.has(key)) return load(scenes.get(key).scene, gallery[key].title, key);
  if (key === "mochi") return load(buildDesign(mochiDesign()), gallery.mochi.title, key);
  if (key === "iris") return load(iris({ buildDesign, authorMotion }), gallery.iris.title, key);
  if (key !== "balance") {
    const next = importGLB(await readModel(key)).scene;
    return load(next, gallery[key].title, key);
  }
  const pristine = balance();
  let s = pristine,
    choice = "copper";
  try {
    const saved = localStorage.getItem("foundry.balance.v1");
    if (Object.hasOwn(palette, saved)) choice = saved;
  } catch {}
  if (choice !== "copper")
    s = (await applyEdits(s, finishEdit(s, await sceneDigest(s), palette[choice]))).scene;
  if (await load(s, "Balance", key)) {
    original = scenes.get(key).original = pristine;
    active = choice;
    inspect();
  }
}
for (const button of document.querySelectorAll("[data-model]"))
  button.onclick = () => transaction(() => example(button.dataset.model));
$("#restore").onclick = () =>
  transaction(async () => {
    if (!original) return;
    if (await load(original, $("#title").textContent, currentKey)) {
      shapes.clear();
      if (currentKey === "balance") {
        active = "copper";
        try {
          localStorage.removeItem("foundry.balance.v1");
        } catch {}
      }
      select(gallery[currentKey]?.selected ?? null);
    }
  });
function changeFinish(patch) {
  return transaction(async () => {
    const edits = finishChanges(scene, view.state.selected, patch);
    const next = await applyEdits(scene, { base: digest, edits });
    return load(next.scene, $("#title").textContent, currentKey, true);
  });
}
$("#emission").onchange = (e) => changeFinish({emission:new T.Color(e.target.value).toArray()});
$("#color").onchange = (e) => changeFinish({ baseColor: new T.Color(e.target.value).toArray() });
for (const [key, output] of [
  ["metallic", "#metal"],
  ["roughness", "#rough"],
  ["opacity","#alpha"],
]) {
  const input = $("#" + key);
  input.oninput = () => ($(output).textContent = input.value);
  input.onchange = () => changeFinish({ [key]: +input.value });
}
const sculpt = sculptTools({
  canvas,
  hit: (x, y) => view.surfaceHit(x, y),
  selected: () => {
    const node = parts.find((n) => n.id === view.state.selected);
    if (!node || $("#sculpt").disabled) return null;
    return {
      id: node.id,
      name: label(node),
      mesh: meshes.get(node.meshId),
      stack: shapes.get(node.meshId) ?? [],
    };
  },
  pause: () => playback(false),
  blocked: () => busy,
  commit: async (part, stack) => {
    let success = false,
      error;
    await transaction(async () => {
      try {
        const source = original.meshes.find((m) => m.id === part.mesh.id);
        const value = stack.length ? modifyGeometry(source, stack) : source;
        const next = await applyEdits(scene, {
          base: digest,
          edits: [{ op: "replace", table: "meshes", value }],
        });
        if (await load(next.scene, $("#title").textContent, currentKey, true)) {
          if (stack.length) shapes.set(value.id, stack);
          else shapes.delete(value.id);
          success = true;
        }
      } catch (err) {
        error = err;
      }
    });
    if (error) throw error;
    return success;
  },
});
$("#shape").onclick = () => {
  sculpt.finish();
  if (busy) return;
  playback(false);
  const node = parts.find((n) => n.id === view.state.selected);
  const mesh = original.meshes.find((m) => m.id === node.meshId);
  const dialog = $("#shape-editor");
  const cage = latticeEditor(mesh);
  const radians = Math.PI / 180;
  function fill(stack) {
    const get = (kind) => stack.find((op) => op.kind === kind);
    cage.fill(get("lattice"));
    $("#subdivision").value = get("subdivide")?.scheme ?? "none";
    $("#taper").value = get("taper")?.factor ?? 1;
    const top=stack.find(o=>["repair","simplify","relax","remesh"].includes(o.kind));
    const control=$("#topology-op");
    control.value=top?.kind??"";
    control.onchange=()=>{
      const simplify=control.value==="simplify";
      $("#target-field").hidden=!simplify&&control.value!=="remesh";
      $("#target-field span").textContent=simplify?"Target triangles":"Longest edge (m)";
      $("#mesh-target").value=simplify?Math.max(4,Math.round(mesh.indices.length/6)):.01;
    };
    control.onchange();
    $("#mesh-target").value=top?.triangles??top?.maxEdge??$("#mesh-target").value;
    for (const kind of ["bend", "twist"]) $("#" + kind).value = (get(kind)?.radians ?? 0) / radians;
    $("#shape-problem").textContent = "";
  }
  fill(shapes.get(mesh.id) ?? []);
  $("#shape-title").textContent = "Shape · " + label(node);
  $("#close-shape").onclick = () => dialog.close();
  $("#shape-defaults").onclick = () => fill([]);
  $("#shape-form").onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    await transaction(async () => {
      try {
        const stack = [];
        const kind=$("#topology-op").value,target=+$("#mesh-target").value;
        if(kind)stack.push({kind,...(kind==="simplify"?{triangles:target}:kind==="remesh"?{maxEdge:target}:kind==="relax"?{iterations:2,strength:.24}:{})});
        const scheme = $("#subdivision").value;
        if (scheme !== "none") stack.push({ kind: "subdivide", scheme, levels: 1 });
        const lattice = cage.value();
        if (lattice) stack.push(lattice);
        const factor = +$("#taper").value;
        if (factor !== 1) stack.push({ kind: "taper", factor });
        for (const kind of ["bend", "twist"]) {
          const degrees = +$("#" + kind).value;
          if (degrees) stack.push({ kind, radians: degrees * radians });
        }
        stack.push(...(shapes.get(mesh.id) ?? []).filter(isStroke));
        const value = stack.length ? modifyGeometry(mesh, stack) : mesh;
        const next = await applyEdits(scene, {
          base: digest,
          edits: [{ op: "replace", table: "meshes", value }],
        });
        if (await load(next.scene, $("#title").textContent, currentKey, true)) {
          if (stack.length) shapes.set(mesh.id, stack);
          else shapes.delete(mesh.id);
          dialog.close();
        } else $("#shape-problem").textContent = "Could not preview this edit.";
      } catch (err) {
        $("#shape-problem").textContent = err.message;
      }
    });
  };
  dialog.showModal();
};
$("#code").onclick = () => {
  playback(false);
  $("#snippet").textContent = sceneCode(original, scene, clip, time, shapes);
  $("#copy").textContent = "Copy code";
  $("#source").showModal();
};
$("#dismiss").onclick = () => $("#source").close();
$("#copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("#snippet").textContent);
    $("#copy").textContent = "Copied";
  } catch {
    const range = document.createRange();
    range.selectNodeContents($("#snippet"));
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    $("#copy").textContent = "Use keyboard to copy";
  }
};
for (const b of document.querySelectorAll(".swatch"))
  b.onclick = () =>
    transaction(async () => {
      if (currentKey !== "balance" || active === b.id) return;
      const next = await applyEdits(scene, finishEdit(scene, digest, palette[b.id]));
      if (await load(next.scene, "Balance", "balance", true)) {
        active = b.id;
        inspect();
        try {
          localStorage.setItem("foundry.balance.v1", active);
        } catch {}
      }
    });
$("#still").onclick=()=>transaction(async()=>{
  playback(false);
  const width=1600, height=Math.round(width*canvas.clientHeight/canvas.clientWidth);
  const image=view.still({width,height,samples:8});
  const a=document.createElement("a");
  a.download="foundry-"+digest.slice(0,12)+".png";
  a.href=image.toDataURL("image/png");
  a.click();
});
$("#open").onclick = () => $("#file").click();
const edits = new Map();
let placements;
async function stageEditor(saved = placements?.base === digest ? placements.stage : undefined) {
  playback(false);
  await editStage(T, scene, saved, stage => {placements = {base:digest, stage};},
    stage => transaction(async () => {
      if (await load(stage.scene(), "Stage", null)) {
        placements = {base:digest,stage};
        await filmEditor();
      }
    }));
}
$("#stage-open").onclick = () => transaction(() => stageEditor());
async function filmEditor(cut) {
  playback(false);
  const revision = digest;
  await directFilm(T, scene, cut ?? edits.get(revision), clip?.id ?? null,
    value => edits.set(revision, value));
}
$("#film-open").onclick = () => transaction(() => filmEditor());
$("#f-open").onclick = () => { $("#film").close(); $("#file").click(); };
$("#file").onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (file)
    transaction(async () => {
      let next, cut;
      if (file.name.toLowerCase().endsWith(".json")) {
        const text = await file.text(), doc = JSON.parse(text);
        if (doc.format === "foundry-assembly-1") {
          const stage = await openAssembly(text);
          if (await load(stage.scene(), file.name, null)) await stageEditor(stage);
          return;
        }
        if (doc.cut && doc.scene) {
          const saved = await openProduction(text);
          next = saved.production.scene();
          cut = saved.cut;
        } else next = Array.isArray(doc.parts) ? compileStudio(doc) : parseScene(text);
      } else next = importGLB(new Uint8Array(await file.arrayBuffer())).scene;
      if (cut) {
        if (await load(next, file.name, null)) await filmEditor(cut);
        return;
      }
      await load(next, file.name, null);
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
let beforeForms;
const switchWorkspace = workspaces({
  pause() { sculpt.finish(); playback(false); },
  read: () => {
    const part = view?.state.selected;
    return {scene,revision:digest,part,material:materials?.get(parts.find(n=>n.id===part)?.materialId)};
  },
  apply:changeFinish,
  busy:()=>busy,
  transfer:(mesh,title)=>transaction(()=>load(mesh,title,null)),
  openScene:async (next,title) => {
    if (busy) throw Error("Wait until the current change finishes.");
    if (!beforeForms && scene) beforeForms = {scene,title:$("#title").textContent,currentKey,original,shapes};
    const loaded = await transaction(()=>load(next,title,null));
    if (!loaded) throw Error("Could not load generated model.");
  },
  async closeForms(commit) {
    const old = beforeForms;
    beforeForms = undefined;
    if (!commit && old && await transaction(()=>load(old.scene,old.title,old.currentKey))) {
      original=old.original;
      shapes=old.shapes;
    }
  }
});
transaction(async () => {
  view = createViewport(T, canvas, {
    onStatus: (r) => {
      if (r.error) error(r.error);
      else if (r.restored) $("#alert").hidden = true;
    },
  });
  const requested = location.hash.slice(1);
  await example(Object.hasOwn(gallery, requested) ? requested : (document.body.dataset.start ?? "balance"));
  new ResizeObserver(() => {
    if (scene && canvas.clientHeight && canvas.clientWidth) view.show();
  }).observe(canvas);
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) {
      playback(false);
      view.dispose();
    }
  });
}).then(() => {
  const workspace = location.hash.slice(1);
  if (["human","hair","forms"].includes(workspace)) switchWorkspace(workspace);
});
