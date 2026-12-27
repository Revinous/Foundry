// Pose baker. Studio coordinates and distances are millimetres. Velocities use seconds.
import { compileStudio } from "../../dist/studio.js";
import { check, identifier, record, validateScene } from "../../dist/scene.js";
import { sub, add, dot, mul } from "../../dist/geometry-core.js";

const id = { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$" };
const xyz = {
  type: "array",
  minItems: 3,
  maxItems: 3,
  items: { type: "number", minimum: -50000, maximum: 50000 },
};
export const physicsSchema = {
  type: "object",
  required: ["kind", "part", "timeMs"],
  additionalProperties: false,
  properties: {
    kind: { type: "string", enum: ["rigid", "cloth"] },
    part: { ...id, description: "Unrigged sphere or axis-aligned box (Z tilt with spinZ), mesh for cloth" },
    timeMs: { type: "integer", minimum: 0, maximum: 10000 },
    floor: { type: "number", description: "Floor height in mm, default 0" },
    colliders: {
      type: "array",
      items: id,
      maxItems: 16,
      uniqueItems: true,
      description: "Stationary unrigged spheres or axis-aligned boxes",
    },
    velocity: { ...xyz, description: "Initial rigid velocity in mm/s" },
    spinZ: {
      type: "number",
      minimum: -7200,
      maximum: 7200,
      description: "Enable XY tumbling for an unbeveled box. Initial degrees/s about Z, floor only.",
    },
    bounce: { type: "number", minimum: 0, maximum: 1, description: "Rigid restitution, default 0.35" },
    pins: {
      type: "array",
      items: { type: "integer", minimum: 0 },
      uniqueItems: true,
      maxItems: 1024,
      description: "Pinned cloth vertex indices",
    },
    wind: { ...xyz, description: "Constant cloth acceleration in mm/s squared" },
  },
};
export const physicsExamples = [
  {
    recipe: {
      version: 1,
      materials: { ink: ["#375078", 0.1, 0.45] },
      parts: [["ball", "ink", ["ellipsoid", [0, 80, 0], [10, 10, 10]]]],
      joints: [],
    },
    spec: { kind: "rigid", part: "ball", timeMs: 500 },
  },
  {
    recipe: {
      version: 1,
      materials: { linen: ["#eecc93", 0, 0.9] },
      parts: [
        [
          "flag",
          "linen",
          [
            "mesh",
            [
              [0, 80, 0],
              [0, 40, 0],
              [50, 80, 0],
              [50, 40, 0],
            ],
            [
              [0, 1, 2],
              [1, 3, 2],
            ],
          ],
        ],
      ],
      joints: [],
    },
    spec: { kind: "cloth", part: "flag", timeMs: 150, pins: [0, 1], wind: [3000, 0, 5500] },
  },
  {
    recipe: {
      version: 1,
      materials: { brass: ["#ba8639", 0.7, 0.3] },
      parts: [["tile", "brass", ["box", [0, 80, 0], [40, 18, 12], 0, [0, 0, 25]]]],
      joints: [],
    },
    spec: { kind: "rigid", part: "tile", timeMs: 180, velocity: [240, 0, 0], spinZ: 0 },
  },
];

const zero = [0, 0, 0];
const gravity = [0, -9810, 0];
const dt = 0.004;
const norm = (v) => Math.hypot(...v);
const valid = (ok, message) => check(ok, "physics", message);
const vec = (v) =>
  Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x) && Math.abs(x) <= 50000);

function solid([kind, center, size, bevel, angles]) {
  if (kind === "ellipsoid") {
    valid(
      size.every((n) => n === size[0]),
      "rigid ellipsoids must be spheres",
    );
    return { center, half: zero, radius: size[0] };
  }
  valid(
    kind === "box" && !bevel && (!angles || angles.every((v) => v === 0)),
    "expected an unbeveled axis-aligned box or a sphere",
  );
  return { center, half: mul(size, 0.5), radius: 0 };
}

