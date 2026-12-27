import { decodeLayers, layers } from "./material-layers.js";
import { array, reader, ref, run, uint, unitNormals, unpack, type Report } from "./glb-binary.js";
import { check, record, identifier, validateScene } from "./scene.js";

type Row = Record<string, unknown>;
type Reader = ReturnType<typeof reader>;
const list = (x: unknown, p: string) => (x === undefined ? [] : array(x, p));
const path = (key: string, i: number) => key + "[" + i + "]";
const common = ["name", "extras"];

function metadata(row: Row, p: string, report: Report, keys: string[]): Row {
  if (row.extras === undefined) return {};
  const extras = row.extras;
  if (
    !extras ||
    typeof extras !== "object" ||
    !Object.hasOwn(extras, "foundry") ||
    Object.keys(extras).length > 1
  )
    report.push({ path: p + ".extras", detail: "Vendor metadata stays in the original source." });
  if (!extras || typeof extras !== "object" || !Object.hasOwn(extras, "foundry")) return {};
  return record((extras as Row).foundry, p + ".extras.foundry", [], keys);
}

function identity(row: Row, meta: Row, kind: string, i: number) {
  const p = path(kind, i);
  if (row.name !== undefined) check(typeof row.name === "string", p + ".name", "invalid label");
  const id = meta.id === undefined ? kind + "-" + i : identifier(meta.id, p + ".id");
  check(meta.named === undefined || meta.named === true, p, "invalid identity flag");
  if (meta.named) check(row.name !== undefined, p, "missing label");
  return {
    id,
    ...(row.name !== undefined && (meta.named || row.name !== meta.id) ? { name: row.name } : {}),
  };
}

function finishes(doc: Row, r: Reader, report: Report) {
  const images = list(doc.images, "images").map((x, i) => {
    const p = path("images", i);
    const image = record(x, p, ["bufferView", "mimeType"], ["name"]);
    check(image.mimeType === "image/png", p, "only embedded RGB PNG supported");
    return r.image(image.bufferView, p);
  });
  const textures = list(doc.textures, "textures").map((x, i) => {
    const p = path("textures", i);
    return ref(images, record(x, p, ["source"], ["name"]).source, p);
  });
  const used = new Set<number[]>();
  const materials = list(doc.materials, "materials").map((x, i) => {
    const p = path("materials", i);
    const m = record(x, p, [], [...common, "pbrMetallicRoughness","alphaMode","emissiveFactor","extensions"]);
    const meta = metadata(m, p, report, ["id", "named"]);
    const q = p + ".pbrMetallicRoughness";
    const factors =
      m.pbrMetallicRoughness === undefined
        ? {}
        : record(
            m.pbrMetallicRoughness,
            q,
            [],
            ["baseColorFactor", "metallicFactor", "roughnessFactor", "baseColorTexture"],
          );
    const rgba = factors.baseColorFactor === undefined ? [1, 1, 1, 1] : array(factors.baseColorFactor, q);
    check(m.alphaMode===undefined||m.alphaMode==="BLEND"||m.alphaMode==="OPAQUE",p,"unsupported alpha mode");
    check(rgba.length === 4 && (m.alphaMode==="BLEND"||rgba[3]===1),q,"expected RGBA");
    let baseColorPng;
    if (factors.baseColorTexture !== undefined) {
      const t = record(factors.baseColorTexture, q + ".baseColorTexture", ["index"], ["texCoord"]);
      check(t.texCoord === undefined || t.texCoord === 0, q, "only TEXCOORD_0 supported");
      baseColorPng = ref(textures, t.index, q + ".baseColorTexture.index");
      used.add(baseColorPng);
    }
    return {
      ...identity(m, meta, "material", i),
      ...decodeLayers(m.extensions, p+".extensions", list(doc.extensionsUsed, "extensionsUsed")),
      baseColor: rgba.slice(0, 3),
      ...(m.alphaMode==="BLEND"?{opacity:rgba[3]}:{}),
      ...(m.emissiveFactor!==undefined?{emission:m.emissiveFactor}:{}),
      metallic: factors.metallicFactor === undefined ? 1 : factors.metallicFactor,
      roughness: factors.roughnessFactor === undefined ? 1 : factors.roughnessFactor,
      ...(baseColorPng ? { baseColorPng } : {}),
    };
  });
  check(
    images.every((x) => used.has(x)),
    "images",
    "unbound image",
  );
  return materials;
}

