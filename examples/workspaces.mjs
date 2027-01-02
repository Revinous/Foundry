import { assistant } from "./handoff.mjs";

export function workspaces({pause, read, apply, transfer, openScene, closeForms, busy}) {
  const $ = selector => document.querySelector(selector);
  const modes = [...document.querySelectorAll("[data-mode]")];
  const panel = $("#controls"), canvas = $("#lab"), feedback = $("#feedback");
  const status = text => { feedback.textContent = text; };
  const controls = [$("#stage-open"),$("#film-open"),$("#code"),$("#assist")];
  const openAssistant = assistant({read,apply});
  $("#assist").onclick = () => { if (!busy() && read().scene) { pause(); openAssistant(); } };
  const snapshots = new Map();
  let controller, mode = "scene", token = 0;
  function leave() {
    if (controller) {
      const fields = [...panel.querySelectorAll("select,input")];
      snapshots.set(mode,fields.map(field=>field.value));
    }
    controller?.dispose();
    controller = undefined;
    panel.replaceChildren();
    status("");
  }
  async function switchTo(next, commit = false) {
    if (busy() || mode === next) return;
    const version = ++token;
    pause();
    leave();
    if (mode === "forms") await closeForms(commit);
    mode = next;
    const lab = next === "hair" || next === "human";
    document.body.dataset.mode = mode;
    for (const button of modes) button.setAttribute("aria-pressed",String(button.dataset.mode === mode));
    $(".workspace").hidden = lab;
    $("#inspector").hidden = mode !== "scene";
    $(".lab-view").hidden = !lab;
    $(".lab-side").hidden = mode === "scene";
    $(".lab-side").scrollTop = 0;
    for (const divider of document.querySelectorAll(".rail span")) divider.hidden = mode !== "scene";
    for (const item of [$("header nav"),$("#open"),$("#export"),...controls]) item.hidden = mode !== "scene";
    $("#lab-name").hidden = $("#lab-reset").hidden = mode === "scene";
    $("#lab-name").textContent = {hair:"Hair Lab", human:"Human Studio", forms:"Procedural forms"}[mode] ?? "";
    $("#lab-save").hidden = !lab;
    $("#lab-save").disabled = $("#lab-reset").disabled = true;
    if (mode === "scene") return;
    status("Opening study…");
    try {
      const mod = await (lab ? (mode === "hair" ? import("./hair-lab.mjs") : import("./human-lab.mjs")) : import("./forms.mjs"));
      if (token !== version) return;
      status("");
      const message = text => { if (token === version) status(text); };
      const mounted = lab ? mod.mount({canvas,panel,status:message}) :
        mod.mountForms({panel,status:message,openScene:async (scene,label) => {
          if (version === token) await openScene(scene,label);
        }});
      controller = mounted;
      const stored = snapshots.get(mode);
      if (stored) {
        [...panel.querySelectorAll("select,input")].forEach((field,i)=>{
          if (stored[i] === undefined || field.value === stored[i]) return;
          field.value = stored[i];
          field.dispatchEvent(new Event(field.tagName === "SELECT" ? "change" : "input"));
        });
      }
      if (lab) {
        const edit = document.createElement("button"), hint = document.createElement("p");
        edit.id = "edit-study";
        edit.className = "accent";
        edit.textContent = "Edit mesh in Scene";
        hint.textContent = next === "hair"
          ? "Freeze this pose into solid strands with three editable finishes. Wind and lab highlights stay here."
          : "Bring the sculpture and base into the editor with standard materials and scene lighting.";
        edit.onclick = async () => {
          if (busy() || version !== token) return;
          edit.disabled = true;
          status("Preparing editable geometry…");
          await new Promise(r=>requestAnimationFrame(r));
          if (version !== token) return;
          try {
            const mesh = mounted.freeze();
            await switchTo("scene");
            await transfer(mesh,next === "hair" ? "Auburn study" : "Portrait study");
          } catch (error) {
            message(error.message);
            edit.disabled = false;
          }
        };
        panel.querySelector("h2").after(hint, edit);
      }
      $("#lab-save").disabled = $("#lab-reset").disabled = false;
    } catch (e) { status("Study unavailable. Return to Scene or try again. "+e.message); }
  }
  panel.addEventListener("edit-model",()=>switchTo("scene",true));
  for (const b of modes) b.onclick = () => switchTo(b.dataset.mode);
  $("#lab-reset").onclick = () => controller?.reset();
  $("#lab-save").onclick = () => controller?.exportPNG();
  window.addEventListener("pagehide", e => { if(!e.persisted) leave(); });
  return switchTo;
}
