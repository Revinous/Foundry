import { applyEdits, compileSampler, sceneDigest, serializeScene, parseScene } from "./dist/index.js";
import { balance, finishEdit } from "./balance.mjs";
import { createView } from "./view.mjs";

const $ = selector => document.querySelector(selector);
const colors = { copper:[.83,.25,.09], jade:[.035,.46,.31], cobalt:[.045,.15,.86] };
const key = "foundry.balance.v1";

async function start() {
  let scene = balance(), active = "copper";
  // Persist only this example's palette choice, never a program or remote URL.
  try {
    const saved = localStorage.getItem(key);
    if (saved && Object.hasOwn(colors, saved) && saved !== active) {
      scene = (await applyEdits(scene, finishEdit(scene, await sceneDigest(scene), colors[saved]))).scene;
      active = saved;
    }
  } catch { /* The example works without browser storage. */ }
  const canvas = $("canvas"), seek = $("#seek"), play = $("#play");
  const draw = createView(canvas,scene);
  let digest = await sceneDigest(scene), sample = compileSampler(scene,"rock");
  let yaw = .38, pitch = .26, time = 0, previous, frame, busy = false;
  function render() {
    draw(scene,sample(time),yaw,pitch);
    seek.value = Math.floor(time);
    $("output").value = (time / 1000).toFixed(2) + " s";
  }
  function tick(now) {
    if (previous !== undefined) time = (time + now - previous) % 6000;
    previous = now;
    render();
    frame = requestAnimationFrame(tick);
  }
  function playback(on) {
    cancelAnimationFrame(frame);
    previous = undefined;
    frame = on ? requestAnimationFrame(tick) : undefined;
    play.textContent = on ? "Pause" : "Play";
  }
  play.onclick = () => playback(frame === undefined);
  seek.oninput = () => { playback(false); time = Number(seek.value); render(); };
  $("#reset").onclick = () => { yaw = .38; pitch = .26; render(); };
  const orbit = (x,y) => {
    yaw += x;
    pitch = Math.max(-1.2,Math.min(1.2,pitch+y));
    render();
  };
  canvas.onpointerdown = e => canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = e => {
    if (canvas.hasPointerCapture(e.pointerId)) orbit(-e.movementX*.009,e.movementY*.009);
  };
  canvas.onkeydown = e => {
    const delta = new Map([["ArrowLeft",[-.12,0]],["ArrowRight",[.12,0]],["ArrowDown",[0,-.12]],["ArrowUp",[0,.12]]]);
    if (delta.has(e.key)) { e.preventDefault(); orbit(...delta.get(e.key)); }
  };
  function receipt(message) {
    for (const el of document.querySelectorAll(".swatch")) el.setAttribute("aria-pressed",String(el.id === active));
    $("#status").textContent = message;
    $("code").textContent = digest.slice(0,12);
  }
  for (const el of document.querySelectorAll(".swatch")) {
    el.onclick = async () => {
      if (busy || el.id === active) return;
      busy = true;
      try {
        const next = await applyEdits(scene,finishEdit(scene,digest,colors[el.id]));
        const reopened = parseScene(serializeScene(next.scene));
        sample = compileSampler(reopened,"rock");
        scene = reopened;
        digest = next.digest;
        active = el.id;
        render();
        try {
          localStorage.setItem(key,active);
          receipt("Finish saved locally");
        } catch { receipt("Finish in memory only"); }
      } catch { receipt("Edit failed"); }
      finally { busy = false; }
    };
  }
  new ResizeObserver(render).observe(canvas);
  receipt("Scene revision");
  render();
  playback(!matchMedia("(prefers-reduced-motion: reduce)").matches);
}
start().catch(error => { $("#status").textContent = error.message; });
