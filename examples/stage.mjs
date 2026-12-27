import { createAssembly, compileSampler, sceneDigest, importGLB, parseScene } from "./dist/index.js";
import { compileStudio } from "./dist/studio.js";
import { createViewport } from "./viewer/three.mjs";

const field = id => document.getElementById("s-" + id);
const axes = ["x", "y", "z"];
const hint = "Save stage keeps the shared sources. Direct film creates an editable cut on this layout.";
function actor(id, asset, x = 0) {
  const clip = asset.source.clips[0]?.id;
  return {id,assetId:asset.id,transform:{translation:[x,0,0]},...(clip ? {clip} : {})};
}
function unique(rows, prefix) {
  let n = rows.length + 1;
  while (rows.some(row => row.id === prefix + n)) n++;
  return prefix + n;
}
function bounds(T, scene) {
  const box = new T.Box3(), pose = compileSampler(scene,null)(0);
  const meshes = new Map(scene.meshes.map(m => [m.id,m.positions]));
  for (const [index, node] of scene.nodes.entries()) {
    if (!node.meshId) continue;
    const mesh = meshes.get(node.meshId), point = new T.Vector3();
    const matrix = new T.Matrix4().fromArray(pose.nodes[index].worldMatrix);
    for (let i = 0; i < mesh.length; i += 3)
      box.expandByPoint(point.fromArray(mesh,i).applyMatrix4(matrix));
  }
  return box;
}