function geometry(doc: Row, r: Reader, report: Report) {
  const materials = finishes(doc, r, report);
  const unique = new Map<string, { mesh: Row; signature: string }>();
  const bindings = list(doc.meshes, "meshes").map((x, i) => {
    const p = path("meshes", i);
    const row = record(x, p, ["primitives"], common);
    const meta = metadata(row, p, report, ["id", "named"]);
    const info = identity(row, meta, "mesh", i);
    const parts = array(row.primitives, p);
    check(parts.length === 1, p + ".primitives", "expected one indexed primitive per mesh");
    const part = record(parts[0], p + ".primitives[0]", ["indices", "attributes"], ["mode", "material"]);
    check(part.mode === undefined || part.mode === 4, p + ".mode", "expected triangles");
    const attr = record(part.attributes, p + ".attributes", ["POSITION"], ["NORMAL", "TEXCOORD_0"]);
    const signature = JSON.stringify([info, attr.POSITION, attr.NORMAL, attr.TEXCOORD_0, part.indices]);
    const existing = unique.get(info.id);
    if (existing) check(existing.signature === signature && meta.id, p, "conflicting shared geometry");
    else {
      const positions = r.read(attr.POSITION, "VEC3", p + ".POSITION");
      const indices = r.read(part.indices, "SCALAR", p + ".indices", "index");
      const mesh: Row = { ...info, positions, indices };
      if (attr.NORMAL !== undefined) {
        const normals = r.read(attr.NORMAL, "VEC3", p + ".NORMAL");
        unitNormals(normals, p + ".NORMAL");
        mesh.normals = normals;
      }
      if (attr.TEXCOORD_0 !== undefined) mesh.uv = r.read(attr.TEXCOORD_0, "VEC2", p + ".TEXCOORD_0");
      unique.set(info.id, { mesh, signature });
    }
    const materialId =
      part.material === undefined ? undefined : ref(materials, part.material, p + ".material").id;
    return { meshId: info.id, materialId };
  });
  return { materials, meshes: [...unique.values()].map((e) => e.mesh), bindings };
}

