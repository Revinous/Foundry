import { compileSampler, localMatrix, multiply, slerp, type Pose } from "./animation.js";
import { add, dot, finite, mul, sub, unit, vector } from "./geometry-core.js";
import { between, direction, inverse, perpendicular, point, swing, xyz } from "./rig-math.js";
import { check, identifier, record, validateScene } from "./scene.js";
import type { Scene, Track, Vec3, Clip } from "./types.js";

export type RigWeight = number | readonly { timeMs: number; value: number }[];
export interface RigSpec {
  base: string;
  /** Ordered override layers. A mask excludes nodes not listed. */
  layers?: readonly { clip: string; weight: RigWeight; mask?: readonly string[] }[];
  /** Two rigid segments. Pole is a world position. Bend is elbow flexion in radians. */
  chains?: readonly {
    root: string;
    middle: string;
    tip: string;
    target: string;
    pole: Vec3;
    bend?: readonly [number, number];
  }[];
  /** Rest pose is the skin bind pose. One influence list per vertex. */
  deform?: readonly {
    nodeId: string;
    weights?: readonly (readonly { bone: string; weight: number }[])[];
    shapes?: readonly { id: string; delta: readonly number[]; weight: RigWeight }[];
  }[];
}

export interface RigPose extends Pose {
  contacts: readonly { tip: string; target: string; bend: number; limited: boolean; gap: number }[];
}

function validateWeight(w: RigWeight, duration: number) {
  if (typeof w === "number") {
    check(w >= 0 && w <= 1, "weight", "expected 0 to 1");
    return;
  }
  check(Array.isArray(w) && w.length, "weight", "empty envelope");
  let previous = -1;
  for (const key of w) {
    record(key, "weight", ["timeMs", "value"]);
    check(
      finite(key.timeMs) >= 0 && key.timeMs <= duration && key.timeMs > previous,
      "weight",
      "invalid time",
    );
    check(finite(key.value) >= 0 && key.value <= 1, "weight", "expected 0 to 1");
    previous = key.timeMs;
  }
}

function weight(w: RigWeight, t: number) {
  if (typeof w === "number") return w;
  const i = w.findIndex((k) => k.timeMs > t);
  if (i < 0) return w[w.length - 1]!.value;
  if (!i) return w[0]!.value;
  const a = w[i - 1]!,
    b = w[i]!;
  return a.value + (b.value - a.value) * ((t - a.timeMs) / (b.timeMs - a.timeMs));
}

function match(scene: Scene, id: string) {
  const clip = scene.clips.find((c) => c.id === id);
  check(clip, "rig", "unknown clip " + id);
  // Evaluate the exact final key when baking, even for looping playback.
  const { motion: _, ...playback } = clip;
  return { clip, at: compileSampler({ ...scene, clips: [{ ...playback, loop: false }] }, id) };
}

