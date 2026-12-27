import { types } from "node:util";
import { compileGraph } from "./graph.mjs";
export { graphGuide, graphExample } from "./graph.mjs";

// Workshop programs only produce data. Session owns validation against the
// complete recipe (including existing references on add), compilation and writes.
const functions = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => a / b,
  "%": (a, b) => a % b,
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
  atan2: Math.atan2,
  abs: Math.abs,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sqrt: Math.sqrt,
  sin: Math.sin,
  cos: Math.cos,
  rad: (deg) => deg * (Math.PI / 180),
};

export const programGuide = `Pass example as program to create or add. Version 1, finite numeric params, optional Studio materials and joints, and parts. Each parts item is a Studio row or {repeat:count,index:"i",parts:[...]} with a fresh zero-based index. Nest groups and use outer indices. In templates use {$var:"i"}, {$op:["*",2,{$var:"i"}]}, {$id:["fin-",{$var:"i"}]}, {$pick:[index,value0,value1,...]} (all choices evaluated). Binary + - * / % min max pow atan2. Unary abs floor ceil round sqrt sin cos rad. Trig in radians, rad converts degrees. Optional graph maps names to [op,...inputs]. Reuse with {$node:"angle"}. Discover 'graph' for curves, vectors, seeded variation and subgraphs. Counts 1..512, 512 parts total. Use source() to inspect saved programs. edit(id,params) adjusts geometry across the program containing id. Membership, materials and joints must stay stable. Hand-edited shapes conflict only when the update would replace them. Export remains plain Studio.`;

// A brass and enamel pinwheel. The blade pitch is independent of the polar angle.
export const programExample = {
  version: 1,
  params: { blades: 8, pitch: 24 },
  graph: {
    step: ["/", 360, { $var: "blades" }],
    angle: ["*", { $var: "i" }, { $node: "step" }],
  },
  materials: { brass: ["#c68845", 0.86, 0.28], enamel: ["#117378", 0.25, 0.2] },
  joints: [
    [
      "wheel",
      [0, 25, 0],
      [0, 0, 1],
      6,
      {
        kind: "rotor",
        easing: "linear",
        keys: [
          [0, 0],
          [1, 360],
        ],
      },
    ],
  ],
  parts: [
    ["hub", "brass", ["cylinder", [0, 25, -4], [0, 25, 4], 8, 1], "wheel"],
    {
      repeat: { $var: "blades" },
      index: "i",
      parts: [
        [
          { $id: ["vane-", { $var: "i" }] },
          { $pick: [{ $op: ["%", { $var: "i" }, 2] }, "enamel", "brass"] },
          [
            "stack",
            ["box", [15, 25, 0], [15, 5, 1], 0.3, [{ $var: "pitch" }, 0, 0]],
            [
              [
                "rotate",
                { $node: "angle" },
                [0, 25, 0],
                [0, 0, 1],
              ],
            ],
          ],
          "wheel",
        ],
      ],
    },
  ],
};

function requireData(condition, reason) {
  if (!condition) throw Error("Program: " + reason);
}

function safeKey(key) {
  return key !== "prototype" && !Object.hasOwn(Object.prototype, key);
}

function identifier(id) {
  requireData(
    typeof id === "string" && /^[a-z0-9][a-z0-9._-]{0,95}$/i.test(id) && safeKey(id),
    "invalid ID",
  );
  return id;
}

function number(n) {
  requireData(Number.isFinite(n), "expected finite number");
  return n === 0 ? 0 : n;
}

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Validate before reading any fields or iterating a template. Charge 32 units per
// node (including possible number text and punctuation) plus worst-case escaped
// JSON strings. Reusing a subtree still pays for every copy. No unbounded strings
// or generated arrays can appear inside expressions.
const budget = 4 * 1024 * 1024;
function measure(program) {
  let used = 0;
  const path = new Set(),
    costs = new WeakMap();
  function visit(value, depth) {
    const start = used;
    used += 32;
    requireData(used <= budget && depth <= 32, "input too large or deep");
    if (typeof value === "number") return number(value);
    if (typeof value === "string") {
      used += 6 * value.length;
      requireData(value.length <= 256 && used <= budget, "string or input too large");
      return;
    }
    requireData(value && typeof value === "object" && !types.isProxy(value), "expected plain data");
    const array = Array.isArray(value);
    requireData(
      Object.getPrototypeOf(value) === (array ? Array.prototype : Object.prototype),
      "invalid prototype",
    );
    requireData(!path.has(value), "cycle in data");
    path.add(value);
    if (array) requireData(value.length * 32 <= budget - used, "array too large");
    const keys = Reflect.ownKeys(value);
    if (array) requireData(keys.length === value.length + 1, "expected dense array");
    for (const [i, key] of keys.entries()) {
      if (array && key === "length") continue;
      requireData(
        typeof key === "string" && key.length <= 96 && safeKey(key),
        "invalid or reserved key",
      );
      if (array) requireData(key === String(i), "expected dense array");
      else used += 6 * key.length;
      const d = Object.getOwnPropertyDescriptor(value, key);
      requireData(d.enumerable && Object.hasOwn(d, "value"), "expected data field");
      visit(d.value, depth + 1);
    }
    path.delete(value);
    costs.set(value, used - start);
  }
  visit(program, 0);
  return costs;
}