function hierarchy(doc: Row, bindings: ReturnType<typeof geometry>["bindings"], report: Report) {
  const scenes = array(doc.scenes, "scenes");
  check(
    scenes.length === 1 && (doc.scene === undefined || doc.scene === 0),
    "scenes",
    "expected one default scene",
  );
  const roots = record(scenes[0], "scenes[0]", ["nodes"], ["name"]).nodes;
  const rows = array(doc.nodes, "nodes").map((x, i) => {
    const p = path("nodes", i);
    const row = record(x, p, [], [...common, "translation", "rotation", "scale", "mesh", "children"]);
    const meta = metadata(row, p, report, ["id", "named", "pivot", "joint", "offset"]);
    const children = list(row.children, p + ".children").map((c) => uint(c, p + ".children"));
    return { row, meta, children, p };
  });
  const parents = new Map<number, number | null>();
  function parent(index: number, owner: number | null) {
    ref(rows, index, "nodes");
    check(!parents.has(index), path("nodes", index), "multiple parents or repeated root");
    parents.set(index, owner);
  }
  for (const root of array(roots, "scenes[0].nodes")) parent(uint(root, "root"), null);
  rows.forEach(({ children }, i) => children.forEach((c) => parent(c, i)));
  check(rows.length && parents.size === rows.length, "nodes", "unreachable node");
  const helpers = new Set<number>();
  const owners = new Map<number, string>();
  const targets = new Map<number, { id: string; role: "all" | "translation" | "joint" }>();
  const items: { index: number; node: Row }[] = [];
  rows.forEach(({ row, meta, children, p }, i) => {
    if (meta.joint !== undefined || meta.offset !== undefined) return;
    const info = identity(row, meta, "node", i);
    let joint = row,
      body = row,
      pivot: unknown = [0, 0, 0];
    check(meta.pivot === undefined || meta.pivot === true, p, "invalid pivot marker");
    targets.set(i, { id: info.id, role: meta.pivot ? "translation" : "all" });
    if (meta.pivot) {
      check(
        children.length === 1 &&
          row.mesh === undefined &&
          row.rotation === undefined &&
          row.scale === undefined,
        p,
        "invalid pivot anchor",
      );
      const j = children[0]!,
        mid = rows[j]!;
      check(
        mid.meta.joint === info.id &&
          Object.keys(mid.meta).length === 1 &&
          mid.children.length === 1 &&
          mid.row.mesh === undefined &&
          mid.row.name === undefined,
        mid.p,
        "invalid joint",
      );
      const b = mid.children[0]!,
        tail = rows[b]!;
      helpers.add(j);
      helpers.add(b);
      joint = mid.row;
      body = tail.row;
      const pos = array(joint.translation, mid.p),
        neg = array(body.translation, tail.p);
      check(
        tail.meta.offset === info.id &&
          Object.keys(tail.meta).length === 1 &&
          body.rotation === undefined &&
          body.scale === undefined &&
          body.name === undefined &&
          neg.length === 3 &&
          pos.every((v, k) => typeof v === "number" && neg[k] === -v),
        tail.p,
        "invalid pivot offset",
      );
      pivot = pos;
      targets.set(j, { id: info.id, role: "joint" });
      owners.set(b, info.id);
    } else owners.set(i, info.id);
    const binding = body.mesh === undefined ? undefined : ref(bindings, body.mesh, p + ".mesh");
    if (binding) check(binding.materialId, p + ".mesh", "missing material binding");
    const transform = {
      translation: row.translation === undefined ? [0, 0, 0] : row.translation,
      rotation: joint.rotation === undefined ? [0, 0, 0, 1] : joint.rotation,
      scale: joint.scale === undefined ? [1, 1, 1] : joint.scale,
      pivot,
    };
    items.push({ index: i, node: { ...info, ...binding, transform } });
  });
  check(items.length + helpers.size === rows.length, "nodes", "orphan pivot helpers");
  const nodes = items.map(({ index, node }) => {
    const parent = parents.get(index)!;
    check(parent === null || owners.has(parent), path("nodes", index), "unexpected parent");
    return { ...node, parentId: parent === null ? null : owners.get(parent) };
  });
  return { nodes, targets };
}

