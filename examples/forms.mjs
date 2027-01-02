// Profiles in millimetres. The Studio compiler produces ordinary metre-space scene parts.
const presets = {
  cobalt: {
    title: "Cobalt spiral", glaze: "#174cce", foot: "#0c1741", metal: "#f5b865",
    shoulder: 0.38, neck: 0.53, flare: 15,
    values: { height: 182, belly: 76, mouth: 49, flutes: 12, twist: 76, relief: 14 },
  },
  coral: {
    title: "Coral bloom", glaze: "#ea402e", foot: "#540f24", metal: "#ffb072",
    shoulder: 0.69, neck: 0.92, flare: 8,
    values: { height: 86, belly: 98, mouth: 103, flutes: 8, twist: -24, relief: 18 },
  },
  jade: {
    title: "Jade spire", glaze: "#009782", foot: "#052d34", metal: "#e6d29a",
    shoulder: 0.29, neck: 0.72, flare: 4,
    values: { height: 232, belly: 64, mouth: 22, flutes: 16, twist: -65, relief: 9 },
  },
};

const controls = [
  ["height", "Body height", 80, 240, " mm"],
  ["belly", "Belly radius", 46, 105, " mm"],
  ["mouth", "Rim radius", 20, 110, " mm"],
  ["flutes", "Flutes", 6, 18, ""],
  ["twist", "Twist", -100, 100, "\u00b0"],
  ["relief", "Flute depth", 2, 20, "%"],
];

export function buildForm({ compileStudio, recalculateNormals, validateScene }, key, overrides = {}) {
  if (!Object.hasOwn(presets, key)) throw Error("Unknown vessel");
  const preset = presets[key];
  const parameters = { ...preset.values, ...overrides };
  for (const [field, label, min, max] of controls) {
    const n = parameters[field];
    if (!Number.isInteger(n) || n < min || n > max) throw RangeError(label + " out of range");
  }
  const { height, belly, mouth, flutes, twist, relief } = parameters;
  const { shoulder, neck, flare } = preset;
  const base = 11, lip = base + height, heel = belly * 0.48;
  const steps = 48, sides = 12 * flutes;
  const section = (i, inset) => {
    const t = i / steps;
    // A rounded heel, horizontal tangent at the shoulder, then a flared lip.
    const s = Math.max(0, (t - shoulder) / (1 - shoulder));
    const radius = t < shoulder
      ? heel + (belly - heel) * Math.sin(t / shoulder * Math.PI / 2)
      : belly + (mouth - flare - belly) * (1 - Math.cos(Math.PI * s)) / 2
        - (1 - neck) * mouth * Math.sin(Math.PI * s) ** 4 + flare * s ** 5;
    return [radius - inset, base + height * t];
  };
  const profile = [[0, base], [heel - 1, base]];
  for (let i = 0; i <= steps; i++) profile.push(section(i, 0));
  for (let i = steps; i >= 1; i--) profile.push(section(i, 3));
  profile.push([0, base + height / steps]);

  const revolve = (id, material, contour, count = 84) =>
    [id, material, ["revolve", [0, 0, 0], contour, count]];
  const scene = compileStudio({
    version: 1,
    joints: [],
    materials: {
      glaze: [preset.glaze, 0.17, 0.25, [], { clearcoat: 0.62, clearcoatRoughness: 0.18 }],
      gilt: [preset.metal, 0.82, 0.23],
      lacquer: [preset.foot, 0.25, 0.3],
    },
    parts: [
      revolve("body", "glaze", profile, sides),
      revolve("rim", "gilt", [
        [mouth - 3, lip], [mouth, lip], [mouth + 0.5, lip + 0.4], [mouth + 0.5, lip + 1.7],
        [mouth, lip + 2.2], [mouth - 3, lip + 2.2], [mouth - 3.5, lip + 1.7], [mouth - 3.5, lip + 0.4],
      ], sides),
      revolve("foot", "lacquer", [
        [0, 0], [heel + 2, 0], [heel + 3, 1], [heel + 3, 2], [heel + 2, 4],
        [heel - 1, 7], [heel - 1, 8], [0, 8],
      ]),
      revolve("band", "gilt", [
        [heel + 1, 2], [heel + 3, 2], [heel + 3.2, 2.2], [heel + 3.2, 3.1],
        [heel + 3, 3.3], [heel + 1, 3.3],
      ]),
      revolve("collar", "gilt", [
        [0, 8], [heel - 1, 8], [heel + 1, 9], [heel + 1, 10], [heel, base], [0, base],
      ]),
    ],
  });

  // Apply the same deformation on both sides of the wall and the matching gilt rim.
  // The circular heel stays fixed. Vertical scallops grow only near the mouth.
  const meshes = scene.meshes.map(mesh => {
    if (mesh.id !== "body" && mesh.id !== "rim") return mesh;
    const p = mesh.positions.slice();
    for (let i = 0; i < p.length; i += 3) {
      const t = Math.min(1, Math.max(0, (p[i + 1] * 1000 - base) / height));
      const angle = Math.atan2(p[i + 2], p[i]);
      const phase = flutes * (angle - twist * Math.PI / 180 * t);
      const wave = Math.cos(phase) - 0.22 * Math.cos(2 * phase);
      const depth = relief / 100 * Math.sin(Math.PI / 2 * Math.min(1, t * 5));
      const scale = 1 + depth * wave;
      p[i] *= scale;
      p[i + 2] *= scale;
      p[i + 1] += 0.00024 * relief * t ** 5 * Math.cos(flutes * (angle - twist * Math.PI / 180));
    }
    return recalculateNormals({ ...mesh, positions: p });
  });
  return validateScene({ ...scene, meshes });
}

