// A fixed number of samples per fiber keeps mesh and GPU costs bounded.
export const segments = 44;
export const maxFibers = 2400;
export const root = Object.freeze({ x: -.43, y: -.74, radius: .235 });
export const defaults = Object.freeze({ count: 1600, seed: 733, curl: .42, spread: .58, sheen: .64, wind: .35 });

function bounded(value, fallback, max = 1) {
  return Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : fallback;
}

// Steady-state response of a damped spring to two periodic gusts. Each
// component supplies both quadratures for a phase lag along the strands.
export function windAt(seconds, strength) {
  const gain = bounded(strength, 0);
  if (!gain) return [0, 0];
  const time = Number.isFinite(seconds) ? seconds : 0;
  function mode(omega, amplitude) {
    const k = 18, damping = 4;
    const phase = omega * time - Math.atan2(damping * omega, k - omega ** 2);
    const scale = amplitude * gain * k / Math.hypot(k - omega ** 2, damping * omega);
    return [scale * Math.cos(phase), scale * Math.sin(phase)];
  }
  const a = mode(2.3, .18), b = mode(4.7, .046);
  return [a[0] + b[0], a[1] + b[1]];
}

export function groom(options = {}) {
  const count = Math.max(1, Math.floor(bounded(options.count, defaults.count, maxFibers)));
  const curl = bounded(options.curl, defaults.curl);
  const spread = bounded(options.spread, defaults.spread);
  let seed = (options.seed ?? defaults.seed) >>> 0;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const vertices = count * (segments + 1) * 2;
  const position = new Float32Array(vertices * 3);
  const direction = new Float32Array(vertices * 3);
  const fiber = new Float32Array(vertices * 4);
  const bend = new Float32Array(vertices * 2);
  const index = new Uint32Array(count * segments * 6);
  const knots = [];
  let v = 0, offset = 0;
  for (let i = 0; i < count; i++) {
    // Siblings follow the same lock, with separate roots, tapers and flyaways.
    const lock = i % 71, azimuth = 2.399963 * lock;
    const radius = .90 * Math.sqrt((lock + .5) / 71);
    const x = radius * Math.cos(azimuth) + .14 * (random() - .5);
    const z = radius * Math.sin(azimuth) + .14 * (random() - .5);
    const phase = 5.78 * lock + .17 * random();
    const stray = random() ** 18;
    const twist = random() * Math.PI * 2;
    const length = .93 + .06 * Math.sin(azimuth * 3) + .095 * random() - .11 * random() ** 6;
    const width = .00135 + .00135 * random();
    const pigment = .56 + .69 * random() + .16 * Math.cos(phase);
    for (let j = 0; j <= segments; j++) {
      const t = j / segments, s = t * length, a = 1 - s;
      // Cubic guide and its transverse frame. Expand through the body and
      // gather at the tip, leaving the mounting disk independent of styling.
      const cx = root.x - .85 * s * a * a + 2.34 * s * s * a + 1.48 * s ** 3;
      const cy = root.y + 4.7 * s * a * a + 3.03 * s * s * a + 1.76 * s ** 3;
      const dx = -.85 + 8.08 * s - 5.13 * s * s;
      const dy = 4.7 - 12.74 * s + 10.29 * s * s;
      const arc = Math.sin(Math.PI * t);
      const fan = root.radius * (1 - .76 * t) + spread * (.57 * arc + .14 * t);
      const amplitude = curl * (.10 + .09 * stray) * (arc + .35 * t);
      const wave = twist + 13 * s;
      const frizz = (.005 + .091 * stray) * (arc + .42 * t);
      const side = (fan * x + amplitude * Math.sin(phase + s * 14)
        + frizz * Math.sin(wave) + curl * .25 * arc * Math.sin(8 * s)) / Math.hypot(dx, dy);
      knots[j] = [
        cx + dy * side,
        cy - dx * side * Math.min(1, t * 8),
        z * fan + amplitude * Math.cos(phase + s * 14) + frizz * Math.cos(wave),
      ];
    }
    for (let j = 0; j <= segments; j++) {
      const t = j / segments;
      const before = knots[Math.max(0, j - 1)], after = knots[Math.min(segments, j + 1)];
      const phaseLag = 2 * t + z * .7 + .08 * Math.cos(phase);
      const compliance = t * t * (1.5 - .5 * t) * length;
      if (j < segments) {
        index.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], offset);
        offset += 6;
      }
      for (const sign of [-1, 1]) {
        position.set(knots[j], v * 3);
        for (let axis = 0; axis < 3; axis++) direction[3 * v + axis] = after[axis] - before[axis];
        fiber.set([sign * width * (1 - .95 * t ** 5), pigment, radius, t], v * 4);
        bend.set([compliance * Math.cos(phaseLag), compliance * Math.sin(phaseLag)], v * 2);
        v++;
      }
    }
  }
  return { count, position, direction, fiber, bend, index };
}