// Relative to a translating sphere or locked-axis box, all supported solid
// pairs reduce to a moving point against a box with rounded edges.
function obstacles(body, fixed, floor) {
  return {
    ground: floor + body.radius + body.half[1],
    shapes: fixed.map((s) => ({
      center: s.center,
      half: add(s.half, body.half),
      radius: s.radius + body.radius,
    })),
  };
}
function outside(p, half) {
  return p.map((x, k) => x - Math.max(-half[k], Math.min(x, half[k])));
}
function free(p, world) {
  return (
    p[1] >= world.ground - 1e-7 &&
    world.shapes.every((s) => {
      const q = sub(p, s.center);
      return s.radius
        ? norm(outside(q, s.half)) >= s.radius - 1e-7
        : q.some((x, k) => Math.abs(x) >= s.half[k] - 1e-7);
    })
  );
}

// Split a swept segment at the six box planes. On each interval the
// squared distance to the box is quadratic. Avoid jumping through thin parts.
function hitShape(p, d, { center, half, radius }) {
  const q = sub(p, center);
  let near = 0,
    far = 1,
    normal;
  const cuts = [0, 1];
  for (let k = 0; k < 3; k++) {
    const bound = half[k] + radius;
    if (d[k] === 0) {
      if (Math.abs(q[k]) >= bound) return;
      continue;
    }
    const side = -Math.sign(d[k]);
    const a = (side * bound - q[k]) / d[k],
      b = (-side * bound - q[k]) / d[k];
    if (a >= near - 1e-10) {
      near = Math.max(near, a);
      normal = [0, 0, 0];
      normal[k] = side;
    }
    far = Math.min(far, b);
    if (near > far || far <= 0) return;
    if (radius) {
      for (const sign of [-1, 1]) {
        const t = (sign * half[k] - q[k]) / d[k];
        if (t > 0 && t < 1) cuts.push(t);
      }
    }
  }
  if (!radius) return normal && { t: near, normal };
  cuts.sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const start = cuts[i - 1],
      end = cuts[i];
    if (end === start) continue;
    const mid = (start + end) / 2;
    const v = d.map((x, k) => (Math.abs(q[k] + x * mid) > half[k] ? x : 0));
    const w = outside(add(q, mul(d, start)), half);
    const a = dot(v, v),
      b = dot(v, w),
      c = dot(w, w) - radius * radius;
    const disc = b * b - a * c;
    if (a === 0 || b >= 0 || disc < 0) continue;
    const t = Math.max(start, start + c / (-b + Math.sqrt(disc)));
    if (t > end) continue;
    const n = outside(add(q, mul(d, t)), half);
    if (norm(n) > 0) return { t, normal: mul(n, 1 / norm(n)) };
  }
}

function sweep(p, d, world) {
  let best;
  if (d[1] < 0 && p[1] + d[1] <= world.ground)
    best = { t: Math.max(0, (world.ground - p[1]) / d[1]), normal: [0, 1, 0] };
  for (const shape of world.shapes) {
    const hit = hitShape(p, d, shape);
    if (hit && (!best || hit.t < best.t)) best = hit;
  }
  return best;
}