export async function editStage(T, current, saved, remember, direct) {
  const dialog = document.getElementById("stage-editor");
  const asset = {id:"model", source:current, provenance:"sha256:" + await sceneDigest(current)};
  const initial = saved ?? await createAssembly({assets:[asset],instances:[actor("actor1",asset)]});
  let stage, source, view, selected, busy;
  const actorRows = draft => draft.instances.filter(item => item.assetId);
  const read = draft => actorRows(draft).find(item => item.id === field("actor").value);
  const sourceOf = row => source.assets.find(asset => asset.id === row.assetId).source;
  const status = (text, error = false) => {
    field("status").textContent = text;
    field("status").dataset.error = String(error);
  };
  function paint() {
    const row = read(source), id = field("material").value;
    const material = sourceOf(row).materials.find(m => m.id === id);
    const own = row.overrides?.find(m => m.id === id)?.baseColor;
    field("reset").disabled = !own;
    field("color").disabled = !material;
    if (material) field("color").value = "#" + new T.Color(...(own ?? material.baseColor)).getHexString();
  }
  function select() {
    const row = read(source), scene = sourceOf(row);
    selected = row.id;
    field("delete").disabled = actorRows(source).length < 2 || source.instances.some(i => i.parentId === row.id);
    field("clip").replaceChildren(new Option("Rest pose",""), ...scene.clips.map(c => new Option(c.name || c.id,c.id)));
    field("clip").value = row.clip ?? "";
    field("speed").value = row.clock?.keys ? "" : row.clock?.speed ?? 1;
    field("phase").value = row.clock?.keys ? "" : row.clock?.phaseMs ?? 0;
    for (const id of ["phase", "speed"]) {
      field(id).disabled = !row.clip || !!row.clock?.keys;
      field(id).placeholder = row.clock?.keys ? "Keyed" : "";
    }
    field("clock").disabled = !row.clock;
    const position = row.transform?.translation ?? [0,0,0];
    axes.forEach((name,i) => field(name).value = position[i]);
    const old = field("material").value;
    field("material").replaceChildren(...scene.materials.map(m => new Option(m.name || m.id,m.id)));
    if (scene.materials.some(m => m.id === old)) field("material").value = old;
    paint();
  }
  async function show(next, id) {
    const scene = next.scene(), duration = scene.clips[0]?.durationMs ?? 0;
    const time = Math.min(+field("time").value, duration);
    if (!await view.replace(scene, await sceneDigest(scene), next.sample(time), {preserve:false}))
      throw Error("Could not preview this placement");
    stage = next;
    source = stage.draft();
    const rows = actorRows(source);
    field("actor").replaceChildren(...rows.map(i => new Option(i.id + " · " + i.assetId,i.id)));
    if (rows.some(i => i.id === id)) field("actor").value = id;
    field("time").max = duration;
    field("time").value = time;
    field("time").disabled = !duration;
    select();
    status(hint);
    remember(stage);
  }
  function lock(value) {
    busy = value;
    for (const name of ["properties","save","apply","close"]) field(name).disabled = value;
  }
  async function change(fn) {
    if (busy) return;
    lock(true);
    try {
      const draft = stage.draft();
      const id = await fn(draft,read(draft));
      await show(await createAssembly(draft), id ?? selected);
    } catch (error) {
      select();
      status(error.message,true);
    } finally {lock(false);}
  }
  field("actor").onchange = select;
  field("material").onchange = paint;
  field("time").value = 0;
  field("time").oninput = () => stage && view.show(stage.sample(+field("time").value));
  field("clip").onchange = () => change((_,row) => {
    if (field("clip").value) row.clip = field("clip").value;
    else { delete row.clip; delete row.clock; }
  });
  field("clock").onclick = () => change((_,row) => { delete row.clock; });
  for (const name of ["phase", "speed"]) field(name).onchange = () => change((_, row) => {
    row.clock = { phaseMs:field("phase").valueAsNumber, speed:field("speed").valueAsNumber };
  });
  for (const name of axes) field(name).onchange = () => change((_,row) => {
    (row.transform ??= {}).translation = axes.map(a => field(a).valueAsNumber);
  });
  field("duplicate").onclick = () => change((draft,row) => {
    const copy = structuredClone(row);
    copy.id = unique(draft.instances,"actor");
    const box = bounds(T,sourceOf(row));
    const spacing = box.getSize(new T.Vector3()).x * (row.transform?.scale?.[0] ?? 1) * 1.12;
    const position = ((copy.transform ??= {}).translation ??= [0,0,0]);
    position[0] += spacing || .1;
    draft.instances.push(copy);
    return copy.id;
  });
  field("delete").onclick = () => change((draft,row) => {
    draft.instances.splice(draft.instances.indexOf(row),1);
    if (!draft.instances.some(i => i.assetId === row.assetId))
      draft.assets = draft.assets.filter(a => a.id !== row.assetId);
  });
  field("color").onchange = () => change((_,row) => {
    const id = field("material").value;
    const entries = row.overrides ??= [];
    if (!entries.some(o => o.id === id)) entries.push({id});
    entries.find(o => o.id === id).baseColor = new T.Color(field("color").value).toArray();
  });
  field("reset").onclick = () => change((_,row) => {
    const entry = row.overrides.find(o => o.id === field("material").value);
    delete entry.baseColor;
    if (Object.keys(entry).length === 1) row.overrides.splice(row.overrides.indexOf(entry),1);
    if (!row.overrides.length) delete row.overrides;
  });
  field("add").onclick = () => field("file").click();
  field("file").onchange = e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) change(async draft => {
      let scene;
      if (file.name.toLowerCase().endsWith(".json")) {
        const text = await file.text(), doc = JSON.parse(text);
        scene = Array.isArray(doc.parts) ? compileStudio(doc) : parseScene(text);
      } else scene = importGLB(new Uint8Array(await file.arrayBuffer())).scene;
      const asset = {id:unique(draft.assets,"model"),source:scene,provenance:"sha256:" + await sceneDigest(scene)};
      const box = bounds(T,stage.scene()), fresh = bounds(T,scene);
      const row = actor(unique(draft.instances,"actor"), asset, box.max.x - fresh.min.x + box.getSize(new T.Vector3()).x*.12);
      const clock = stage.scene().clips[0], incoming = scene.clips[0];
      if (clock && incoming && (clock.durationMs !== incoming.durationMs || clock.loop !== incoming.loop))
        row.clock = {speed:1};
      draft.assets.push(asset);
      draft.instances.push(row);
      return row.id;
    });
  };
  field("save").onclick = () => {
    const link = document.createElement("a");
    link.download = "foundry-" + stage.revision.slice(0,10) + ".stage.json";
    link.href = URL.createObjectURL(new Blob([stage.save()],{type:"application/json"}));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),30000);
  };
  field("close").onclick = () => dialog.close();
  field("apply").onclick = () => { dialog.close(); direct(stage); };
  dialog.oncancel = e => { if (busy) e.preventDefault(); };
  dialog.onclose = () => {
    view?.dispose();
    for (const node of dialog.querySelectorAll("input,button,select")) node.oninput = node.onchange = node.onclick = null;
    dialog.onclose = dialog.oncancel = null;
  };
  dialog.showModal();
  lock(true);
  try {
    view = createViewport(T, field("picture"));
    await show(initial);
    lock(false);
  } catch (error) {dialog.close();throw error;}
}
