// Only fixed, first-party samples can be fetched. User files stay in this tab.
export const gallery = {
  mochi: { title: "Mochi", selected: "coat", zoom: 0.94, yaw: 0.28, pitch: 0.14 },
  iris: { title: "Iris", selected: "petal-0", zoom: 0.97, yaw: 0.15, pitch: 0.38 },
  fox: { title: "Porcelain Fox", selected: "crescent", zoom: 1.12, yaw: 0.31, pitch: 0.24 },
  kinetic: { title: "Kinetic Sculpture", selected: "counterweight", zoom: 1.08, yaw: 0.38, pitch: 0.19 },
  balance: { title: "Balance", selected: "weight", zoom: 1, yaw: 0.42, pitch: 0.27 },
};

export async function readModel(key) {
  if (key !== "fox" && key !== "kinetic") throw Error("Unknown gallery model");
  const response = await fetch("./models/" + key + ".glb.gz", { credentials: "omit" });
  if (!response.ok) throw Error("Could not open " + gallery[key].title);
  const data = await response.arrayBuffer();
  // Some hosts already decode gzip on the wire.
  if (new Uint8Array(data)[0] !== 31) return new Uint8Array(data);
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Retarget only the selected part when a finish has multiple users.
export function finishChanges(scene, selected, patch) {
  const node = scene.nodes.find((n) => n.id === selected);
  const material = scene.materials.find((m) => m.id === node?.materialId);
  if (!material) throw Error("Select a surface first");
  const value = { ...material, ...patch };
  if (!scene.nodes.some((n) => n !== node && n.materialId === material.id))
    return [{ op: "replace", table: "materials", value }];
  let i = 1;
  while (scene.materials.some((m) => m.id === "finish-" + i)) i++;
  value.id = "finish-" + i;
  return [
    { op: "add", table: "materials", value },
    { op: "replace", table: "nodes", value: { ...node, materialId: value.id } },
  ];
}

// Derive a readable recipe from the two snapshots. Do not serialize mesh or image bytes.
export function sceneCode(original, current, clip, time, shapes = new Map()) {
  const lines = [];
  const fmt = (value) => JSON.stringify(value, null, 2);
  const needs = new Set(["compileSampler", "exportGLB"]);
  for (const [id, modifiers] of shapes) {
    lines.push(
      '{ op: "replace", table: "meshes", value: modifyGeometry(scene.meshes.find(m => m.id === ' +
        fmt(id) +
        "), " +
        fmt(modifiers) +
        ") }",
    );
  }
  for (const table of ["materials", "nodes", "clips"]) {
    for (const value of current[table]) {
      const old = original[table].find((v) => v.id === value.id);
      if (old && JSON.stringify(old) === JSON.stringify(value)) continue;
      const op = old ? "replace" : "add";
      let expr;
      if (table === "materials") {
        const { baseColorPng, ...finish } = value;
        const owner = current.nodes.find((n) => n.materialId === value.id);
        const sourceId = old?.id ?? original.nodes.find((n) => n.id === owner?.id)?.materialId;
        expr = baseColorPng
          ? "{ ...scene.materials.find(m => m.id === " + fmt(sourceId) + "), ..." + fmt(finish) + " }"
          : fmt(finish);
      } else if (table === "clips") {
        needs.add("authorMotion");
        const { tracks, ...draft } = value;
        expr = "authorMotion(scene, " + fmt(draft) + ")";
      } else expr = fmt(value);
      lines.push('{ op: "' + op + '", table: "' + table + '", value: ' + expr + " }");
    }
  }
  if (lines.length) {
    needs.add("applyEdits");
    needs.add("sceneDigest");
  }
  const code = [
    ...(shapes.size ? ['import { modifyGeometry } from "@revinous/foundry/geometry";'] : []),
    "import { " + [...needs].join(", ") + ' } from "@revinous/foundry";',
    "",
    "// Pass the original scene before your edits.",
    "export async function replay(scene) {",
  ];
  if (lines.length)
    code.push(
      "  const revision = await applyEdits(scene, {",
      "    base: await sceneDigest(scene),",
      "    edits: [",
      lines.join(",\n").replace(/^/gm, "      "),
      "    ]",
      "  });",
      "  scene = revision.scene;",
    );
  code.push(
    "  const at = compileSampler(scene, " + fmt(clip?.id ?? null) + ");",
    "  return { pose: at(" + Math.round(time) + "), glb: exportGLB(scene).bytes };",
    "}",
  );
  return code.join("\n");
}
