import { check, record } from "./scene.js";
import type { Material } from "./types.js";

const strength = "KHR_materials_emissive_strength";
const coat = "KHR_materials_clearcoat";
const glass = "KHR_materials_transmission";
const grain = "KHR_materials_anisotropy";
export const layers = [strength, coat, glass, grain];

export function encodeLayers(m: Material, used: Set<string>) {
  const extensions: Record<string, unknown> = {};
  if (m.emissionStrength !== undefined) extensions[strength] = { emissiveStrength: m.emissionStrength };
  if (m.clearcoat !== undefined)
    extensions[coat] = { clearcoatFactor: m.clearcoat, clearcoatRoughnessFactor: m.clearcoatRoughness };
  if (m.transmission !== undefined) extensions[glass] = { transmissionFactor: m.transmission };
  if (m.anisotropy !== undefined) extensions[grain] = { anisotropyStrength: m.anisotropy };
  const names = Object.keys(extensions);
  for (const name of names) used.add(name);
  return names.length ? extensions : undefined;
}

export function decodeLayers(raw: unknown, path: string, declared: unknown[]) {
  if (raw === undefined) return {};
  const e = record(raw, path, [], layers);
  for (const name of Object.keys(e)) check(declared.includes(name), path, "undeclared " + name);
  const result: Record<string, unknown> = {};
  if (e[strength] !== undefined) {
    const v = record(e[strength], strength, [], ["emissiveStrength"]);
    result.emissionStrength = v.emissiveStrength === undefined ? 1 : v.emissiveStrength;
  }
  if (e[coat] !== undefined) {
    const v = record(e[coat], coat, [], ["clearcoatFactor", "clearcoatRoughnessFactor"]);
    result.clearcoat = v.clearcoatFactor === undefined ? 0 : v.clearcoatFactor;
    if (v.clearcoatRoughnessFactor !== undefined) result.clearcoatRoughness = v.clearcoatRoughnessFactor;
  }
  if (e[glass] !== undefined) {
    const v = record(e[glass], glass, [], ["transmissionFactor"]);
    result.transmission = v.transmissionFactor === undefined ? 0 : v.transmissionFactor;
  }
  if (e[grain] !== undefined) {
    const v = record(e[grain], grain, [], ["anisotropyStrength"]);
    result.anisotropy = v.anisotropyStrength === undefined ? 0 : v.anisotropyStrength;
  }
  return result;
}
