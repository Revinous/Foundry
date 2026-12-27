// Internal to expandProgram. Only process data after its plain-data and size checks.
// No user code, clock, global random stream or properties reached through a reference.
export const graphGuide = `Create or add with program=example. Inside program v1 use graph:{name:[op,...inputs]}. Reuse {$node:"name"} in a template or graph input. Inputs are numbers, literal [x,y,z], {$var:"paramOrLoopIndex"} or {$node:"otherName"}. Nodes may refer forward. 128 nodes total, no cycles. Scalar ops + - * / % min max pow atan2 abs floor ceil round sqrt sin cos rad and random(seed,index) in [0,1), both inputs unsigned 32-bit integers. vec(x,y,z), add(v,v), sub(v,v), scale(v,s), dot(v,v), cross(v,v), length(v), unit(v), x(v), y(v), z(v), bezier(v0,v1,v2,v3,t) for t in [0,1]. closestSegment(point,a,b) returns the nearest point on a finite segment with distinct endpoints. falloff(point,center,radius) varies smoothly from 1 at center to 0 at and beyond positive radius. Use the same coordinates for all inputs. In the example reach controls bead thickness near an axis. Subgraphs have typed inputs [name,"scalar" or "vec3"], a private graph with result "out", and no implicit outer variables. Use ["call","name",...inputs]. edit(id,params) changes geometry without changing membership. Discover program for templates.`;

// A ribbon of lenticular beads. One radius node controls two axes. A separate
// seeded depth offset keeps its value when the curve's height is adjusted.
export const graphExample = {
  version: 1,
  params: { rise: 20, seed: 51, reach: 12 },
  materials: { pearl: ["#a5e7e1", 0.4, 0.23] },
  subgraphs: {
    swell: {
      inputs: [["u", "scalar"]],
      graph: {
        phase: ["*", { $var: "u" }, Math.PI],
        wave: ["sin", { $node: "phase" }],
        out: ["+", 1.1, { $node: "wave" }],
      },
    },
  },
  graph: {
    t: ["/", { $var: "i" }, 12],
    bend: ["vec", -10, { $var: "rise" }, 10],
    center: ["bezier", [-30, 0, 0], { $node: "bend" }, [10, -10, -10], [30, 0, 0], { $node: "t" }],
    grain: ["random", { $var: "seed" }, { $var: "i" }],
    offset: ["scale", [0, 0, 1], { $node: "grain" }],
    point: ["add", { $node: "center" }, { $node: "offset" }],
    r: ["call", "swell", { $node: "t" }],
    axis: ["closestSegment", { $node: "center" }, [0, -64, 0], [0, 64, 0]],
    weight: ["falloff", { $node: "center" }, { $node: "axis" }, { $var: "reach" }],
    width: ["+", 1, { $node: "weight" }],
    size: ["vec", { $node: "width" }, { $node: "r" }, { $node: "r" }],
  },
  parts: [
    {
      repeat: 13,
      index: "i",
      parts: [
        [
          { $id: ["bead-", { $var: "i" }] },
          "pearl",
          ["ellipsoid", { $node: "point" }, { $node: "size" }],
        ],
      ],
    },
  ],
};