function buildRig(scene: Scene, spec: RigSpec) {
  record(spec, "rig", ["base"], ["layers", "chains", "deform"]);
  for (const field of ["chains", "layers", "deform"] as const) {
    check(spec[field] === undefined || Array.isArray(spec[field]), field, "expected array");
  }
  const base = match(scene, spec.base);
  const duration = base.clip.durationMs;
  const nodes = scene.nodes;
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  function find(id: string) {
    const i = index.get(id);
    check(i !== undefined, "rig", "unknown node " + id);
    return i;
  }
  const parent = nodes.map((n) => (n.parentId === null ? -1 : find(n.parentId)));
  const children = nodes.map(() => [] as number[]),
    order: number[] = [];
  parent.forEach((p, i) => (p < 0 ? order : children[p]!).push(i));
  for (const i of order) for (const child of children[i]!) order.push(child);
  // Never quietly reinterpret a locked support or override an authored hinge/slider.
  const locked = new Set(base.clip.motion?.joints.map((j) => j.nodeId));
  for (const id of base.clip.motion?.fixed ?? []) {
    for (let i = find(id); i >= 0; i = parent[i]!) locked.add(nodes[i]!.id);
  }
  const layers = (spec.layers ?? []).map((layer) => {
    record(layer, "layer", ["clip", "weight"], ["mask"]);
    validateWeight(layer.weight, duration);
    const { clip, at } = match(scene, layer.clip);
    check(clip.durationMs === duration && !clip.meshSamples?.length, "layer", "incompatible clip");
    check(!clip.tracks.some((t) => t.channel === "visibility"), "layer", "visibility belongs to base");
    check(layer.mask === undefined || Array.isArray(layer.mask), "mask", "expected nodes");
    const mask = layer.mask?.map(find);
    check(!mask || (mask.length > 0 && mask.length === new Set(mask).size), "mask", "invalid nodes");
    const tracks = clip.tracks.filter((t) => !mask || mask.includes(find(t.nodeId)));
    check(tracks.length > 0, "layer", "empty layer");
    check(
      tracks.every((track) => !locked.has(track.nodeId)),
      "layer",
      "protected motion binding",
    );
    return { tracks, at, envelope: layer.weight };
  });

  const chains = (spec.chains ?? []).map((c) => {
    record(c, "chain", ["root", "middle", "tip", "target", "pole"], ["bend"]);
    const [min, max] = c.bend ?? [0, Math.PI];
    if (c.bend !== undefined) vector(c.bend, 2);
    vector(c.pole);
    check(min >= 0 && min <= max && max <= Math.PI, "chain", "invalid bend limits");
    const r = find(c.root),
      m = find(c.middle),
      tip = find(c.tip),
      target = find(c.target);
    check(!locked.has(c.root) && !locked.has(c.middle), "chain", "protected motion binding");
    check(parent[m] === r && parent[tip] === m, "chain", "expected direct two-bone chain");
    for (let i = tip; i >= 0; i = parent[i]!) {
      const t = nodes[i]!.transform;
      check(
        t.scale.every((n) => n === 1) && t.pivot.every((n) => n === 0),
        "chain",
        "requires rigid origins",
      );
      check(
        ![base.clip, ...layers].some((b) =>
          b.tracks.some((k) => k.nodeId === nodes[i]!.id && k.channel === "scale"),
        ),
        "chain",
        "animated scale",
      );
    }
    return { r, m, tip, target, min, max, pole: c.pole };
  });
  const roots = new Set(chains.map((c) => c.r));
  check(roots.size === chains.length, "chain", "overlapping solvers");
  for (const c of chains) {
    for (let i = parent[c.r]!; i >= 0; i = parent[i]!) check(!roots.has(i), "chain", "nested solvers");
    for (let i = c.target; i >= 0; i = parent[i]!) check(!roots.has(i), "chain", "dependent target");
  }

  const meshes = new Map(scene.meshes.map((m) => [m.id, m]));
  const bind = compileSampler(scene, null)(0).nodes;
  const assigned = new Set(base.clip.meshSamples?.map((s) => s.meshId));
  const skins = (spec.deform ?? []).map((s) => {
    record(s, "deform", ["nodeId"], ["weights", "shapes"]);
    const i = find(s.nodeId),
      meshId = nodes[i]!.meshId;
    check(
      meshId && !assigned.has(meshId) && nodes.filter((n) => n.meshId === meshId).length === 1,
      s.nodeId,
      "expected an unshared, undeformed mesh",
    );
    assigned.add(meshId);
    const mesh = meshes.get(meshId)!;
    check(!locked.has(s.nodeId), "deform", "protected motion binding");
    check(s.shapes === undefined || Array.isArray(s.shapes), "deform", "expected shapes");
    check(s.weights === undefined || Array.isArray(s.weights), "deform", "expected weights");
    const shapes = s.shapes ?? [];
    check(s.weights || shapes.length, meshId, "empty deformation");
    const named = new Set<string>();
    for (const shape of shapes) {
      record(shape, "shape", ["id", "delta", "weight"]);
      check(!named.has(identifier(shape.id, "shape")), shape.id, "duplicate shape");
      named.add(shape.id);
      vector(shape.delta, mesh.positions.length);
      validateWeight(shape.weight, duration);
    }
    const offsets = new Map<number, number[]>();
    if (s.weights) {
      check(s.weights.length * 3 === mesh.positions.length, meshId, "missing vertex weights");
      for (const row of s.weights) {
        check(Array.isArray(row), "skin", "invalid weight row");
        const seen = new Set<string>();
        let total = 0;
        for (const influence of row) {
          record(influence, "skin", ["bone", "weight"]);
          const b = find(influence.bone);
          check(!seen.has(influence.bone) && finite(influence.weight) > 0, "skin", "invalid influence");
          seen.add(influence.bone);
          total += influence.weight;
          if (!offsets.has(b)) offsets.set(b, multiply(inverse(bind[b]!.worldMatrix), bind[i]!.worldMatrix));
        }
        check(Math.abs(total - 1) < 1e-8, "skin", "weights must sum to one");
      }
    }
    return { i, mesh, shapes, offsets, weights: s.weights };
  });

  function evaluate(timeMs: number): RigPose {
    const prior = base.at(timeMs);
    const locals = prior.nodes.map((n) => n.local);
    for (const layer of layers) {
      const w = weight(layer.envelope, timeMs);
      if (w === 0) continue;
      const frame = layer.at(timeMs);
      for (const { nodeId, channel } of layer.tracks) {
        if (channel === "visibility") continue;
        const i = find(nodeId),
          a = locals[i]!,
          b = frame.nodes[i]!.local;
        const next =
          channel === "rotation"
            ? slerp(a.rotation, b.rotation, w)
            : add(mul(a[channel], 1 - w), mul(b[channel], w));
        locals[i] = { ...a, [channel]: next };
      }
    }
    const world: number[][] = [];
    function update(i: number) {
      const p = parent[i]!,
        local = localMatrix(locals[i]!);
      world[i] = p < 0 ? local : multiply(world[p]!, local);
      check(world[i]!.every(Number.isFinite), "rig", "nonfinite world transform");
    }
    for (const i of order) update(i);
    function aim(i: number, child: number, goal: Vec3) {
      const local = locals[i]!,
        p = parent[i]!;
      const v = p < 0 ? goal : direction(inverse(world[p]!), goal);
      const from = direction(localMatrix(local), locals[child]!.translation);
      locals[i] = { ...local, rotation: swing(local.rotation, from, v) };
      update(i);
    }
    const contacts = chains.map(({ r, m, tip, target, min, max, pole }) => {
      const origin = xyz(world[r]!, 12),
        end = xyz(world[target]!, 12);
      const d = sub(end, origin),
        distance = Math.hypot(...d);
      const a = Math.hypot(...locals[m]!.translation),
        b = Math.hypot(...locals[tip]!.translation);
      check(a > 0 && b > 0, "chain", "zero length segment");
      const cosine = (distance * distance - a * a - b * b) / (2 * a * b);
      const bend = Math.max(min, Math.min(max, Math.acos(Math.max(-1, Math.min(1, cosine)))));
      const forward = distance > 0 ? unit(d) : unit(xyz(world[r]!));
      const offset = sub(pole, origin);
      const projected = sub(offset, mul(forward, dot(offset, forward)));
      const up = Math.hypot(...projected) > 1e-10 ? unit(projected) : perpendicular(forward);
      const angle = Math.atan2(b * Math.sin(bend), a + b * Math.cos(bend));
      const side = (theta: number) => add(mul(forward, Math.cos(theta)), mul(up, Math.sin(theta)));
      aim(r, m, side(angle));
      aim(m, tip, side(angle - bend));
      update(tip);
      const gap = Math.hypot(...sub(xyz(world[tip]!, 12), end));
      return { tip: nodes[tip]!.id, target: nodes[target]!.id, bend, gap, limited: gap > 1e-8 };
    });
    if (chains.length) for (const i of order) update(i);
    const deformed = skins.map(({ i, mesh, shapes, offsets, weights }) => {
      const positions = [...mesh.positions];
      for (const s of shapes) {
        const w = weight(s.weight, timeMs);
        for (let n = 0; n < positions.length; n++) positions[n] = finite(positions[n]! + s.delta[n]! * w);
      }
      if (weights) {
        const unpose = inverse(world[i]!);
        const palette = new Map<number, number[]>();
        for (const [b, offset] of offsets) palette.set(b, multiply(unpose, multiply(world[b]!, offset)));
        weights.forEach((row, k) => {
          const pos = xyz(positions, k * 3);
          let p: Vec3 = [0, 0, 0];
          for (const { bone, weight: w } of row) p = add(p, mul(point(palette.get(find(bone))!, pos), w));
          for (let j = 0; j < 3; j++) positions[k * 3 + j] = finite(p[j]!);
        });
      }
      return { meshId: mesh.id, positions };
    });
    const meshSamples = [...(prior.meshSamples ?? []), ...deformed];
    return {
      timeMs,
      contacts,
      ...(meshSamples.length ? { meshSamples } : {}),
      nodes: prior.nodes.map((n, i) => ({ ...n, local: locals[i]!, worldMatrix: world[i]! })),
    };
  }

  const sample = (timeMs: number) => {
    finite(timeMs);
    const t = base.clip.loop ? timeMs % duration : Math.max(0, Math.min(timeMs, duration));
    return evaluate(t < 0 ? t + duration : t || 0);
  };

  function occluders(timeMs: number, eye: Vec3, target: string) {
    vector(eye);
    const pose = sample(timeMs),
      index = find(target);
    const end = xyz(pose.nodes[index]!.worldMatrix, 12);
    const blockers: string[] = [];
    pose.nodes.forEach((n, i) => {
      const id = nodes[i]!.meshId;
      if (!id || i === index || n.hidden) return;
      const mesh = meshes.get(id)!;
      const p = pose.meshSamples?.find((row) => row.meshId === id)?.positions ?? mesh.positions;
      const vertex = (k: number) => point(n.worldMatrix, xyz(p, 3 * mesh.indices[k]!));
      for (let k = 0; k < mesh.indices.length; k += 3)
        if (between(eye, end, vertex(k), vertex(k + 1), vertex(k + 2))) {
          blockers.push(n.id);
          break;
        }
    });
    return blockers;
  }

  function bake(id: string, timesMs: readonly number[]) {
    identifier(id, "bake");
    check(!scene.clips.some((c) => c.id === id), id, "clip already exists");
    check(
      Array.isArray(timesMs) &&
        timesMs[0] === 0 &&
        timesMs.at(-1) === duration &&
        timesMs.every((t, i) => Number.isFinite(t) && (!i || t > timesMs[i - 1]!)),
      id,
      "expected increasing times from zero through duration",
    );
    const frames = timesMs.map(evaluate);
    const tracks: Track[] = base.clip.tracks.filter((t) => t.channel === "visibility");
    nodes.forEach((node, i) => {
      for (const channel of ["translation", "rotation", "scale"] as const) {
        const values = frames.map((p) => p.nodes[i]!.local[channel]);
        if (values.every((v) => v.every((x, j) => x === node.transform[channel][j]))) continue;
        tracks.push({
          nodeId: node.id,
          channel,
          interpolation: "linear",
          keys: values.map((value, j) => ({ timeMs: timesMs[j]!, value })),
        } as Track);
      }
    });
    const meshSamples = (frames[0]!.meshSamples ?? []).map((row, i) => ({
      meshId: row.meshId,
      timesMs: [...timesMs],
      positions: frames.map((p) => p.meshSamples![i]!.positions),
    }));
    const clip: Clip = {
      id,
      tracks,
      durationMs: duration,
      loop: base.clip.loop,
      ...(meshSamples.length ? { meshSamples } : {}),
    };
    const baked = validateScene(structuredClone({ ...scene, clips: [...scene.clips, clip] }));
    return {
      scene: baked,
      losses: [
        "Clip stores sampled transforms and local mesh positions. Retain the rig spec for editable constraints and weights.",
        "Linear and shortest-arc interpolation between keys can miss steps, rotations or contact. Visibility keeps exact step times.",
        ...(meshSamples.length
          ? ["Shape keys and bone influences are flattened. Recompute normals from the deformed surface."]
          : []),
      ],
    };
  }
  return { sample, occluders, bake };
}

/** Compile once and seek independently. All source geometry and curves are snapshotted. */
export function compileRig(scene: Scene, spec: RigSpec) {
  return buildRig(structuredClone(validateScene(scene)), structuredClone(spec));
}