function element(tag, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export function mountForms({ panel, openScene, status }) {
  const events = new AbortController();
  const { signal } = events;
  const picker = element("label", "Preset");
  const preset = element("select");
  preset.id = "form-preset";
  for (const [key, { title }] of Object.entries(presets)) preset.add(new Option(title, key));
  picker.append(preset);

  const edit = element("button", "Edit model");
  edit.id = "form-edit";
  edit.type = "button";
  edit.className = "primary";
  edit.addEventListener("click", () => panel.dispatchEvent(new CustomEvent("edit-model")), { signal });
  const inputs = new Map();
  const fields = element("fieldset");
  fields.append(element("legend", "Profile"));
  for (const [key, title, min, max, unit] of controls) {
    const label = element("label", title);
    const input = element("input");
    Object.assign(input, { id: "form-" + key, type: "range", min, max, step: 1 });
    label.htmlFor = input.id;
    const output = element("output");
    output.setAttribute("aria-hidden", "true");
    output.htmlFor.add(input.id);
    const read = () => {
      output.value = input.value + unit;
      input.setAttribute("aria-valuetext", output.value);
    };
    input.addEventListener("input", () => { read(); request(120); }, { signal });
    inputs.set(key, { input, read });
    label.append(output, input);
    fields.append(label);
  }
  panel.replaceChildren(element("h2", "Vessel design"), picker, fields, edit,
    element("p", "Open the current shape in the editor to sculpt it or change individual finishes."));

  let timer, revision = 0, running = false, queued = false;
  function request(delay) {
    revision++;
    edit.disabled = true;
    queued = false;
    clearTimeout(timer);
    timer = setTimeout(() => { queued = true; preview(); }, delay);
  }
  async function preview() {
    if (running || signal.aborted) return;
    running = true;
    queued = false;
    const current = revision;
    try {
      const [{ compileStudio }, { recalculateNormals }, { validateScene }] = await Promise.all([
        import("./dist/studio.js"), import("./dist/geometry.js"), import("./dist/index.js"),
      ]);
      if (signal.aborted || revision !== current) return;
      const values = Object.fromEntries([...inputs].map(([key, { input }]) => [key, input.valueAsNumber]));
      const scene = buildForm({ compileStudio, recalculateNormals, validateScene }, preset.value, values);
      await openScene(scene, presets[preset.value].title);
      if (!signal.aborted && revision === current) edit.disabled = false;
    } catch (error) {
      if (!signal.aborted && revision === current) status("Preview failed. " + error.message);
    } finally {
      running = false;
      if (queued) preview();
    }
  }
  function reset() {
    const { values } = presets[preset.value];
    for (const [key, { input, read }] of inputs) {
      input.value = values[key];
      read();
    }
    request(0);
  }
  preset.addEventListener("change", reset, { signal });
  reset();
  return { reset, dispose() { clearTimeout(timer); events.abort(); } };
}