function check(condition, message) {
  if (!condition) throw Error("Program: graph " + message);
}

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Stateless uint32 mixer. A branch can be added, moved or omitted without
// consuming another node's random sample.
function sample(seed, index) {
  check(seed === (seed >>> 0) && index === (index >>> 0), "random expects uint32 seed and index");
  let h = (seed ^ Math.imul(index, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}

function bezier(a, b, c, d, t) {
  check(t >= 0 && t <= 1, "bezier expects 0..1");
  const u = 1 - t;
  return a.map((x, i) =>
    u ** 3 * x + 3 * u ** 2 * t * b[i] + 3 * u * t ** 2 * c[i] + t ** 3 * d[i],
  );
}

// Project onto a finite edge, including the caps. Work in units of length
// rather than length squared so large and tiny segments stay representable.
function closestSegment(point, a, b) {
  const edge = b.map((x, i) => x - a[i]);
  const length = Math.hypot(...edge);
  check(length > 0 && Number.isFinite(length), "closestSegment expects distinct finite endpoints");
  if (point.every((x, i) => x === b[i])) return b;
  const along = edge.reduce((s, x, i) => s + (point[i] - a[i]) * (x / length), 0);
  check(Number.isFinite(along), "closestSegment projection overflow");
  if (along <= 0) return a;
  if (along >= length) return b;
  return edge.map((x, i) => a[i] + x * (along / length));
}

function falloff(point, center, radius) {
  check(radius > 0, "falloff expects a positive radius");
  const distance = Math.hypot(...point.map((x, i) => x - center[i]));
  check(Number.isFinite(distance), "falloff distance overflow");
  if (distance >= radius) return 0;
  const t = 1 - distance / radius;
  return t * t * (3 - 2 * t);
}

// Signature letters denote scalar and vec3 sockets. No implicit broadcasting.
const ops = {
  random: ["ss", "s", sample],
  vec: ["sss", "v", (x, y, z) => [x, y, z]],
  add: ["vv", "v", (a, b) => a.map((x, i) => x + b[i])],
  sub: ["vv", "v", (a, b) => a.map((x, i) => x - b[i])],
  scale: ["vs", "v", (a, k) => a.map((x) => x * k)],
  dot: ["vv", "s", (a, b) => a.reduce((s, x, i) => s + x * b[i], 0)],
  cross: ["vv", "v", ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a]],
  length: ["v", "s", (a) => Math.hypot(...a)],
  unit: [
    "v",
    "v",
    (a) => {
      const length = Math.hypot(...a);
      check(length > 0 && Number.isFinite(length), "unit expects a nonzero finite length");
      return a.map((x) => x / length);
    },
  ],
  x: ["v", "s", (a) => a[0]],
  y: ["v", "s", (a) => a[1]],
  z: ["v", "s", (a) => a[2]],
  bezier: ["vvvvs", "v", bezier],
  closestSegment: ["vvv", "v", closestSegment],
  falloff: ["vvs", "s", falloff],
};

export function compileGraph(
  { graph = {}, subgraphs = {} },
  { functions, identifier, number, charge },
) {
  check(record(graph) && record(subgraphs), "expected named nodes");
  let total = Object.keys(graph).length;
  for (const def of Object.values(subgraphs)) {
    check(record(def) && Object.keys(def).length === 2 && record(def.graph), "invalid subgraph");
    check(Array.isArray(def.inputs) && def.inputs.length <= 16, "expected up to 16 inputs");
    total += Object.keys(def.graph).length;
  }
  check(total <= 128 && Object.keys(subgraphs).length <= 128, "too many nodes");

  // Compile all edges including disconnected nodes. A null slot marks the
  // active DFS path, for both local edges and calls between subgraphs.
  const groups = new Map();
  function group(name) {
    identifier(name);
    check(Object.hasOwn(subgraphs, name), "unknown subgraph " + name);
    check(groups.get(name) !== null, "subgraph cycle at " + name);
    if (groups.has(name)) return groups.get(name);
    groups.set(name, null);
    const def = subgraphs[name];
    const inputs = new Map();
    for (const pair of def.inputs) {
      check(Array.isArray(pair) && pair.length === 2, "expected typed input pair");
      const key = identifier(pair[0]);
      check(!inputs.has(key) && ["scalar", "vec3"].includes(pair[1]), "invalid or duplicate input");
      inputs.set(key, pair[1] === "scalar" ? "s" : "v");
    }
    const out = compile(def.graph, inputs).get("out");
    check(out, "missing out node in " + name);
    const call = (...args) => {
      const vars = new Map([...inputs.keys()].map((key, i) => [key, args[i]]));
      return out.read(vars, new Map());
    };
    groups.set(name, [[...inputs.values()].join(""), out.type, call]);
    return groups.get(name);
  }

  function compile(nodes, inputs) {
    const compiled = new Map();
    function operand(value) {
      if (typeof value === "number") return { type: "s", read: () => value };
      if (Array.isArray(value)) {
        check(value.length === 3 && value.every(Number.isFinite), "expected literal vec3");
        return { type: "v", read: () => value };
      }
      check(record(value) && Object.keys(value).length === 1, "invalid operand");
      if (Object.hasOwn(value, "$node")) return visit(identifier(value.$node));
      const key = identifier(value.$var);
      check(!inputs || inputs.has(key), "undeclared subgraph input " + key);
      return {
        type: inputs ? inputs.get(key) : "s",
        read(vars) {
          check(vars.has(key), "unknown variable " + key);
          return vars.get(key);
        },
      };
    }
    function visit(name) {
      check(Object.hasOwn(nodes, name), "unknown node " + name);
      check(compiled.get(name) !== null, "cycle at " + name);
      if (compiled.has(name)) return compiled.get(name);
      compiled.set(name, null);
      const spec = nodes[name];
      check(Array.isArray(spec) && typeof spec[0] === "string", "invalid operation at " + name);
      const op = spec[0];
      let signature;
      if (op === "call") signature = group(spec[1]);
      else if (Object.hasOwn(ops, op)) signature = ops[op];
      else {
        check(Object.hasOwn(functions, op), "unknown operation at " + name);
        const fn = functions[op];
        signature = ["s".repeat(fn.length), "s", fn];
      }
      const [expected, type, fn] = signature;
      const start = op === "call" ? 2 : 1;
      check(spec.length === start + expected.length, "wrong input count at " + name);
      const args = spec.slice(start).map(operand);
      check(args.every((a, i) => a.type === expected[i]), "socket type mismatch at " + name);
      compiled.set(name, {
        type,
        read(vars, cache) {
          if (!cache.has(name)) {
            charge(spec);
            const result = fn(...args.map((a) => a.read(vars, cache)));
            cache.set(name, type === "s" ? number(result) : result.map(number));
          }
          return cache.get(name);
        },
      });
      return compiled.get(name);
    }
    for (const key of Object.keys(nodes)) visit(identifier(key));
    return compiled;
  }

  for (const key of Object.keys(subgraphs)) group(key);
  const nodes = compile(graph);
  return (vars) => {
    const cache = new Map();
    return (key) => {
      const node = nodes.get(identifier(key));
      check(node, "unknown node " + key);
      const result = node.read(vars, cache);
      if (node.type === "s") return result;
      // Vector outputs are copied into templates. Never alias another output
      // or let graph fan-out bypass the program's expansion budget.
      for (let i = 0; i < 3; i++) charge();
      return result.slice();
    };
  };
}