function clips(doc: Row, r: Reader, targets: ReturnType<typeof hierarchy>["targets"], report: Report) {
  return list(doc.animations, "animations").map((x, i) => {
    const p = path("animations", i);
    const a = record(x, p, ["channels", "samplers"], common);
    const meta = metadata(a, p, report, ["id", "named", "durationMs", "loop", "motion"]);
    const samplers = array(a.samplers, p + ".samplers");
    const channels = array(a.channels, p + ".channels");
    check(channels.length, p, "empty animation");
    let end = 0;
    const tracks = channels.map((entry, k) => {
      const q = path(p + ".channels", k);
      const c = record(entry, q, ["target", "sampler"]);
      const t = record(c.target, q + ".target", ["node", "path"]);
      const target = targets.get(uint(t.node, q));
      const channel = t.path;
      check(
        target &&
          (channel === "translation" || channel === "rotation" || channel === "scale") &&
          (target.role === "all" || (channel === "translation") === (target.role === "translation")),
        q,
        "unsupported animation target",
      );
      const s = record(ref(samplers, c.sampler, q), q, ["input", "output"], ["interpolation", "extras"]);
      const hint = metadata(s, q, report, ["timeMs", "hold", "visibility"]);
      const mode = s.interpolation === undefined ? "LINEAR" : s.interpolation;
      check(mode === "STEP" || mode === "LINEAR", q + ".interpolation", "unsupported curve");
      const input = r.read(s.input, "SCALAR", q + ".input", "key");
      const width = channel === "rotation" ? 4 : 3;
      const values = r.read(s.output, width === 4 ? "VEC4" : "VEC3", q + ".output", "key");
      check(values.length === input.length * width, q, "key count mismatch");
      const ms = hint.timeMs === undefined ? input.map((t) => t * 1000) : array(hint.timeMs, q);
      check(ms.length === input.length, q, "wrong timing metadata length");
      const keys = input.map((sec, j) => {
        const timeMs = ms[j];
        check(
          typeof timeMs === "number" &&
            Math.fround(timeMs / 1000) === sec &&
            sec >= 0 &&
            (!j || sec > input[j - 1]!),
          q + ".input",
          "invalid or stale key times",
        );
        end = Math.max(end, timeMs);
        return { timeMs, value: values.slice(j * width, (j + 1) * width) };
      });
      if (hint.hold !== undefined) {
        const last = keys.pop()!;
        check(
          hint.hold === true &&
            keys.length &&
            last.timeMs === meta.durationMs &&
            last.value.every((v, i) => v === keys.at(-1)!.value[i]),
          q,
          "stale trailing hold",
        );
      }
      if (hint.visibility !== undefined) {
        check(hint.visibility === true && channel === "scale" && mode === "STEP" &&
          keys.every(k => k.value.every(n => n === 0) || k.value.every(n => n === 1)),
          q, "invalid visibility channel");
        return { nodeId: target.id, channel: "visibility", interpolation: "step",
          keys: keys.map(k => ({ timeMs: k.timeMs, value: k.value[0] === 1 })) };
      }
      return { nodeId: target.id, channel, interpolation: mode.toLowerCase(), keys };
    });
    if (meta.durationMs !== undefined)
      check(meta.durationMs === end, p + ".durationMs", "duration does not match longest sampler");
    return {
      ...identity(a, meta, "clip", i),
      tracks,
      durationMs: meta.durationMs === undefined ? end : meta.durationMs,
      loop: meta.loop === undefined ? false : meta.loop,
      ...(meta.motion === undefined ? {} : { motion: meta.motion }),
    };
  });
}

/** Import the supported GLB subset without filesystem, network or image decoding. */
export function importGLB(bytes: Uint8Array) {
  return run((report) => {
    const { data, binary } = unpack(bytes);
    const doc = record(
      data,
      "glb",
      ["asset", "scenes", "nodes"],
      [
        "scene",
        "meshes",
        "materials",
        "animations",
        "accessors",
        "buffers",
        "bufferViews",
        "images",
        "textures",
        "extensionsUsed",
        "extensionsRequired",
        "extras",
      ],
    );
    for (const key of ["extensionsUsed", "extensionsRequired"]) {
      for (const name of list(doc[key], key)) {
        check(typeof name === "string" && layers.includes(name), key, "unsupported extensions " + String(name));
        check(list(doc.extensionsUsed,"extensionsUsed").includes(name), key, "undeclared extension");
      }
    }
    const asset = record(doc.asset, "asset", ["version"], ["generator", "copyright", "extras", "minVersion"]);
    check(
      asset.version === "2.0" && (asset.minVersion === undefined || asset.minVersion === "2.0"),
      "asset.version",
      "expected glTF 2.0",
    );
    if (
      asset.extras !== undefined ||
      asset.generator !== "Foundry" ||
      asset.copyright !== undefined ||
      doc.extras !== undefined
    )
      report.push({
        path: "asset",
        detail: "Keep original bytes for provenance. Untagged IDs are scoped to this import.",
      });
    if (!binary.length)
      for (const key of ["meshes", "animations", "images", "accessors", "buffers", "bufferViews"])
        check(doc[key] === undefined, key, "missing binary data");
    function absent(): never {
      throw new Error("missing binary data");
    }
    const r = binary.length ? reader(doc, binary) : { read: absent, image: absent };
    const { materials, meshes, bindings } = geometry(doc, r, report);
    const { nodes, targets } = hierarchy(doc, bindings, report);
    const scene = validateScene({
      version: 1,
      units: "m",
      up: "Y",
      nodes,
      meshes,
      materials,
      clips: clips(doc, r, targets, report),
    });
    return { scene, report };
  });
}
