import { applyEdits, authorMotion } from "./dist/index.js";

const $ = (id) => document.getElementById(id);
const vector = (s) => s.trim().split(/\s+/).map(Number);
const keyText = (driver) =>
  driver === "event" ? "0, 0\n900, 0.22" : "0, 0\n1000, 0.22\n3000, -0.22\n4000, 0";
const hint = () =>
  ($("keyhint").textContent =
    ($("kind").value === "rotor"
      ? "Use Timeline. Start at 0 radians, then move in one direction to a whole turn (±6.283185307179586) or multiple. Set limits to cover that range."
      : $("driver").value === "event"
      ? "Start at zero and end away from zero. Select a moving part to travel, then clear to return."
      : "Start and end at zero. Press Play to preview.") +
    " Pivot edits affect every clip on this component.");

export function editMotion({ scene, clip, digest, selected, commit, undo }) {
  const editor = $("editor"),
    target = $("target"),
    binding = $("binding");
  const nodes = new Map(scene.nodes.map((n) => [n.id, n]));
  const current = clip?.motion;
  const id = unique("movement", scene.clips);
  function unique(prefix, records) {
    let i = 1;
    while (records.some((c) => c.id === prefix + i)) i++;
    return prefix + i;
  }
  target.replaceChildren(...scene.nodes.map((n) => new Option(n.name ? n.name + " · " + n.id : n.id, n.id)));
  binding.replaceChildren(
    ...(current?.joints ?? []).map((j) => new Option(j.id + " · " + clip.id, j.id)),
    new Option("New clip · " + id, ""),
  );
  function pivot() {
    $("pivot").value = nodes.get(target.value).transform.pivot.join(" ");
  }
  function fill() {
    const j = current?.joints.find((j) => j.id === binding.value);
    target.value = j?.nodeId ?? clip?.tracks[0]?.nodeId ?? selected ?? scene.nodes[0].id;
    pivot();
    $("axis").value = (j?.axis ?? [0, 0, 1]).join(" ");
    $("kind").value = j?.kind ?? "hinge";
    $("driver").value = j ? current.driver : "timeline";
    $("supports").value = j ? current.fixed.join(" ") : "";
    $("ease").value = j?.easing ?? "smoothstep";
    $("min").value = j?.min ?? -0.3;
    $("max").value = j?.max ?? 0.3;
    $("keys").value = j ? j.keys.map((k) => k.timeMs + ", " + k.value).join("\n") : keyText("timeline");
    $("problem").textContent = "";
    $("driver").disabled = !!j && current.joints.length > 1;
    hint();
  }
  binding.onchange = fill;
  target.onchange = pivot;
  const rotorKeys = "0, 0\n4000, " + 2 * Math.PI;
  $("kind").onchange = () => {
    if (!binding.value && $("kind").value === "rotor" && ["event", "timeline"].some(d => $("keys").value === keyText(d))) {
      $("driver").value = "timeline";
      $("min").value = 0;
      $("max").value = 2 * Math.PI;
      $("ease").value = "linear";
      $("keys").value = rotorKeys;
    } else if (!binding.value && $("kind").value !== "rotor" && $("keys").value === rotorKeys) {
      $("keys").value = keyText($("driver").value);
      $("min").value = -0.3;
      $("max").value = 0.3;
    }
    hint();
  };
  $("driver").onchange = () => {
    if (["event", "timeline"].some((d) => $("keys").value === keyText(d)))
      $("keys").value = keyText($("driver").value);
    hint();
  };
  async function attempt(fn) {
    if ($("apply").disabled) return;
    $("apply").disabled = true;
    try {
      await fn();
      editor.close();
    } catch (err) {
      $("problem").textContent = err.message;
    } finally {
      $("apply").disabled = false;
    }
  }
  $("undo").disabled = !undo;
  $("undo").onclick = () => attempt(undo);
  $("cancel").onclick = () => editor.close();
  $("author").onsubmit = (e) => {
    e.preventDefault();
    attempt(async () => {
      const keys = $("keys")
        .value.trim()
        .split("\n")
        .map((line) => {
          const pair = line.split(",");
          if (pair.length !== 2 || !pair.every((x) => x.trim()))
            throw Error("Use one time, value pair per line.");
          return { timeMs: Number(pair[0]), value: Number(pair[1]) };
        });
      const node = nodes.get(target.value);
      const pivot = vector($("pivot").value);
      const joint = {
        id: binding.value || "joint1",
        nodeId: node.id,
        axis: vector($("axis").value),
        kind: $("kind").value,
        min: +$("min").value,
        max: +$("max").value,
        easing: $("ease").value,
        keys,
      };
      const driver = $("driver").value;
      const joints = binding.value ? current.joints.map((j) => (j.id === joint.id ? joint : j)) : [joint];
      const draft = authorMotion(scene, {
        ...(binding.value ? clip : { id, name: "Motion " + id.slice(8) }),
        durationMs: keys.at(-1).timeMs,
        loop: driver === "timeline" && (!binding.value || clip.loop || current.driver === "event"),
        motion: { version: 1, driver, fixed: $("supports").value.split(/\s+/).filter(Boolean), joints },
      });
      const { scene: next } = await applyEdits(scene, {
        base: digest,
        edits: [
          { op: "replace", table: "nodes", value: { ...node, transform: { ...node.transform, pivot } } },
          { op: binding.value ? "replace" : "add", table: "clips", value: draft },
        ],
      });
      await commit(next, draft.id);
    });
  };
  fill();
  editor.showModal();
}