function evaluate(value, vars, readNode) {
  const child = (item) => evaluate(item, vars, readNode);
  if (typeof value === "number") return number(value);
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(child);
  const keys = Object.keys(value);
  if (!keys.some((k) => k.startsWith("$")))
    return Object.fromEntries(keys.map((k) => [k, child(value[k])]));
  requireData(keys.length === 1, "expected one expression");
  const key = keys[0],
    arg = value[key];
  if (key === "$node") return readNode(arg);
  if (key === "$var") {
    requireData(vars.has(arg), "unknown variable");
    return vars.get(arg);
  }
  requireData(Array.isArray(arg) && arg.length > 0, "invalid expression");
  if (key === "$op") {
    const op = arg[0];
    requireData(typeof op === "string" && Object.hasOwn(functions, op), "unknown operation");
    const fn = functions[op];
    requireData(arg.length === 1 + fn.length, "wrong operand count");
    return number(fn(...arg.slice(1).map((a) => number(child(a)))));
  }
  if (key === "$pick") {
    const index = number(child(arg[0]));
    requireData(Number.isInteger(index) && index >= 0 && index < arg.length - 1, "invalid choice");
    return arg.slice(1).map(child)[index];
  }
  requireData(key === "$id", "unknown expression");
  let id = "";
  for (const item of arg) {
    const fragment = child(item);
    requireData(typeof fragment === "string" || Number.isSafeInteger(fragment), "invalid ID fragment");
    id += fragment;
    requireData(id.length <= 96, "ID too long");
  }
  return identifier(id);
}

export function expandProgram(program) {
  const costs = measure(program);
  requireData(record(program) && program.version === 1, "expected version 1");
  for (const key of Object.keys(program))
    requireData(
      ["version", "params", "graph", "subgraphs", "materials", "joints", "parts"].includes(key),
      "unknown field",
    );
  const { params = {}, materials = {}, joints = [] } = program;
  requireData(record(params) && Object.keys(params).length <= 64, "invalid parameters");
  requireData(record(materials) && Object.keys(materials).length <= 64, "invalid materials");
  requireData(Array.isArray(joints) && joints.length <= 64, "invalid joints");
  const vars = new Map();
  for (const [name, n] of Object.entries(params)) vars.set(identifier(name), number(n));
  for (const id of Object.keys(materials)) identifier(id);

  // Plan at most 512 rows, charging count expressions too. Loops are nonempty
  // and cannot shadow names. Never materialize a repeated body before admission.
  let remaining = budget - 128;
  function charge(value) {
    remaining -= costs.get(value) ?? 32;
    requireData(remaining >= 0, "expansion exceeds work or output budget");
  }
  const bindGraph = compileGraph(program, { functions, identifier, number, charge });
  const expand = (value, scope) => evaluate(value, scope, bindGraph(scope));
  charge(materials);
  charge(joints);
  const rows = [];
  function plan(items) {
    requireData(Array.isArray(items) && items.length, "expected nonempty parts");
    for (const item of items) {
      if (Array.isArray(item)) {
        requireData(rows.length < 512, "too many parts");
        charge(item);
        rows.push([item, new Map(vars)]);
        continue;
      }
      requireData(
        record(item) &&
          Object.keys(item).length === 3 &&
          ["repeat", "index", "parts"].every((k) => Object.hasOwn(item, k)),
        "invalid repeat",
      );
      const index = identifier(item.index);
      requireData(!vars.has(index), "duplicate variable");
      charge(item.repeat);
      const count = number(expand(item.repeat, vars));
      requireData(
        Number.isInteger(count) && count > 0 && count <= 512 - rows.length,
        "invalid repeat count",
      );
      for (let i = 0; i < count; i++) {
        vars.set(index, i);
        plan(item.parts);
      }
      vars.delete(index);
    }
  }
  plan(program.parts);
  const ids = new Set();
  function row(data, bindings, joint) {
    const r = expand(data, bindings);
    requireData(
      Array.isArray(r) && (joint ? r.length === 5 : r.length === 3 || r.length === 4),
      "invalid row",
    );
    const id = identifier(r[0]);
    requireData(!ids.has(id), "duplicate node ID " + id);
    ids.add(id);
    if (!joint) {
      identifier(r[1]);
      if (r.length === 4) identifier(r[3]);
    }
    return r;
  }
  return {
    version: 1,
    materials: expand(materials, vars),
    parts: rows.map(([data, bindings]) => row(data, bindings, false)),
    joints: joints.map((data) => row(data, vars, true)),
  };
}
