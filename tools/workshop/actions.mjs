import { filmDraft } from "./stage.mjs";
import { scanFilm, groupSchema } from "./clearance.mjs";
import { direction, filmGuide, planDirection, storyboard } from "./director.mjs";
import { topologyStep } from "../../dist/studio-ring.js";
import { studioGuide, compileStudio, fingerprint } from "../../dist/studio.js";
import { exportGLB, sceneDigest } from "../../dist/index.js";
import { edit, inspect, repeat } from "./model.mjs";
import { hash } from "./session.mjs";
import { simulate, physicsSchema, physicsExamples } from "./physics.mjs";
import { discover } from "./catalog.mjs";
import { sculpt } from "./sculpt.mjs";
import { expandProgram, graphExample, graphGuide, programExample, programGuide } from "./program.mjs";
import { reparameterize } from "./parameters.mjs";

function binding(program, parts) {
  return { program, ids: parts.map((p) => p[0]) };
}

const number = { type: "number" },
  string = { type: "string" },
  boolean = { type: "boolean" };
const id = { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$" };
const vector = { type: "array", items: number, minItems: 3, maxItems: 3 };
const array = { type: "array", minItems: 1 };
const revision = { type: "integer", minimum: 1 };
const mutation = {
  base: { type: "integer", minimum: 0 },
  request: { ...string, pattern: "^[A-Za-z0-9_.-]{1,96}$" },
};
const operations = new Map();
function action(name, description, properties, required, fn, writes = false) {
  const inputSchema = {
    type: "object",
    additionalProperties: false,
    properties: writes ? { ...mutation, ...properties } : properties,
    required: writes ? ["base", "request", ...required] : required,
  };
  operations.set(name, {
    tool: {
      name,
      description,
      inputSchema,
      annotations: {
        readOnlyHint: !writes,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    fn,
    writes,
  });
}
function change(...args) {
  action(...args, true);
}

action(
  "discover",
  "Search by intent or name. Use 'recipe' for Studio or 'program' for parameters and repetition or 'graph' for procedural node graphs.",
  { query: string },
  [],
  async (_, { query = "" }) => {
    const key = query.trim().toLowerCase();
    if (!key || key === "*")
      return [
        ...discover(query),
        { name: "program", purpose: "Repeat parameterized Studio rows." },
        { name: "graph", purpose: "Reuse typed procedural nodes in a Creative SDK program." },
      ];
    if (key === "graph") return { guide: graphGuide, example: structuredClone(graphExample) };
    if (key === "program") {
      return { guide: programGuide, example: structuredClone(programExample) };
    }
    if (query === "recipe") return studioGuide;
    if (/\b(physics|cloth|rigid)\b/i.test(query))
      return physicsExamples.filter(
        (x) => /physics/i.test(query) || query.toLowerCase().includes(x.spec.kind),
      );
    return discover(query);
  },
);
action(
  "history",
  "Get current head and up to 20 older drafts. Base 0 means empty.",
  { before: revision },
  [],
  (s, { before }) => ({ head: s.head(), history: s.history(before) }),
);
action(
  "inspect",
  "Inspect parts, finish, joint, topology and posed bounds. Optional id + face selects one editable poly triangle by current zero-based index.",
  { revision, id, timeMs: number, face: { type: "integer", minimum: 0 } },
  [],
  async (s, a) => {
    const draft = await s.read(a.revision);
    const result = inspect(draft, a);
    if (a.face === undefined) return result;
    if (!a.id) throw Error("Select a poly part by id");
    const shape = result.row[2];
    const direct =
      shape[0] === "poly" ||
      (shape[0] === "stack" && shape[1][0] === "poly" && shape[2].every(([name]) => topologyStep(name)));
    const mesh = draft.scene.meshes.find((m) => m.id === a.id);
    if (!direct || mesh.uv) throw Error("Select a poly face before UV projection or other modifiers");
    const start = a.face * 3;
    if (start >= mesh.indices.length) throw Error("Unknown face index");
    const vertices = mesh.indices.slice(start, start + 3);
    const restMm = vertices.map((i) => mesh.positions.slice(i * 3, i * 3 + 3).map((n) => n * 1000));
    return { ...result, selection: { face: a.face, vertices, restMm } };
  },
);
action(
  "source",
  "Read one Studio recipe for handoff. Use inspect to conserve tokens.",
  { revision },
  [],
  async (s, a) => {
    const { revision, recipe, source, programs } = await s.read(a.revision);
    return { revision, recipe, source, ...(programs.length ? { programs } : {}) };
  },
);
change(
  "create",
  "Initialize a draft with exactly one Studio recipe or Creative SDK program. Discover 'program' or 'graph' for syntax.",
  { recipe: { type: "object" }, program: { type: "object" } },
  [],
  async (_, { recipe, program }) => {
    if (!!recipe === !!program) throw Error("Supply either recipe or program");
    if (recipe) return { source: recipe };
    const source = expandProgram(program);
    return { source, programs: [binding(program, source.parts)] };
  },
);
change(
  "restore",
  "Branch from a previous revision as a new head. All earlier drafts are retained.",
  { revision },
  ["revision"],
  async (_, a, s) => {
    const { source, programs, film } = await s.read(a.revision);
    return { source, programs, film, report: { restored: a.revision } };
  },
);
change(
  "edit",
  "Update one part's shape, steps or finish. Or pass id and params alone to change its whole program group.",
  { id, shape: array, steps: { ...array, items: array }, finish: array, params: { type: "object" } },
  ["id"],
  (r, a) => {
    if (!a.params) return edit(r.source, a);
    if (a.shape || a.steps || a.finish) throw Error("Parameter edits must be separate");
    const matches = r.programs.filter((entry) => entry.ids.includes(a.id));
    if (matches.length !== 1) throw Error("No unique program for this part");
    const group = matches[0];
    const { source, program, changed } = reparameterize(r.source, group.program, a.params);
    if (changed.some((id) => !group.ids.includes(id))) throw Error("Program scope changed");
    group.program = program;
    return { source, programs: r.programs, parameterParts: changed, report: { changed } };
  },
);
change(
  "add",
  "Append Studio rows with optional materials and joints, or one program. Preserve existing identifiers.",
  {
    parts: { ...array, items: array },
    materials: { type: "object" },
    joints: { type: "array", items: array },
    program: { type: "object" },
  },
  [],
  async ({ source, programs }, args) => {
    if (args.program && (args.parts || args.joints || args.materials))
      throw Error("Program cannot be mixed with explicit additions");
    const { parts, materials = {}, joints = [] } = args.program ? expandProgram(args.program) : args;
    if (!parts?.length) throw Error("Missing parts");
    for (const k of Object.keys(materials))
      if (Object.hasOwn(source.materials, k)) throw Error("Existing material");
    source.materials = { ...source.materials, ...materials };
    source.parts.push(...parts);
    source.joints.push(...joints);
    if (args.program) programs.push(binding(args.program, parts));
    return { source, programs, report: { added: parts.map((p) => p[0]) } };
  },
);
change(
  "animate",
  "Bind named static parts to a new joint, or re-key an existing joint. Angles in degrees, sliders in mm. All joints use the same period in seconds.",
  {
    id,
    parts: { ...array, items: id, uniqueItems: true },
    pivot: vector,
    axis: vector,
    period: number,
    track: {
      type: "object",
      required: ["kind", "easing", "keys"],
      additionalProperties: false,
      properties: {
        kind: { ...string, enum: ["hinge", "rotor", "slider"] },
        easing: { ...string, enum: ["linear", "smoothstep", "smootherstep"] },
        keys: {
          type: "array",
          items: { type: "array", minItems: 2, maxItems: 2, items: number },
          minItems: 2,
          maxItems: 512,
        },
      },
    },
  },
  ["id", "track"],
  ({ source }, { id, parts, pivot, axis, period, track }) => {
    const joint = source.joints.find((j) => j[0] === id);
    if (joint) {
      if (parts || pivot || axis || period !== undefined) throw Error("Existing joint accepts a track only");
      joint[4] = track;
    } else {
      if (!parts || !pivot || !axis || !period)
        throw Error("Provide parts, pivot, axis and period for a new joint");
      for (const name of parts) {
        const row = source.parts.find((p) => p[0] === name);
        if (row?.length !== 3) throw Error("Expected an existing unbound part");
        row.push(id);
      }
      source.joints.push([id, pivot, axis, period, track]);
    }
    return {
      source,
      report: { joint: id, parts: source.parts.filter((p) => p[3] === id).map((p) => p[0]) },
    };
  },
);
change(
  "pattern",
  "Reuse a part with new editable IDs. Per-copy offset in mm, angle in degrees, optional cubic displacement path beginning at zero and cyclic finishes.",
  {
    id,
    copies: { ...array, items: id, maxItems: 511 },
    offset: vector,
    angle: number,
    axis: vector,
    pivot: vector,
    curve: { ...array, items: vector, minItems: 4, maxItems: 4 },
    materials: { ...array, items: id },
  },
  ["id", "copies"],
  (r, a) => repeat(r.source, a),
);
change(
  "sculpt",
  "Apply a local brush in rest mm with optional mirrored stroke and local refinement.",
  {
    part: id,
    brush: { ...string, enum: ["inflate", "carve", "pinch", "smooth"] },
    points: { ...array, items: vector },
    radius: number,
    strength: number,
    symmetry: { ...string, enum: ["x", "y", "z"] },
    plane: number,
    refine: boolean,
  },
  ["part", "brush", "points", "radius", "strength"],
  (r, { base, request, ...spec }) => sculpt(r.source, spec),
);
change(
  "bake",
  "Bake one physics pose into a new editable draft. Inspect samples in its report. See discover physics.",
  physicsSchema.properties,
  physicsSchema.required,
  (r, { base, request, ...spec }) => simulate(r.source, spec),
);

const view = { revision, light: number, zoom: number, exposure: number, size: { type: "integer" } };
async function image(r, renderer, mode, options) {
  const { png, receipt } = await renderer[mode](r.source, options);
  if (
    r.recipe !== receipt.recipe ||
    r.digest !== receipt.scene ||
    hash(png) !== receipt.image ||
    hash(exportGLB(r.scene).bytes) !== receipt.glb
  )
    throw Error("Render identity mismatch");
  return { png, receipt: { ...receipt, revision: r.revision } };
}
action(
  "simulate",
  "Scrub an unbaked physics pose in a preview. Sample from the same revision each time. No draft write.",
  { ...view, yaw: number, pitch: number, spec: physicsSchema },
  ["spec"],
  async (s, { revision, spec, ...options }, renderer) => {
    const original = await s.read(revision);
    const { source, report } = simulate(original.source, spec);
    const scene = compileStudio(source);
    const result = await image(
      { source, scene, digest: await sceneDigest(scene), recipe: await fingerprint(source) },
      renderer,
      "preview",
      options,
    );
    return {
      png: result.png,
      receipt: {
        ...result.receipt,
        simulatedFrom: original.revision,
        baseScene: original.digest,
        baseRecipe: original.recipe,
        spec,
        report,
      },
    };
  },
);
for (const mode of ["preview", "trace"]) {
  const tracing = mode === "trace";
  action(
    mode,
    tracing
      ? "CPU path-traced six-view PNG. Light degrees, size per view 64–512, samples 1–128."
      : "Orbit or isolate a part. WebGL PNG with device info. Angles in degrees, size 64–1024, pose time in ms.",
    tracing
      ? {
          ...view,
          samples: { type: "integer" },
          denoise: boolean,
          bloom: { ...number, minimum: 0, maximum: 1 },
          lens: { ...number, description: "Focal length in mm, 8–300 or zero for orthographic" },
          aperture: { ...number, description: "0–0.2 scene radii, requires perspective" },
          focus: { ...number, description: "0.1–10, requires nonzero aperture" },
        }
      : { ...view, part: id, isolated: boolean, yaw: number, pitch: number, timeMs: number },
    [],
    async (s, { revision, ...options }, renderer) => {
      const r = await s.read(revision);
      return image(r, renderer, mode, options);
    },
  );
}

const frames = { type: "array", items: { type: "integer", minimum: 0 },
  uniqueItems: true, minItems: 1, maxItems: 6 };
action("storyboard",
  "Inspect the film, clip IDs and shot spans. Optionally sample absolute frames, measure a part or preview a proposed edit without committing.",
  { revision, frames, part: id, propose: direction }, [], storyboard);
action("clearance",
  "Check surface contacts between two sets of source mesh IDs across all actors and every delivery frame. Reports first and last frames and first world contact in metres.",
  { revision, groups: groupSchema }, ["groups"], scanFilm);
change("direct",
  "Direct an editable film. Discover film for camera and shot operations. Only explicit reshape changes geometry.",
  { edit: direction }, ["edit"], (draft, args) => planDirection(draft, args.edit));
action("dailies",
  "Review 1–6 film frames in order. Omit view for final camera. Supply view for a fixed inspection camera in degrees, optionally isolating an actor or source mesh parts.",
  { revision, frames, view: { type: "object", additionalProperties: false, properties: {
    actor: id, parts: { type: "array", items: id, minItems: 1, maxItems: 512, uniqueItems: true },
    wireframe: boolean, yaw: { ...number, minimum: -360, maximum: 360 },
    pitch: { ...number, minimum: -90, maximum: 90 }, zoom: { ...number, minimum: 0.05, maximum: 8 },
  } } }, ["frames"], async (s, a, renderer) => {
    const draft = await filmDraft(await s.read(a.revision));
    if (!draft.film) throw Error("Create a film first");
    const observations = await storyboard(s, { revision: draft.revision, frames: a.frames });
    const { png, receipt } = await renderer.dailies(draft, a.frames, a.view);
    const looked = a.view ? 0 : observations.samples.filter(s => s.look).length;
    if (looked && (receipt.cinema?.backend !== "webgl2" ||
        receipt.cinema.frames !== looked || !receipt.device?.renderer))
      throw Error("Cinematic dailies receipt mismatch");
    if (receipt.production !== observations.production || receipt.scene !== draft.digest ||
        JSON.stringify(receipt.view) !== JSON.stringify(a.view) ||
        receipt.image !== hash(png) || JSON.stringify(receipt.frames) !== JSON.stringify(a.frames))
      throw Error("Dailies receipt mismatch");
    return { png, receipt: { ...receipt, revision: draft.revision, samples: observations.samples } };
  });
change("render_film",
  "Render the current film as a private silent MP4 in this workspace at the approved size. Retry unchanged arguments with the same request. The host collects files.",
  { width: { type: "integer", enum: [640, 1280, 1920] } }, ["width"],
  (s, args, renderer, pixels) => s.deliver(args, pixels, renderer.movie));

// Only validate the vocabulary used by these schemas. Studio and physics keep
// authority over their own numeric, topology, material and simulation limits.
function validate(value, schema, path = "arguments") {
  const invalid = () => {
    throw Error("Invalid " + path);
  };
  if (schema.enum && !schema.enum.includes(value)) invalid();
  if (schema.type === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
    for (const k of schema.required ?? []) if (!Object.hasOwn(value, k)) throw Error("Missing " + k);
    for (const [k, v] of Object.entries(value)) {
      if (Object.hasOwn(schema.properties ?? {}, k)) validate(v, schema.properties[k], path + "." + k);
      else if (schema.additionalProperties === false) throw Error("Unknown argument " + k);
    }
  } else if (schema.type === "array") {
    if (
      !Array.isArray(value) ||
      value.length < schema.minItems ||
      value.length > schema.maxItems ||
      (schema.uniqueItems && new Set(value).size !== value.length)
    )
      invalid();
    if (schema.items) value.forEach((v, i) => validate(v, schema.items, path + "[" + i + "]"));
  } else if (schema.type === "integer" || schema.type === "number") {
    if (
      !Number.isFinite(value) ||
      (schema.type === "integer" && !Number.isSafeInteger(value)) ||
      value < schema.minimum ||
      value > schema.maximum
    )
      invalid();
  } else if (typeof value !== schema.type || (schema.pattern && !new RegExp(schema.pattern).test(value)))
    invalid();
}
export function workshop(session, renderer = {}, enabled = ["preview", "trace"], { videoPixels } = {}) {
  const film = enabled.includes("film");
  const active = new Map(
    [...operations].filter(([k, entry]) => {
      if (entry.writes && !session?.canEdit) return false;
      if (k === "direct" || k === "storyboard" || k === "clearance") return film;
      if (k === "dailies") return film && enabled.includes("preview") && typeof renderer.dailies === "function";
      if (k === "render_film") return film && enabled.includes("preview") &&
        Number.isSafeInteger(videoPixels) && videoPixels > 0 && typeof renderer.movie === "function";
      const backend = k === "simulate" ? "preview" : k;
      return (
        !["preview", "trace"].includes(backend) ||
        (enabled.includes(backend) && typeof renderer[backend] === "function")
      );
    }),
  );
  if (film) {
    const discoverTool = active.get("discover");
    active.set("discover", { ...discoverTool, fn: async (s, a) => {
      if (/^(film|director|movie|cinema|camera|video|stage|assembly)$/i.test(a.query?.trim())) return structuredClone(filmGuide);
      const result = await discoverTool.fn(s, a);
      if (!a.query?.trim() || a.query.trim() === "*")
        result.push({ name: "film", purpose: "Stage reusable actors, inspect shots, direct cameras and sample the animation timeline." });
      return result;
    }});
  }
  const movie = active.get("render_film");
  if (movie) {
    const tool = structuredClone(movie.tool);
    tool.description += " Per movie frame pixels (width × height × frames) must be at most " + videoPixels + ".";
    active.set("render_film", { ...movie, tool });
  }
  const trace = active.get("trace");
  if (trace && renderer.cuda === true) {
    const tool = structuredClone(trace.tool);
    tool.inputSchema.properties.device = { type: "string", enum: ["cpu", "cuda"] };
    tool.description = "Six-view path tracing. Select device cuda explicitly for GPU, default cpu.";
    active.set("trace", { ...trace, tool });
  }
  return {
    tools: [...active.values()].map((entry) => structuredClone(entry.tool)),
    async call(name, args = {}) {
      const entry = active.get(name);
      if (!entry) throw Error("Unknown or unavailable tool");
      validate(args, entry.tool.inputSchema);
      if (name === "render_film") return entry.fn(session, args, renderer, videoPixels);
      return entry.writes
        ? session.apply(name, args, (r) => entry.fn(r, args, session))
        : entry.fn(session, args, renderer);
    },
  };
}