// Planar uniform box against a horizontal plane. The contact is an edge
// parallel to Z. Work in radians internally, Studio degrees at the boundary.
function tumble(shape, velocity, bounce, floor, spinZ) {
  const [kind, center, size, bevel, angles = zero] = shape;
  valid(
    kind === "box" && !bevel && angles?.[0] === 0 && angles[1] === 0 && velocity[2] === 0,
    "spinZ requires an unbeveled box with XY motion and Z rotation only",
  );
  valid(Number.isFinite(spinZ) && Math.abs(spinZ) <= 7200, "invalid spinZ");
  const [a, b] = mul(size, 0.5);
  const radius = Math.hypot(a, b);
  const invI = 3 / (a * a + b * b); // unit mass
  const rad = Math.PI / 180;
  const friction = 0.2;
  let [x, y, z] = center;
  let [vx, vy] = velocity;
  let angle = angles[2] * rad, omega = spinZ * rad, contacts = 0;
  valid(Math.abs(angles[2]) <= 1e6, "initial box rotation exceeds precision limit");
  valid(
    Math.min(a, b) >= 0.5 && Math.max(a, b) <= 5000 && Math.max(a, b) <= 5 * Math.min(a, b),
    "spinZ requires XY sides of 1..10000 mm and aspect ratio at most 5",
  );
  const height = () => a * Math.abs(Math.sin(angle)) + b * Math.abs(Math.cos(angle));
  valid(y >= floor + height() - 1e-7, "initial rigid penetration");

  function contact(depth) {
    contacts++;
    y = floor + depth;
    const face = Math.round(angle / (Math.PI / 2)) * (Math.PI / 2) || 0;
    // Sleep only when both ends of the face are nearly supported and slow.
    // A flat landing balances friction by shifting the center of pressure
    // within the face (guaranteed by the 5:1 limit and friction coefficient).
    if (
      (Math.abs(angle - face) < 1e-12 && omega === 0) ||
      (Math.abs(angle - face) * radius < 0.025 && Math.abs(vy) + radius * Math.abs(omega) < 25)
    ) {
      angle = face;
      y = floor + height();
      omega = 0;
      const impulse = Math.max(0, -vy) * (vy < -50 ? 1 + bounce : 1);
      vx -= Math.sign(vx) * Math.min(Math.abs(vx), friction * impulse);
      vy += impulse;
      return;
    }
    // Lowest edge relative to the center. At a tie use the approaching edge.
    const s = Math.sin(angle), c = Math.cos(angle);
    const rx = Math.abs(angle - face) < 1e-12
      ? -Math.sign(omega) * (a * Math.abs(c) + b * Math.abs(s))
      : -a * c * Math.sign(s) + b * s * Math.sign(c);
    const normal = vy + omega * rx;
    if (normal >= 0) return;
    const tangent = vx + omega * depth;
    const delta = -normal * (normal < -50 ? 1 + bounce : 1);
    // Solve the 2x2 effective mass system for sticking. If the impulse
    // exceeds the friction cone, solve again constrained to its boundary.
    const tt = 1 + depth * depth * invI;
    const nn = 1 + rx * rx * invI;
    const tn = depth * rx * invI;
    const det = tt * nn - tn * tn;
    let jt = (-tangent * nn - delta * tn) / det;
    let jn = (delta * tt + tangent * tn) / det;
    if (Math.abs(jt) > friction * jn) {
      const ratio = friction * Math.sign(jt);
      jn = delta / (nn + ratio * tn);
      jt = ratio * jn;
    }
    vx += jt;
    vy += jn;
    omega += (rx * jn + depth * jt) * invI;
    valid(Math.abs(omega) <= 200, "spinZ impact exceeds 200 rad/s solver limit");
  }

  function step(h) {
    const tick = 0.00025;
    const count = Math.round(h / tick);
    for (let i = 0; i < count; i++) {
      x += vx * tick;
      y += (vy + 0.5 * gravity[1] * tick) * tick;
      vy += gravity[1] * tick;
      angle += omega * tick;
      const depth = height();
      if (y <= floor + depth) contact(depth);
    }
    shape[1] = [x, y, z];
    shape[3] = 0;
    shape[4] = [0, 0, angle / rad];
  }
  const rotation = () => ({ angleZ: angle / rad, spinZ: omega / rad });
  return {
    step,
    sample: () => ({ center: shape[1], speed: Math.hypot(vx, vy), ...rotation() }),
    info: () => ({ contacts, velocity: [vx, vy, 0], ...rotation() }),
  };
}

