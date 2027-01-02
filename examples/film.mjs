import { createProduction, exportMP4, filmLookChannels } from "./dist/index.js";
import { createViewport } from "./viewer/three.mjs";

const el = id => document.getElementById("f-" + id);
const fields = ["yaw", "pitch", "distance", "lens"];
const axes = ["x", "y", "z"];
const idle = "Silent MP4 · Rendered locally. Save film keeps your scene and timeline together.";

function download(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
function offset(cut, index) {
  return cut.shots.slice(0, index).reduce((n, shot) => n + shot.frames, 0);
}

export async function directFilm(T, scene, saved, clip, remember) {
  const dialog = document.getElementById("film");
  const studio = await createProduction(scene);
  let cut = saved ?? studio.start(clip);
  let film = studio.compile(cut), frame = 0, current, index, raf, job, view;
  const history = [];
  const file = "foundry-" + studio.revision.slice(0, 10);
  const shot = () => cut.shots[index];
  let lighting = false;
  const channels = {
    keyYaw:"Azimuth · °",keyPitch:"Elevation · °",key:"Key",fill:"Fill",rim:"Rim",
    warmth:"Warmth",reflections:"Reflections",softness:"Softness",
    exposure:"Exposure",focus:"Focus offset",aperture:"Aperture",shutter:"Shutter · °",bloom:"Bloom"
  };
  el("light-fields").replaceChildren();
  el("optics-fields").replaceChildren();
  for (const [name,title] of Object.entries(channels)) {
    const [min,max] = filmLookChannels[name];
    const input = document.createElement("input");
    const label = document.createElement("label");
    label.textContent = title;
    Object.assign(input,{type:"number",id:"f-look-"+name,min,max,
      step:max >= 89 ? 1 : name==="aperture" ? .001 : .01});
    input.onchange = () => edit(s => {
      const value = input.valueAsNumber;
      s.look ??= [{frame:0,exposure:filmLookChannels.exposure[2]}];
      let key = s.look.find(k => k.frame === current.local);
      if (!key) {
        key = {frame:current.local};
        s.look.push(key);
        s.look.sort((a,b)=>a.frame-b.frame);
      }
      key[name] = value;
    });
    label.append(input);
    el(["focus","aperture","shutter","bloom","exposure"].includes(name) ?
       "optics-fields" : "light-fields").append(label);
  }
  function mode(active) {
    lighting = active;
    el("camera-panel").hidden = active;
    el("look-panel").hidden = !active;
    el("look-tab").setAttribute("aria-pressed",String(active));
    el("camera-tab").setAttribute("aria-pressed",String(!active));
    el("keys").setAttribute("aria-label",active ? "Lighting keys" : "Camera keys");
  }
  mode(false);
  for (const name of ["look","camera"]) el(name+"-tab").onclick = () => {
    stop(); mode(name==="look"); tracks(); draw(frame);
  };
  el("look-reset").onclick = () => edit(s=>{delete s.look;});
  el("look-remove").onclick = () => edit(s=>{
    s.look = s.look.filter(k=>k.frame!==current.local);
  });
  function note(text, error = false) {
    el("note").textContent = text;
    el("note").dataset.error = String(error);
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = undefined;
    el("play").textContent = "Play";
  }
  function locked(value) {
    for (const name of ["edit", "export", "save", "open", "res"]) el(name).disabled = value;
  }
  // Keep each key at its actual time. Stack nearby targets in separate lanes.
  function lanes() {
    const rail = el("keys"), ends = [];
    for (const key of rail.children) {
      const x = key.offsetLeft;
      let row = ends.findIndex(end => end <= x);
      if (row < 0) row = ends.length;
      ends[row] = x + key.offsetWidth + 2;
      key.style.top = (16 + 24 * row) + "px";
    }
    rail.style.height = Math.max(32, 8 + 24 * ends.length) + "px";
  }
  const observer = new ResizeObserver(lanes);
  function tracks() {
    el("shots").replaceChildren();
    el("keys").replaceChildren();
    let start = 0;
    for (const [i, s] of cut.shots.entries()) {
      const first = start;
      const button = document.createElement("button");
      button.textContent = "Shot " + (i + 1) + " · " + s.frames + " f";
      button.title = button.textContent;
      button.style.flex = s.frames + " 1 0";
      button.onclick = () => seek(first);
      el("shots").append(button);
      for (const k of (lighting ? s.look ?? [] : s.keys)) {
        const n = first + k.frame;
        const key = document.createElement("button");
        key.textContent = "◆";
        key.title = "Frame " + n;
        key.setAttribute("aria-label", (lighting ? "Lighting" : "Camera")+" key at frame " + n);
        key.dataset.frame = n;
        const u = n / Math.max(1, film.frames - 1);
        key.style.left = "calc(" + 100 * u + "% + " + (8 - 16 * u) + "px)";
        key.onclick = () => seek(n);
        el("keys").append(key);
      }
      start += s.frames;
    }
    lanes();
    el("seek").max = film.frames - 1;
    if (![...el("fps").options].some(o => +o.value === cut.fps))
      el("fps").add(new Option(cut.fps + " fps", cut.fps));
    el("fps").value = cut.fps;
    el("undo").disabled = !history.length;
  }
  function draw(n) {
    frame = Math.min(film.frames - 1, Math.max(0, n));
    current = film.sample(frame);
    view.filmFrame(current, 960, 540);
    index = cut.shots.findIndex(s => s.id === current.shot);
    const s = shot();
    el("look-tab").dataset.active = String(!!s.look);
    if (lighting) {
      const keyed = s.look?.some(k=>k.frame===current.local);
      el("look-state").textContent = !s.look ? "Off" : keyed ? "◆ Key" : "Interpolated";
      el("look-reset").disabled = !s.look;
      el("look-remove").disabled = !keyed || !current.local;
      for (const name of Object.keys(channels))
        el("look-"+name).value = +(current.look?.[name] ?? filmLookChannels[name][2]).toFixed(5);
    }
    el("seek").value = frame;
    el("time").value = (frame / cut.fps).toFixed(2) + " / " +
      (film.frames / cut.fps).toFixed(2) + " s · F" + frame;
    el("current").textContent = "Shot " + String(index + 1).padStart(2, "0");
    el("frames").value = s.frames;
    el("clip").value = s.clip ?? "";
    el("in").value = s.inMs;
    el("out").value = s.outMs;
    el("in").disabled = el("out").disabled = !s.clip;
    el("delete").disabled = cut.shots.length === 1;
    el("earlier").disabled = index === 0;
    el("later").disabled = index === cut.shots.length - 1;
    const key = s.keys.findLast(k => k.frame <= current.local);
    const exact = key.frame === current.local;
    el("marker").textContent = exact ? "◆ Key" : "Between keys";
    el("ease").value = key.ease;
    el("remove").disabled = !exact || !current.local;
    el("key").disabled = exact;
    for (const attr of fields) el(attr).value = +current.camera[attr].toFixed(4);
    axes.forEach((name,i) => el(name).value = +current.camera.aim[i].toFixed(4));
    [...el("shots").children].forEach((b,i) => b.setAttribute("aria-pressed", String(i === index)));
    for (const b of el("keys").children) b.setAttribute("aria-pressed", String(+b.dataset.frame === frame));
  }
  function seek(n) { stop(); draw(n); }
  // Review marks are local to this editor session, never part of the delivered cut.
  let first = 0, last = film.frames - 1, looping = false;
  function marks() {
    el("a").textContent = "In " + first;
    el("b").textContent = "Out " + last;
    el("loop").setAttribute("aria-pressed", String(looping));
  }
  el("a").onclick = () => {
    stop();
    first = frame;
    if (first >= last) last = film.frames - 1;
    marks();
  };
  el("b").onclick = () => {
    stop();
    last = frame;
    if (last <= first) first = 0;
    marks();
  };
  el("loop").onclick = () => { stop(); looping = !looping; marks(); };
  function commit(next, n) {
    const previousLength = film.frames;
    film = studio.compile(next);
    if (film.frames !== previousLength) {
      first = 0;
      last = film.frames - 1;
    }
    marks();
    cut = next;
    remember(cut);
    tracks();
    seek(n);
    note(idle);
  }
  function edit(change) {
    stop();
    const next = structuredClone(cut);
    const prior = { cut, frame };
    try {
      const n = change(next.shots[index], next) ?? frame;
      history.push(prior);
      commit(next, n);
      if (history.length > 50) history.shift();
    } catch (e) {
      if (history.at(-1) === prior) history.pop();
      commit(prior.cut, prior.frame);
      note(e.message, true);
    }
  }
  function keyEdit(name) {
    edit(s => {
      let key = s.keys.find(k => k.frame === current.local);
      if (!key) {
        key = { ...structuredClone(current.camera), frame: current.local, ease: el("ease").value };
        s.keys.push(key);
        s.keys.sort((a,b) => a.frame - b.frame);
      }
      if (axes.includes(name)) key.aim[axes.indexOf(name)] = el(name).valueAsNumber;
      else if (name) key[name] = name === "ease" ? el(name).value : el(name).valueAsNumber;
    });
  }
  el("play").onclick = () => {
    if (raf !== undefined) return stop();
    if (looping) {
      if (frame < first || frame >= last) draw(first);
    } else if (frame === film.frames - 1) draw(0);
    const origin = performance.now(), from = frame;
    el("play").textContent = "Pause";
    function tick(now) {
      const elapsed = Math.floor(Math.max(0, now - origin) * film.fps / 1000);
      const n = looping ? first + (from - first + elapsed) % (last - first + 1) : from + elapsed;
      try { if (n !== frame) draw(n); }
      catch (e) { stop(); note(e.message, true); return; }
      if (!looping && n >= film.frames - 1) stop();
      else raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
  };
  el("seek").oninput = () => seek(+el("seek").value);
  el("back").onclick = () => seek(frame - 1);
  el("next").onclick = () => seek(frame + 1);
  el("key").onclick = () => keyEdit();
  for (const name of [...fields, ...axes, "ease"]) el(name).onchange = () => keyEdit(name);
  el("remove").onclick = () => edit(s => { s.keys = s.keys.filter(k => k.frame !== current.local); });
  el("undo").onclick = () => {
    const before = history.pop();
    if (before) commit(before.cut, before.frame);
  };
  el("fps").onchange = () => edit((s,c) => { c.fps = +el("fps").value; });
  el("frames").onchange = () => edit((s,c) => {
    const count = el("frames").valueAsNumber;
    for (const key of [...s.keys,...(s.look ?? [])])
      key.frame = Math.round(key.frame * (count - 1) / Math.max(s.frames - 1, 1));
    s.frames = count;
    return offset(c,index) + Math.min(count - 1,current.local);
  });
  el("clip").replaceChildren(new Option("Rest pose",""));
  for (const c of scene.clips) el("clip").add(new Option(c.name || c.id,c.id));
  el("clip").onchange = () => edit(s => {
    s.clip = el("clip").value || null;
    s.inMs = 0;
    s.outMs = scene.clips.find(c => c.id === s.clip)?.durationMs ?? 0;
  });
  for (const name of ["in","out"]) el(name).onchange = () => edit(s => {
    s[name + "Ms"] = el(name).valueAsNumber;
  });
  el("add").onclick = () => edit((s,c) => {
    let id = 1;
    while (c.shots.some(x => x.id === "shot-" + id)) id++;
    c.shots.splice(index + 1,0,{ ...structuredClone(s), id: "shot-" + id });
    return offset(c,index + 1);
  });
  el("delete").onclick = () => edit((s,c) => {
    c.shots.splice(index,1);
    return offset(c, Math.min(index,c.shots.length - 1));
  });
  for (const [name,delta] of [["earlier",-1],["later",1]]) el(name).onclick = () => edit((s,c) => {
    c.shots.splice(index,1);
    c.shots.splice(index + delta,0,s);
    return offset(c,index + delta);
  });
  el("save").onclick = () => {
    stop();
    download(new Blob([studio.save(cut)],{type:"application/json"}), file + ".film.json");
    note("Film saved. Reopen the .film.json file with Open film.");
  };
  el("export").onclick = async () => {
    stop();
    locked(true);
    job = new AbortController();
    el("progress").hidden = el("cancel").hidden = false;
    el("progress").max = film.frames;
    el("progress").value = 0;
    const width = +el("res").value, height = width * 9 / 16;
    try {
      const blob = await exportMP4(film, {
        width, height, signal: job.signal,
        draw: f => view.filmFrame(f, width, height),
        progress(i,n) {
          el("progress").value = i;
          note("Rendering " + i + " of " + n + " frames");
        },
      });
      download(blob, file + ".mp4");
      note("MP4 ready · " + film.frames + " frames · " + width + " × " + height);
    } catch (e) {
      note(job.signal.aborted ? "Export cancelled. Your film is unchanged." : e.message, !job.signal.aborted);
    } finally {
      job = undefined;
      locked(false);
      el("progress").hidden = el("cancel").hidden = true;
      if (dialog.open) draw(frame);
    }
  };
  el("cancel").onclick = () => job?.abort();
  el("close").onclick = () => job ? job.abort() : dialog.close();
  dialog.oncancel = e => { if (job) { e.preventDefault(); job.abort(); } };
  dialog.onclose = () => {
    stop();
    job?.abort();
    observer.disconnect();
    view?.dispose();
    dialog.onclose = dialog.oncancel = null;
    el("shots").replaceChildren();
    el("keys").replaceChildren();
    for (const b of dialog.querySelectorAll("button,input,select")) {
      if (b !== el("open")) b.onclick = b.onchange = b.oninput = null;
    }
  };
  locked(true);
  dialog.showModal();
  try {
    view = createViewport(T, el("image"));
    if (!await view.replace(scene, studio.revision, studio.rest(), {preserve:false}))
      throw Error("Could not prepare the film viewport");
    if (!dialog.open) return;
    observer.observe(el("keys"));
    commit(cut,0);
    locked(false);
    if (!globalThis.VideoEncoder || !globalThis.VideoFrame) {
      el("export").disabled = true;
      note("MP4 requires a browser with WebCodecs. Save the editable film to export on a supported device.");
    }
  } catch (e) {
    if (dialog.open) { dialog.close(); throw e; }
  }
}
