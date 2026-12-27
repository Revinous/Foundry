// Film operations use the same authoring journal as modeling. The cut is
// private to a recipe revision. Scene v1 and GLB never acquire camera fields.
import { createProduction, filmLookChannels } from "../../dist/index.js";
import { proposeStudio } from "../../dist/studio.js";
import { isDeepStrictEqual } from "node:util";
import { assemble, sourceBoundsM, filmDraft } from "./stage.mjs";
import { hash } from "./session.mjs";

const id = { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$" };
const frame = { type: "integer", minimum: 0 };
const number = { type: "number" };
const kinds = {
  reshape: ["parts"],
  look: ["shot", "look"],
  stage: ["instances"], create: ["brief"], key: ["shot", "frame", "camera"], removeKey: ["shot", "frame"],
  append: ["value"], revise: ["shot", "value"], remove: ["shot"],
  split: ["shot", "frame", "newId"], move: ["shot", "index"],
};
export const direction = {
  type: "object", additionalProperties: false, required: ["op"],
  properties: {
    op: { type: "string", enum: Object.keys(kinds) },
    look: { type:"array", items:{
      type:"object", additionalProperties:false, required:["frame"],
      properties:{frame,...Object.fromEntries(Object.entries(filmLookChannels).map(
        ([name,[minimum,maximum]]) => [name, {type:"number",minimum,maximum}]))},
    }},
    parts: {
      type: "array", minItems: 1, maxItems: 512, items: {
        type: "object", required: ["id", "shape"], additionalProperties: false,
        properties: { id, shape: { type: "array", minItems: 1 } },
      },
    },
    brief: { type: "string" }, fps: { type: "integer", minimum: 1, maximum: 60 },
    instances: {
      type: "array", minItems: 1, items: {
        type: "object", required: ["id"], additionalProperties: false,
        properties: {
          id, parentId:id, transform:{type:"object"},
          clip:{type:"string"}, overrides:{type:"array",items:{type:"object"}},
          clock: {type:"object",additionalProperties:false,properties:{
            speed:number, phaseMs:number,
            keys:{type:"array",minItems:2,items:{type:"object",required:["timeMs","sourceMs"],
              additionalProperties:false,properties:{timeMs:number,sourceMs:number}}},
          }},
          travel:{type:"array",minItems:1,items:{type:"object",required:["timeMs","translation"],
            additionalProperties:false,properties:{timeMs:number,
              translation:{type:"array",minItems:3,maxItems:3,items:number}}}},
          visibility:{type:"array",items:{type:"object"}},
        },
      },
    },
    shot: id, frame, index: frame, newId: id, value: { type: "object" },
    camera: {
      type: "object", additionalProperties: false,
      properties: {
        yaw: number, pitch: number, distance: number, lens: number,
        aim: { type: "array", minItems: 3, maxItems: 3, items: number },
        ease: { type: "string", enum: ["smooth", "linear", "hold"] },
      },
    },
  },
};
export const filmGuide = {
  order: "Call storyboard. Use direct to create an editable film on this exact scene. Inspect storyboard again, sample dailies, revise, and inspect the changed frames. Restore a previous revision to undo. Ordinary modeling changes detach the film. Use reshape for targeted geometry corrections in an existing film.",
  commands: kinds,
  look: 'Set look on create or replace the entire track with {op:"look",shot:"shot-1",look:[{frame:0,keyYaw:-40,keyPitch:42,aperture:0.012,shutter:60,bloom:0.06},{frame:12,keyYaw:15}]}. Each key needs a channel. Start at local frame 0. Linear channels interpolate independently from defaults and hold at the end. Empty array on op look restores legacy lighting. Lighting angles and shutter are degrees, warmth negative cool and positive warm. Focus is an offset from camera target in rest radii (positive farther, distance + focus >= 0.01). Aperture is lens radius in rest radii, zero keeps everything sharp. Inspect highlights, edges and motion in dailies. Channel limits [min,max,default]: ' + JSON.stringify(filmLookChannels),
  reshape: 'Use {op:"reshape",parts:[{id,shape}]} to replace complete Studio shapes of the same kind on existing source IDs across all copies in one edit. Keep attachments aligned by changing connected parts together. Examples in mm: ["tube",[[x,y,z,r],...]] (smooth path with positive radii), ["ellipsoid",[x,y,z],[rx,ry,rz],[degreesX,degreesY,degreesZ]]. Preserve the brief, form and scale. Materials, joints, actor clocks and shots stay bound. Inspect the changed film before export.',
  choreography: "For independent motion, each staged instance can carry its own clock and travel. clock:{speed:1,phaseMs:0} plays source at that rate starting at phaseMs. Alternatively clock:{keys:[{timeMs:0,sourceMs:0},{timeMs:500,sourceMs:0},{timeMs:3000,sourceMs:3000}]} maps stage milliseconds to unwrapped source milliseconds. Start at stage 0. Times increase, sourceMs stays still for holds or increases. Hold last value to end. Looping source wraps. Stage duration stays source duration. Independent travel:[{timeMs:0,translation:[0,0,0]},...] uses absolute parent positions in meters interpolated on stage time. Actor clocks affect joints only, not travel, visibility or camera. A global joint edit affects every copy. Set DIFFERENT per-instance clock timings for individual performances. A finish, camera or placement change alone cannot differentiate their articulation.",
  units: "Shot frames and move index start at zero. Clip inMs/outMs are half-open, use null clip and 0/0 for rest. Camera yaw and pitch in degrees, distance and aim [x,y,z] in rest-bound radii, lens in mm. Ease applies until next key.",
  editing: "create accepts optional fps, starts with one shot. key patches the camera at a local frame. revise merges value into one shot. append needs a complete shot under value. split retains the left ID and gives the right newId. storyboard with propose previews the diff without writing. Dailies use absolute frame numbers.",
  stage: "Optional instances on create or op stage replaces all placements, preserving cameras and compatible clip timing. Each instance uses the current model. Use unique id, optional parentId, transform {translation:[x,y,z] in meters, rotation:[x,y,z,w] unit quaternion, scale:[sx,sy,sz]}, overrides:[{id:sourceMaterialId,baseColor:[r,g,b] linear 0 to 1,roughness:0.5}], visibility:[{timeMs:0,visible:true}] using the actor clock or the default four seconds if all actors rest, clip (default first source clip, empty string for rest). See storyboard sourceBoundsM and sourceMaterials. Animated stage clip is assembly. Use storyboard instances and sourceClips to revise. Total staged mesh parts must fit 512.",
  examples: [
    { op: "stage", instances: [{ id:"front" }, { id:"behind", transform:{ translation:[0,0,-.2] } }] },
    { op: "create", brief: "Reveal the mechanism, then move close to the hinge.", fps: 24 },
    { op: "key", shot: "shot-1", frame: 0, camera: { yaw: 35, pitch: 14, lens: 50, ease: "smooth" } },
    { op: "split", shot: "shot-1", frame: 12, newId: "detail" },
  ],
};

function intervals(cut) {
  let start = 0;
  return (cut?.shots ?? []).map(shot => {
    const range = { id: shot.id, start, end: start + shot.frames };
    start = range.end;
    return range;
  });
}

function diff(before, after) {
  const old = intervals(before), next = intervals(after);
  const prior = new Map(old.map((row, i) => [row.id, { row, shot: before.shots[i] }]));
  const changed = [];
  next.forEach((row, i) => {
    const was = prior.get(row.id);
    if (!was || !isDeepStrictEqual(was.row, row) || !isDeepStrictEqual(was.shot, after.shots[i]))
      changed.push({ id: row.id, before: was?.row ?? null, after: row });
    prior.delete(row.id);
  });
  for (const { row } of prior.values()) changed.push({ id: row.id, before: row, after: null });
  return { changed, frames: next.at(-1).end, fps: after.fps, durationMs: next.at(-1).end * 1000 / after.fps };
}

function split(shot, frame, newId, sample, look) {
  if (frame < 1 || frame >= shot.frames) throw Error("Split inside the shot");
  const mid = shot.inMs + (shot.outMs - shot.inMs) * (frame / shot.frames);
  const left = { ...shot, frames: frame, outMs: mid, keys: [] };
  const right = { ...shot, id: newId, frames: shot.frames - frame, inMs: mid, keys: [] };
  if (shot.look) {
    // Anchor every channel at the seam. A sparse key on either side may
    // interpolate through several other channels' keyframes.
    left.look = shot.look.filter(k => k.frame < frame - 1);
    left.look.push({ frame: frame - 1, ...look(frame - 1) });
    right.look = [{ frame: 0, ...look(frame) },
      ...shot.look.filter(k => k.frame > frame).map(k => ({ ...k, frame: k.frame - frame }))];
  }
  for (const key of shot.keys) {
    if (key.frame < frame) left.keys.push(key);
    else right.keys.push({ ...key, frame: key.frame - frame });
  }
  // A clipped smoothstep is not a new smoothstep. Preserve the exact poses
  // inside the one interrupted curve; leave all other keys editable as-is.
  const first = left.keys.at(-1), last = right.keys[0];
  if (last && first.ease !== "hold") {
    const until = frame + last.frame;
    if (first.ease === "smooth") {
      if (until - first.frame > 32768) throw Error("Split curve exceeds the four MiB journal budget");
      const extra = [];
      for (let n = first.frame + 1; n < until; n++) {
        const key = { ...sample(n), frame: n < frame ? n : n - frame, ease: "linear" };
        (n < frame ? left.keys : extra).push(key);
      }
      right.keys = extra.concat(right.keys);
    } else if (first.frame < frame - 1) {
      left.keys.push({ ...sample(frame - 1), frame: frame - 1, ease: "linear" });
    }
  }
  if (right.keys[0]?.frame !== 0)
    right.keys.unshift({ ...sample(frame), frame: 0, ease: first.ease });
  return [left, right];
}

async function reshape(draft, parts) {
  if (!draft.film) throw Error("Create a film first");
  const rows = new Map(draft.source.parts.map(row => [row[0], row]));
  const replacements = parts.map(({id, shape}) => {
    const row = rows.get(id);
    if (!row) throw Error("Unknown source part: " + id);
    let old = row[2], nextShape = shape;
    while (old[0] === "stack" && nextShape?.[0] === "stack") {
      old = old[1];
      nextShape = nextShape[1];
    }
    if (old[0] !== nextShape?.[0]) throw Error("Preserve the shape kind of " + id);
    const next = [...row];
    next[2] = shape;
    return next;
  });
  const ids = parts.map(p => p.id);
  const {source, scene, digest} = await proposeStudio(draft.source,
    {parts: replacements, materials: {}}, {source: draft.recipe, parts: ids, materials: []});
  // A modifier on a different mesh may depend on the edited surface.
  // Reject indirect edits during proposal as well as at journal commit.
  for (const [i, mesh] of draft.scene.meshes.entries())
    if (!ids.includes(mesh.id) && !isDeepStrictEqual(mesh, scene.meshes[i]))
      throw Error("Unselected geometry would change: " + mesh.id);
  const film = structuredClone(draft.film);
  const stage = film.instances && await assemble(scene, digest, film.instances);
  const studio = await createProduction(stage ? stage.scene() : scene);
  film.cut.revision = studio.revision;
  studio.compile(film.cut);
  const report = diff(draft.film.cut, film.cut);
  report.reshape = { ids, sourceScene:digest, scene:studio.revision };
  return {source, film, report};
}

export async function planDirection(draft, edit) {
  if (!draft) throw Error("Create a model before directing a film");
  const { op } = edit;
  const required = kinds[op];
  for (const name of required)
    if (!Object.hasOwn(edit, name)) throw Error("Missing " + name + " for " + op);
  for (const name of Object.keys(edit))
    if (name !== "op" && !required.includes(name) && !(op === "create" && ["fps","instances","look"].includes(name)))
      throw Error("Unexpected " + name + " for " + op);
  if (op === "reshape") return reshape(draft, edit.parts);
  const instances = edit.instances ?? draft.film?.instances;
  const stage = instances ? await assemble(draft.scene, draft.digest, instances) : null;
  const studio = await createProduction(stage ? stage.scene() : draft.scene);
  let film = structuredClone(draft.film);
  if (op === "create") {
    if (film) throw Error("A film already exists. Revise or restore it.");
    if (!edit.brief.trim()) throw Error("Provide the original creative brief");
    film = { brief: edit.brief, cut: studio.start(undefined, edit.fps) };
    if (edit.look) film.cut.shots[0].look = structuredClone(edit.look);
  } else if (op === "stage") {
    if (!film) throw Error("Create a film first");
    film.cut.revision = studio.revision;
    for (const shot of film.cut.shots)
      if (shot.clip !== null) shot.clip = "assembly";
  } else {
    if (!film) throw Error("Create a film first");
    const { cut } = film, { shots } = cut;
    const i = shots.findIndex(s => s.id === edit.shot);
    if (op !== "append" && i < 0) throw Error("Unknown shot");
    const shot = shots[i], n = edit.frame;
    if (op === "append") shots.push(structuredClone(edit.value));
    else if (op === "look") {
      if (edit.look.length) shot.look = structuredClone(edit.look);
      else delete shot.look;
    }
    else if (op === "revise") {
      if (edit.value.id !== undefined && shot.id !== edit.value.id) throw Error("Preserve the shot ID");
      shots[i] = { ...shot, ...structuredClone(edit.value) };
    } else if (op === "remove") shots.splice(i, 1);
    else if (op === "move") {
      if (edit.index >= shots.length) throw Error("Move index outside timeline");
      shots.splice(i, 1);
      shots.splice(edit.index, 0, shot);
    } else {
      const timeline = studio.compile(cut);
      const start = intervals(cut)[i].start;
      const sample = local => timeline.sample(start + local).camera;
      if (n >= shot.frames) throw Error("Frame outside shot " + shot.id);
      if (op === "split") shots.splice(i, 1, ...split(shot, n, edit.newId, sample,
        local => timeline.sample(start + local).look));
      else if (op === "removeKey") {
        if (!n) throw Error("A shot needs its first key");
        shot.keys = shot.keys.filter(k => k.frame !== n);
      } else {
        if (!Object.keys(edit.camera).length) throw Error("Provide camera fields");
        const prior = shot.keys.findLast(k => k.frame <= n);
        const key = { ...sample(n), frame: n, ease: prior.ease, ...structuredClone(edit.camera) };
        shot.keys = shot.keys.filter(k => k.frame !== n).concat(key).sort((a,b) => a.frame - b.frame);
      }
    }
  }
  if (instances) film.instances = structuredClone(instances);
  studio.compile(film.cut);
  const report = diff(draft.film?.cut, film.cut);
  if (stage && !isDeepStrictEqual(draft.film?.instances, instances))
    report.stage = { scene: studio.revision, ids: instances.map(row => row.id) };
  if (!report.changed.length && !report.stage) throw Error("No timeline change");
  return { source: draft.source, film, report };
}

export async function storyboard(session, { revision, propose, frames, part }) {
  const draft = await session.read(revision);
  const { film, scene, digest, assembly } = await filmDraft(draft);
  const result = {
    revision: draft.revision, scene: digest, sourceScene: draft.digest,
    sourceMaterials: draft.scene.materials.map(m => m.id),
    sourceBoundsM: sourceBoundsM(draft.scene),
    sourceClips: draft.scene.clips.map(({ id, durationMs }) => ({ id, durationMs })),
    clips: scene.clips.map(({ id, durationMs }) => ({ id, durationMs })),
    ...(film ? { ...film, production: hash(JSON.stringify(film)), spans: intervals(film.cut) } : {}),
  };
  if (propose) result.proposed = (await planDirection(draft, propose)).report;
  if (part && !frames) throw Error("Supply sample frames to measure a part");
  if (frames) {
    if (!film) throw Error("Create a film first");
    if (part && !scene.nodes.some(node => node.id === part && node.meshId))
      throw Error("Unknown mesh part");
    const timeline = (await createProduction(scene)).compile(film.cut);
    const ids = new Set(scene.nodes.filter(node => node.meshId).map(node => node.id));
    const actors = assembly?.paths ?? [];
    result.samples = frames.map(n => {
      const { shot, local, camera, pose, look } = timeline.sample(n);
      // Model motion and camera motion are separate observations.
      const transforms = pose.nodes.filter(node => ids.has(node.id)).map(node => node.worldMatrix);
      const index = new Map(pose.nodes.map(node => [node.id,node]));
      return { frame: n, shot, local, camera, ...(look && {look}), timeMs: pose.timeMs,
        subject: hash(JSON.stringify(transforms)),
        ...(assembly ? { actors: actors.map(actor => ({
          id:actor.id, sourceMs:assembly.actorTime(actor.id,pose.timeMs),
          root:index.get(actor.root).local.translation,
          visible:!index.get(actor.root).hidden,
          local:hash(JSON.stringify(Object.values(actor.nodes).map(node => index.get(node).local))),
        })) } : {}),
        ...(part ? { matrix: pose.nodes.find(node => node.id === part).worldMatrix } : {}) };
    });
  }
  return result;
}