function rigid(shape, fixed, { velocity = zero, bounce = 0.35, floor = 0, spinZ }) {
  valid(
    vec(velocity) && Number.isFinite(bounce) && bounce >= 0 && bounce <= 1,
    "invalid velocity or bounce",
  );
  if (spinZ !== undefined) {
    valid(!fixed.length, "spinZ supports floor contact only");
    return tumble(shape, velocity, bounce, floor, spinZ);
  }
  const body = solid(shape);
  const world = obstacles(body, fixed, floor);
  let p = body.center,
    v = velocity,
    contacts = 0;
  valid(free(p, world), "initial rigid penetration");
  function step(h, onImpact) {
    v = add(v, mul(gravity, h));
    let remaining = h;
    for (let i = 0; i < 8 && remaining > 0; i++) {
      const d = mul(v, remaining),
        hit = sweep(p, d, world);
      if (!hit) {
        p = add(p, d);
        break;
      }
      contacts++;
      const { t, normal: n } = hit;
      p = add(add(p, mul(d, t)), mul(n, 1e-9));
      const vn = dot(v, n);
      // Suppress sub-step chatter at rest. Coulomb sliding coefficient 0.2.
      const rebound = vn < -50 ? -bounce * vn : 0;
      const tangent = sub(v, mul(n, vn));
      const friction = Math.min(1, (0.2 * (rebound - vn)) / Math.max(norm(tangent), 1e-9));
      v = add(mul(tangent, 1 - friction), mul(n, rebound));
      remaining *= 1 - t;
      onImpact?.(h - remaining, p);
      valid(i < 7 || !remaining, "too many contacts in one step");
    }
    valid(free(p, world), "unresolved rigid contact");
    shape[1] = p;
  }
  // Scrub a fractional step for track validation without advancing the solver.
  function probe(h) {
    const state = [p, v, contacts, shape[1]];
    try {
      step(h);
      return p;
    } finally {
      [p, v, contacts, shape[1]] = state;
    }
  }
  return {
    step,
    probe,
    sample: () => ({ center: p, speed: norm(v) }),
    info: () => ({ contacts, velocity: v }),
  };
}

