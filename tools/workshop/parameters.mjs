import { isDeepStrictEqual, types } from "node:util";
import { expandProgram } from "./program.mjs";

// Only override existing scalar bindings. Do not spread a caller's object
// into the program before checking for accessors and reserved keys.
function withParameters(program, params) {
  if (
    !params ||
    typeof params !== "object" ||
    types.isProxy(params) ||
    Object.getPrototypeOf(params) !== Object.prototype
  )
    throw Error("Program: expected plain parameter overrides");
  const names = Reflect.ownKeys(params);
  if (!names.length || names.length > 64) throw Error("Program: expected 1..64 parameter overrides");
  const updated = structuredClone(program);
  for (const name of names) {
    if (typeof name !== "string" || !Object.hasOwn(updated.params ?? {}, name))
      throw Error("Program: unknown parameter");
    const field = Object.getOwnPropertyDescriptor(params, name);
    if (!field.enumerable || !Object.hasOwn(field, "value") || !Number.isFinite(field.value))
      throw Error("Program: expected finite number for " + name);
    updated.params[name] = field.value === 0 ? 0 : field.value;
  }
  return updated;
}

// The current recipe comes from a verified draft and can include other
// programs and manual parts. Session checks the compiled result for indirect
// changes to unselected meshes (for instance a shrinkwrap follower).
export function reparameterize(source, program, params) {
  const before = expandProgram(program);
  const updated = withParameters(program, params);
  const after = expandProgram(updated);
  if (!isDeepStrictEqual(before.materials, after.materials))
    throw Error("Program: parameters cannot change materials");
  if (!isDeepStrictEqual(before.joints, after.joints))
    throw Error("Program: parameters cannot change joints or timing");

  const result = structuredClone(source);
  const ids = new Set(before.parts.map(([id]) => id));
  const rows = result.parts.filter(([id]) => ids.has(id));
  if (rows.length !== ids.size || after.parts.length !== ids.size)
    throw Error("Program: part membership changed");

  const changed = [];
  for (const [i, [id, material, shape, joint]] of before.parts.entries()) {
    const next = after.parts[i],
      row = rows[i];
    if (next[0] !== id || row[0] !== id) throw Error("Program: part ID or order changed at " + id);
    if (next[1] !== material || next[3] !== joint)
      throw Error("Program: material or joint binding changed at " + id);

    // A shape is one edit unit. Splicing a new base under a manual stack
    // could silently rebind a stroke or face selection to different geometry.
    if (isDeepStrictEqual(shape, next[2]) || isDeepStrictEqual(row[2], next[2])) continue;
    if (!isDeepStrictEqual(row[2], shape)) throw Error("Program: manual geometry conflict at " + id);
    row[2] = next[2];
    changed.push(id);
  }
  return { source: result, program: updated, changed };
}
