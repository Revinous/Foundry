import { inspectTopology } from "./dist/geometry.js";

export function isStroke(op) {
  return op.kind === "sculpt" || op.kind === "refine";
}

// Keep input and history outside the renderer. Only a successful revision updates the active stack.
export function sculptTools({ canvas, hit, selected, commit, pause, blocked }) {
  const $ = (id) => document.getElementById(id);
  const toolbar = $("brushes"),
    status = $("brush-state"),
    cursor = $("cursor");
  const undo = $("back-stroke"),
    redo = $("next-stroke");
  let stroke,
    future = [],
    active,
    pending = false;
  function cancel() {
    stroke = undefined;
    cursor.hidden = true;
  }
  function finish() {
    cancel();
    active = undefined;
    toolbar.hidden = true;
    $("sculpt").setAttribute("aria-pressed", "false");
    canvas.classList.remove("painting");
    future = [];
  }
  function refresh() {
    if (!active) return;
    const part = selected();
    if (!part || part.id !== active) return finish();
    undo.disabled = pending || !part.stack.some(isStroke);
    redo.disabled = pending || !future.length;
    const t = inspectTopology(part.mesh);
    $("topology").textContent =
      t.triangles.toLocaleString() +
      " triangles · " +
      t.boundaryEdges +
      " open edges · " +
      (t.degenerateFaces + t.inconsistentEdges + t.nonManifoldEdges) +
      " defects";
  }
  async function apply(op) {
    if (!active || pending || blocked()) return;
    const part = selected();
    if (!part || part.id !== active) return finish();
    const stack = part.stack.slice();
    const last = stack.at(-1);
    if (op === "undo") {
      if (!last || !isStroke(last)) return;
      stack.pop();
    } else if (op === "redo") {
      if (!future.length) return;
      stack.push(future.at(-1));
    } else stack.push(op);
    pending = true;
    undo.disabled = redo.disabled = true;
    status.textContent = "Applying…";
    try {
      if (!(await commit(part, stack))) throw Error("Could not preview this stroke");
      if (op === "undo") future.push(last);
      else if (op === "redo") future.pop();
      else future = [];
      const total = stack.filter(isStroke).length;
      status.textContent = part.name + " · " + total + (total === 1 ? " stroke" : " strokes");
    } catch (e) {
      status.textContent = e.message;
    } finally {
      pending = false;
      refresh();
    }
  }
  undo.onclick = () => apply("undo");
  redo.onclick = () => apply("redo");
  $("done-sculpt").onclick = finish;
  $("sculpt").onclick = () => {
    if (active) return finish();
    if (blocked()) return;
    const part = selected();
    if (!part) return;
    pause();
    active = part.id;
    toolbar.hidden = false;
    $("sculpt").setAttribute("aria-pressed", "true");
    canvas.classList.add("painting");
    status.textContent = "Draw on " + part.name + " · Alt-drag to orbit";
    refresh();
    canvas.focus({ preventScroll: true });
    canvas.scrollIntoView({ block: "nearest" });
  };
  $("brush").onchange = () => {
    $("strength").disabled = $("brush").value === "refine";
  };
  function move(e) {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left,
      y = e.clientY - r.top;
    const radius = +$("radius").value;
    cursor.hidden = false;
    cursor.style.cssText =
      "left:" +
      (canvas.offsetLeft + x) +
      "px;top:" +
      (canvas.offsetTop + y) +
      "px;width:" +
      radius * 2 +
      "px;height:" +
      radius * 2 +
      "px";
    if (!stroke || e.pointerId !== stroke.pointer) return;
    if (stroke.last && Math.hypot(x - stroke.last.x, y - stroke.last.y) < radius * 0.23) return;
    const point = hit(x / r.width, y / r.height);
    if (point?.id !== active) return;
    stroke.last = { x, y };
    stroke.radius ??= radius * point.unitsPerPixel;
    stroke.centers.push(point.point);
  }
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (!active || e.altKey || e.shiftKey || e.button !== 0) return;
      e.stopImmediatePropagation();
      if (pending || blocked() || !e.isPrimary) return;
      canvas.setPointerCapture(e.pointerId);
      stroke = { pointer: e.pointerId, centers: [] };
      pause();
      move(e);
    },
    true,
  );
  canvas.addEventListener("pointermove", (e) => {
    if (active && !e.altKey && !e.shiftKey) move(e);
    else cursor.hidden = true;
  });
  canvas.addEventListener("pointerleave", () => {
    cursor.hidden = true;
  });
  canvas.addEventListener("pointercancel", cancel);
  canvas.addEventListener("lostpointercapture", cancel);
  canvas.addEventListener(
    "pointerup",
    (e) => {
      if (!stroke || e.pointerId !== stroke.pointer) return;
      e.stopImmediatePropagation();
      move(e);
      const { centers, radius } = stroke;
      cancel();
      if (!centers.length) {
        status.textContent = "Draw directly on the selected part.";
        return;
      }
      const brush = $("brush").value;
      const region = { centers, radius, mirrorX: $("mirror").checked };
      apply(
        brush === "refine"
          ? { kind: "refine", ...region }
          : {
              kind: "sculpt",
              brush,
              ...region,
              strength: +$("strength").value / 100,
              ...(brush === "detail" ? { seed: 1, spacing: radius * 0.32 } : {}),
            },
      );
    },
    true,
  );
  canvas.addEventListener(
    "keydown",
    (e) => {
      if (active && e.key === "Escape") {
        e.stopImmediatePropagation();
        if (stroke) cancel();
        else finish();
      }
    },
    true,
  );
  return { finish, refresh };
}