// Position-based cloth with edge constraints and weaker springs between
// opposite vertices of adjacent triangles. A zero inverse mass locks a pin.
function cloth(shape, fixed, { pins = [], wind = zero, floor = 0, timeMs }) {
  const [kind, points, faces] = shape;
  valid(kind === "mesh", "cloth requires an explicit triangle mesh");
  const count = points.length;
  valid(count <= 1024 && faces.length <= 2048, "cloth exceeds 1024 vertices or 2048 faces");
  valid(vec(wind), "invalid wind acceleration");
  valid(
    Array.isArray(pins) &&
      pins.length < count &&
      new Set(pins).size === pins.length &&
      pins.every((i) => Number.isSafeInteger(i) && i >= 0 && i < count),
    "invalid pinned vertices",
  );
  const world = obstacles({ radius: 0, half: zero }, fixed, floor);
  valid(
    points.every((p) => free(p, world)),
    "initial cloth penetration",
  );
  const frozen = new Set(pins);
  const links = [],
    edges = new Map();
  function link(i, j, k) {
    const length = norm(sub(points[i], points[j]));
    valid(length > 1e-6, "collapsed cloth edge");
    links.push({ i, j, length, k });
  }
  for (const f of faces) {
    for (let b = 0; b < 3; b++) {
      const i = f[b],
        j = f[(b + 1) % 3],
        other = f[(b + 2) % 3];
      const key = Math.min(i, j) * count + Math.max(i, j);
      if (edges.has(key)) {
        const neighbor = edges.get(key);
        valid(neighbor !== null, "non-manifold cloth edge");
        link(other, neighbor, 0.025);
        edges.set(key, null);
      } else {
        link(i, j, 1);
        edges.set(key, other);
      }
    }
  }
  const iterations = 8;
  valid(
    Math.ceil(timeMs / 4) * (links.length + count * (1 + fixed.length)) * iterations <= 12_000_000,
    "cloth work budget exceeded; simplify the mesh or shorten the interval",
  );
  let velocity = points.map(() => zero),
    contacts = 0;
  const acceleration = add(gravity, wind);
  function step(h) {
    const before = points.slice();
    for (let i = 0; i < count; i++)
      if (!frozen.has(i)) {
        const v = add(mul(velocity[i], Math.exp(-4 * h)), mul(acceleration, h));
        points[i] = add(before[i], mul(v, h));
      }
    for (let pass = 0; pass < iterations; pass++) {
      for (const { i, j, length, k } of links) {
        const a = Number(!frozen.has(i)),
          b = Number(!frozen.has(j));
        if (!a && !b) continue;
        const delta = sub(points[j], points[i]),
          now = norm(delta);
        if (!now) continue;
        const corr = mul(delta, (k * (1 - length / now)) / (a + b));
        if (a) points[i] = add(points[i], corr);
        if (b) points[j] = sub(points[j], corr);
      }
      for (let i = 0; i < count; i++)
        if (!frozen.has(i)) {
          const d = sub(points[i], before[i]);
          const contact = sweep(before[i], d, world);
          if (!contact) continue;
          if (pass === iterations - 1) contacts++;
          const { t, normal } = contact;
          const projected = add(before[i], mul(d, t));
          const slide = mul(sub(d, mul(normal, dot(d, normal))), (1 - t) * 0.95);
          const next = add(projected, slide);
          points[i] = sweep(projected, slide, world) || !free(next, world) ? projected : next;
        }
    }
    valid(
      points.every((p) => free(p, world)),
      "unresolved cloth contact",
    );
    velocity = points.map((p, i) => mul(sub(p, before[i]), 1 / h));
  }
  function info() {
    let maxStrain = 0;
    for (const { i, j, k, length } of links)
      if (k === 1)
        maxStrain = Math.max(maxStrain, Math.abs(norm(sub(points[j], points[i])) / length - 1));
    valid(maxStrain <= 0.15, "cloth overstretched; reduce force or improve resolution");
    return { contacts, maxStrain, pins: pins.length, vertices: count };
  }
  return {
    step,
    info,
    sample: () => ({
      center: mul(points.reduce(add, zero), 1 / count),
      speed: Math.max(...velocity.map(norm)),
    }),
  };
}

function integrate(recipe, spec, timeline) {
  const isRigid = spec?.kind === "rigid";
  valid(isRigid || spec?.kind === "cloth", "choose rigid or cloth");
  record(spec, "physics", physicsSchema.required, [
    "floor",
    "colliders",
    ...(isRigid ? ["velocity", "bounce", "spinZ"] : ["pins", "wind"]),
  ]);
  const { kind, part, timeMs, colliders = [], floor = 0 } = spec;
  valid(Number.isSafeInteger(timeMs) && timeMs >= 0 && timeMs <= 10000, "timeMs must be 0..10000");
  valid(Number.isFinite(floor), "invalid floor");
  valid(
    Array.isArray(colliders) &&
      colliders.length <= 16 &&
      !colliders.includes(part) &&
      new Set(colliders).size === colliders.length,
    "invalid collider list",
  );
  const scene = compileStudio(recipe);
  const source = structuredClone(recipe);
  const shape = (id) => {
    identifier(id, "physics");
    const row = source.parts.find((r) => r[0] === id);
    valid(row?.length === 3, "need unrigged part: " + id);
    return row[2];
  };
  // JS callers can reuse one shape object across rows. Detach just the
  // edited shape so a baked pose never mutates a sibling instance.
  const target = structuredClone(shape(part));
  source.parts.find((r) => r[0] === part)[2] = target;
  for (const [, , s] of source.parts) {
    valid(
      s[0] !== "stack" || !s[2].some((op) => op[0] === "shrinkwrap" && op[1] === part),
      "another part projects onto this surface",
    );
  }
  const fixed = colliders.map((id) => solid(shape(id)));
  const solver = (isRigid ? rigid : cloth)(target, fixed, spec);
  const samples = [{ timeMs: 0, ...solver.sample() }];
  timeline?.record(0, samples[0].center);
  const stepMs = dt * 1000;
  const stride = Math.ceil(timeMs / (8 * stepMs));
  for (let time = 0, i = 1; time < timeMs; i++) {
    const h = Math.min(timeMs - time, stepMs);
    if (timeline) {
      for (let j = 1; j < h; j++) timeline.check(time + j, solver.probe(j / 1000));
      solver.step(h / 1000, (offset, p) => timeline.impact(time + 1000 * offset, p));
    } else solver.step(h / 1000);
    time += h;
    timeline?.record(time, solver.sample().center);
    if (time === timeMs || i % stride === 0) samples.push({ timeMs: time, ...solver.sample() });
  }
  const report = { kind, part, timeMs, samples, ...solver.info() };
  compileStudio(source);
  return { source, report, scene };
}

