// Workshop edits are proposals. The caller owns the journal, revision and approval.
import { compileStudio, fingerprint, proposeStudio } from "@revinous/foundry/studio";
import { isDeepStrictEqual } from "node:util";

const required = ["part", "brush", "points", "radius", "strength"];
const allowed = new Set([...required, "refine", "symmetry", "plane"]);

function stroke(spec) {
  if (
    !spec ||
    Object.getPrototypeOf(spec) !== Object.prototype ||
    required.some((k) => !Object.hasOwn(spec, k)) ||
    Object.keys(spec).some((k) => !allowed.has(k) || spec[k] === undefined)
  )
    throw Error("Expected part, brush, points, radius, strength and optional refine, symmetry or plane");
  const { part, brush, points, radius, strength, refine = false, symmetry, plane = 0 } = spec;
  if (typeof part !== "string" || !["inflate", "carve", "smooth", "pinch"].includes(brush))
    throw Error("Name a part and choose inflate, carve, smooth or pinch");
  if (
    !Number.isFinite(radius) ||
    radius <= 0 ||
    !Number.isFinite(strength) ||
    strength <= 0 ||
    strength > 1 ||
    typeof refine !== "boolean"
  )
    throw Error("Use positive radius in mm, strength in (0,1] and boolean refine");
  if (
    !Array.isArray(points) ||
    !points.length ||
    points.some((p) => !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite))
  )
    throw Error("Sample points as [x,y,z] in rest-space mm");
  if (
    !Number.isFinite(plane) ||
    (symmetry
      ? !["x", "y", "z"].includes(symmetry)
      : Object.hasOwn(spec, "plane") || Object.hasOwn(spec, "symmetry"))
  )
    throw Error("Symmetry needs x, y or z and an optional finite plane coordinate in mm");

  // One field of influence, so overlapping samples never apply strength twice.
  const axis = ["x", "y", "z"].indexOf(symmetry);
  const centers = new Map();
  for (const point of points) {
    centers.set(point.join(), point);
    if (axis !== -1 && point[axis] !== plane) {
      const reflected = point.slice();
      reflected[axis] = plane + (plane - point[axis]);
      if (!Number.isFinite(reflected[axis])) throw Error("Invalid reflected point");
      centers.set(reflected.join(), reflected);
    }
  }
  const samples = [...centers.values()];
  const operations = refine ? [["refine", samples, radius]] : [];
  operations.push(["brush", brush, samples, radius, strength]);
  return { samples, operations };
}

export async function sculpt(recipe, spec) {
  const { samples, operations } = stroke(spec);
  const { part, brush } = spec;
  const original = compileStudio(recipe);
  const index = recipe.parts.findIndex((row) => row[0] === part);
  if (index < 0) throw Error("Unknown sculpt part");
  const row = structuredClone(recipe.parts[index]);
  if (row[2][0] !== "stack") row[2] = ["stack", row[2], []];
  row[2][2].push(...operations);

  const result = await proposeStudio(
    recipe,
    { parts: [row], materials: {} },
    {
      source: await fingerprint(recipe),
      parts: [part],
      materials: [],
    },
  );
  // The ID of an untouched Shrinkwrap dependent can survive even if its
  // evaluated geometry moved. Refuse that case before exposing the edit.
  for (const [i, mesh] of original.meshes.entries()) {
    if (i !== index && !isDeepStrictEqual(mesh, result.scene.meshes[i]))
      throw Error("Stroke would change dependent part " + mesh.id);
  }
  const before = original.meshes[index],
    after = result.scene.meshes[index];
  return {
    source: result.source,
    report: {
      part,
      brush,
      samples: samples.length,
      refined: spec.refine ?? false,
      beforeTriangles: before.indices.length / 3,
      afterTriangles: after.indices.length / 3,
      previous: result.previous,
      revision: result.revision,
      scene: result.digest,
    },
  };
}
