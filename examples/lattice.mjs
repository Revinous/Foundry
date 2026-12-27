// The editable cage lives in the original part's local frame. Reopening or
// cancelling the dialog must never mutate the saved operation by reference.
export function latticeEditor(mesh) {
  const get = (id) => document.getElementById(id);
  const grid = get("cage-grid");
  const depth = get("cage-plane");
  const fields = ["x", "y", "z"].map((axis) => get("cage-" + axis));
  const key = (i) => [i % 3, 2 - Math.floor(i / 3), Number(depth.value)];
  const name = (i) =>
    ["Top", "Middle", "Bottom"][Math.floor(i / 3)] + " " + ["left", "centre", "right"][i % 3];
  const edits = new Map();
  let selected;
  const buttons = Array.from({ length: 9 }, (_, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.title = name(i);
    b.setAttribute("aria-label", name(i));
    b.onclick = () => show(i);
    return b;
  });
  grid.replaceChildren(...buttons);
  function paint() {
    buttons.forEach((b, i) => {
      const moved = edits.has(String(key(i)));
      b.textContent = moved ? "◆" : "●";
      b.toggleAttribute("data-moved", moved);
      b.setAttribute("aria-pressed", String(i === selected));
      b.setAttribute("aria-label", name(i) + (moved ? ", moved" : ""));
    });
    get("cage-count").textContent = edits.size ? edits.size + " moved" : "";
    get("cage-label").textContent = depth.selectedOptions[0].text + " · " + name(selected);
    get("cage-clear").disabled = !edits.has(String(key(selected)));
  }
  function show(i) {
    selected = i;
    const delta = edits.get(String(key(i))) ?? [0, 0, 0];
    fields.forEach((f, n) => (f.value = String(delta[n] * 1000)));
    paint();
  }
  fields.forEach((f, n) => {
    f.oninput = () => {
      if (!Number.isFinite(f.valueAsNumber)) return;
      const id = String(key(selected));
      const delta = edits.get(id) ?? [0, 0, 0];
      delta[n] = f.valueAsNumber / 1000;
      if (delta.some(Boolean)) edits.set(id, delta);
      else edits.delete(id);
      paint();
    };
  });
  depth.onchange = () => show(selected);
  get("cage-clear").onclick = () => {
    edits.delete(String(key(selected)));
    show(selected);
  };
  return {
    fill(op) {
      edits.clear();
      for (const [point, offset] of op?.offsets ?? []) edits.set(String(point), [...offset]);
      const [x, y, z] = op?.offsets[0]?.[0] ?? [1, 1, 2];
      depth.value = String(z);
      show((2 - y) * 3 + x);
    },
    value() {
      if (!edits.size) return null;
      const min = [Infinity, Infinity, Infinity],
        max = min.map(() => -Infinity);
      mesh.positions.forEach((v, i) => {
        const a = i % 3;
        min[a] = Math.min(min[a], v);
        max[a] = Math.max(max[a], v);
      });
      const span = Math.max(...max.map((v, i) => v - min[i]));
      min.forEach((v, i) => {
        if (v === max[i]) {
          min[i] -= span / 2;
          max[i] += span / 2;
        }
      });
      const offsets = Array.from(edits, ([key, offset]) => [key.split(",").map(Number), [...offset]]);
      return { kind: "lattice", min, max, offsets };
    },
  };
}