export function simulate(recipe, spec) {
  const { source, report } = integrate(recipe, spec);
  return { source, report };
}

// Keep each impact as a corner rather than interpolating across a rebound.
// Verify against independent fractional-step scrubs at every integer ms.
export function rigidTimeline(recipe, spec) {
  valid(spec?.kind === "rigid", "timeline requires a rigid target; use bake for cloth poses");
  valid(spec.spinZ === undefined, "translation timeline cannot represent spinZ; use bake for poses");
  valid(spec.timeMs > 0, "timeline needs a positive duration");
  const keys = [],
    checks = [];
  let origin;
  function key(timeMs, p, impact = false) {
    origin ??= p;
    const value = mul(sub(p, origin), 0.001).map(Math.fround);
    const last = keys.at(-1);
    if (last) {
      const same = norm(sub(value, last.value)) < 1e-10;
      // Contacts at step boundaries can coincide at GLB float32 precision.
      if (Math.fround(timeMs / 1000) <= Math.fround(last.timeMs / 1000)) {
        valid(same, "impact too close to its neighbor for GLB timing precision");
        if (!impact) last.timeMs = timeMs;
        return;
      }
      if (impact && same) return;
      if (same && keys.length >= 2 && norm(sub(last.value, keys.at(-2).value)) < 1e-10) keys.pop();
    }
    keys.push({ timeMs, value });
  }
  const { scene, report } = integrate(recipe, spec, {
    check: (t, p) => checks.push([t, p]),
    record(t, p) {
      key(t, p);
      checks.push([t, p]);
    },
    impact: (t, p) => key(t, p, true),
  });
  valid(
    keys.some((k) => norm(k.value) > 1e-9),
    "no measurable motion; no timeline produced",
  );
  // Linear evaluation in both the exact Studio clock and GLB float32 seconds.
  let maxErrorMm = 0;
  for (const clock of [(ms) => ms, (ms) => Math.fround(ms / 1000)]) {
    let i = 1;
    for (const [t, p] of checks) {
      const time = clock(t);
      while (i + 1 < keys.length && clock(keys[i].timeMs) < time) i++;
      const a = keys[i - 1],
        b = keys[i];
      const f = (time - clock(a.timeMs)) / (clock(b.timeMs) - clock(a.timeMs));
      const expected = sub(p, origin);
      const observed = mul(add(mul(a.value, 1 - f), mul(b.value, f)), 1000);
      maxErrorMm = Math.max(maxErrorMm, norm(sub(expected, observed)));
    }
  }
  valid(maxErrorMm <= 0.125, "translation track exceeds 0.125 mm sampled error");
  const clipId = "rigid-" + report.part;
  const track = { nodeId: report.part, channel: "translation", interpolation: "linear", keys };
  const clip = { id: clipId, durationMs: report.timeMs, loop: false, tracks: [track] };
  return {
    scene: validateScene({ ...scene, clips: [...scene.clips, clip] }),
    report: { ...report, clipId, keys: keys.length, maxErrorMm, checkedSamples: checks.length },
  };
}
