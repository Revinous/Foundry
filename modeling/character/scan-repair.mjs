import { PNG } from "pngjs";
import { captureDigest } from "./scan.mjs";
import { chartContinuity } from "./scan-continuity.mjs";
import { registrationZone } from "./scan-regions.mjs";

// Fit a low-frequency color field on the actual mesh. Distant UV islands
// can share a site, but two facing folds never become neighbors by proximity.
function surfaceColors(mesh, image, zones, tones) {
  const { positions: p, indices: t, uv } = mesh;
  const { width: w, height: h, data } = image;
  const sites = new Map(),
    vertices = [];
  for (let i = 0; i < p.length / 3; i++) {
    const point = p.slice(i * 3, i * 3 + 3).map((v) => v * 1000);
    const key = point.join(",");
    let site = sites.get(key);
    if (!site) {
      const weights = zones.map((zone) => zone(...point));
      if (weights.filter(Boolean).length > 1) throw Error("Overlapping repair zones");
      const region = weights.findIndex((x) => x > 0);
      site = { point, region, weight: weights[region] ?? 0, rgb: [0, 0, 0], count: 0, links: new Set() };
      sites.set(key, site);
    }
    vertices.push(site);
    if (site.region < 0) continue;
    const x = Math.min(w - 1, Math.floor(uv[2 * i] * w)),
      y = Math.min(h - 1, Math.floor(uv[2 * i + 1] * h));
    for (let k = 0; k < 3; k++) site.rgb[k] += data[(y * w + x) * 4 + k];
    site.count++;
  }
  const active = [...sites.values()].filter((s) => s.count);
  for (const s of active) s.rgb = s.rgb.map((v) => v / s.count);
  for (let i = 0; i < t.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = vertices[t[i + j]],
        b = vertices[t[i + ((j + 1) % 3)]];
      if (a.region < 0 || a.region !== b.region) continue;
      a.links.add(b);
      b.links.add(a);
    }
  }
  for (const a of active) {
    a.neighbors = Array.from(a.links, (b) => {
      const d = Math.hypot(...a.point.map((x, k) => x - b.point[k]));
      return { b, weight: 1 / (1 + (d * d) / 9) };
    });
  }
  for (let step = 0; step < 12; step++) {
    for (const a of active) {
      const sum = a.rgb.slice();
      let total = 1;
      for (const { b, weight } of a.neighbors) {
        total += weight;
        for (let k = 0; k < 3; k++) sum[k] += weight * b.rgb[k];
      }
      a.next = sum.map((v) => v / total);
    }
    for (const a of active) a.rgb = a.next;
  }
  if (tones)
    for (const site of active) {
      const estimate = tones[site.region];
      if (!estimate) continue;
      // Preserve local variations and a fraction of natural regional tint.
      site.rgb = site.rgb.map((v, k) => v + estimate.delta[k]);
    }
  return vertices;
}

// Account for the full bilinear footprint. A texel used by any triangle
// outside the authorized area is protected, including shared atlas space.
function project(mesh, image, sites, limit, strength, envelopes, protectedSamples) {
  const { width: w, height: h, data } = image;
  const { indices: t, uv } = mesh;
  const out = Buffer.from(data),
    owner = new Int16Array(w * h),
    nearest = new Float32Array(w * h).fill(Infinity);
  for (const key of protectedSamples) owner[key] = -1;
  let work = 0;
  for (let i = 0; i < t.length; i += 3) {
    const ids = [t[i], t[i + 1], t[i + 2]],
      v = ids.map((id) => sites[id]);
    const region = v[0].region;
    const source = region >= 0 && v.every((s) => s.region === region);
    // An explicit secondary registration may allow a shared footprint.
    // It never contributes color, or edits texels on its own.
    let allowed = region;
    if (envelopes) {
      allowed = -1;
      for (let j = 0; j < envelopes.length; j++) {
        if (!v.every((s) => envelopes[j](...s.point) > 0)) continue;
        if (allowed >= 0) throw Error("Ambiguous shared skin footprint");
        allowed = j;
      }
      if (v.some((s) => s.region >= 0 && s.region !== allowed)) allowed = -1;
    } else if (!source) allowed = -1;
    const x = ids.map((j) => w * uv[2 * j] - 0.5),
      y = ids.map((j) => h * uv[2 * j + 1] - 0.5);
    const l = Math.max(0, Math.floor(Math.min(...x))),
      r = Math.min(w - 1, Math.ceil(Math.max(...x)));
    const top = Math.max(0, Math.floor(Math.min(...y))),
      bottom = Math.min(h - 1, Math.ceil(Math.max(...y)));
    work += (r - l + 1) * (bottom - top + 1);
    if (work > 96000000) throw Error("Excessive repair coverage");
    const dx = x[1] - x[0],
      ex = x[2] - x[0],
      dy = y[1] - y[0],
      ey = y[2] - y[0],
      det = dx * ey - dy * ex;
    for (let b = top; b <= bottom; b++)
      for (let a = l; a <= r; a++) {
        const k = b * w + a;
        if (owner[k] < 0) continue;
        // Separate the pixel's support square from each half-plane of the
        // triangle. Long, narrow chart triangles can have enormous boxes.
        const sign = Math.sign(det);
        const ab = dx * (b - y[0]) - dy * (a - x[0]);
        const ca = (a - x[0]) * ey - (b - y[0]) * ex;
        if (
          sign * ab < -(Math.abs(dx) + Math.abs(dy)) ||
          sign * ca < -(Math.abs(ex) + Math.abs(ey)) ||
          sign * (det - ab - ca) < -(Math.abs(dx - ex) + Math.abs(dy - ey))
        )
          continue;
        if (allowed < 0 || Math.abs(det) < 1e-10 || (owner[k] && owner[k] !== allowed + 1)) {
          owner[k] = -1;
          continue;
        }
        owner[k] = allowed + 1;
        if (!source) continue;
        const u = ca / det,
          z = ab / det;
        const bary = [1 - u - z, u, z];
        if (Math.min(...bary) < 0) {
          let best = Infinity;
          for (let m = 0; m < 3; m++) {
            const n = (m + 1) % 3,
              s = x[n] - x[m],
              t = y[n] - y[m];
            const q = Math.max(0, Math.min(1, ((a - x[m]) * s + (b - y[m]) * t) / (s * s + t * t)));
            const dist = (a - x[m] - s * q) ** 2 + (b - y[m] - t * q) ** 2;
            if (dist >= best) continue;
            best = dist;
            bary.fill(0);
            bary[m] = 1 - q;
            bary[n] = q;
          }
        }
        const total = bary[0] + bary[1] + bary[2];
        const blend = (values) => (bary[0] * values[0] + bary[1] * values[1] + bary[2] * values[2]) / total;
        const d = Math.max(Math.abs(a - blend(x)), Math.abs(b - blend(y)));
        if (d >= nearest[k]) continue;
        nearest[k] = d;
        const gain = strength * blend(v.map((s) => s.weight));
        for (let c = 0; c < 3; c++) {
          const j = k * 4 + c;
          const delta = blend(v.map((s) => s.rgb[c])) - data[j];
          out[j] = data[j] + Math.round(Math.max(-limit, Math.min(limit, delta * gain)));
        }
      }
  }
  let changed = 0;
  for (let i = 0; i < owner.length; i++) {
    if (owner[i] < 0) data.copy(out, 4 * i, 4 * i, 4 * i + 4);
    else if (owner[i] && [0, 1, 2].some((k) => out[i * 4 + k] !== data[i * 4 + k])) changed++;
  }
  return { data: out, changed, owner };
}

// Compare representative, unique texture samples in the same registered
// capture. Keep the measurement independent of triangle and UV seam density.
function skinTones(mesh, image, zones, refs, amount, protectedSamples) {
  const { positions, uv } = mesh,
    { width, height, data } = image;
  const targets = zones.map(() => new Set()),
    donors = refs.map(() => new Set());
  for (let j = 0; j < positions.length; j += 3) {
    const x = positions[j] * 1000,
      y = positions[j + 1] * 1000,
      z = positions[j + 2] * 1000;
    const i = j / 3;
    const key =
      Math.min(height - 1, Math.floor(height * uv[2 * i + 1])) * width +
      Math.min(width - 1, Math.floor(width * uv[2 * i]));
    const k = zones.findIndex((f) => f(x, y, z) > 0);
    if (k >= 0) targets[k].add(key);
    refs.forEach((ref, r) => {
      if (!ref(x, y, z)) return;
      if (k >= 0) throw Error("Skin reference overlaps correction");
      donors[r].add(key);
      protectedSamples.add(key);
    });
  }
  function median(indices) {
    return [0, 1, 2].map(
      (c) =>
        Array.from(indices, (k) => data[4 * k + c]).sort((a, b) => a - b)[Math.floor(indices.size / 2)],
    );
  }
  return targets.map((indices, i) => {
    if (Math.min(indices.size, donors[i].size) < 12) return null;
    const skin = median(indices),
      reference = median(donors[i]);
    const diff = reference.map((v, c) => v - skin[c]);
    return {
      skin,
      reference,
      samples: donors[i].size,
      distance: Math.hypot(...diff),
      delta: diff.map((v) => amount * v),
    };
  });
}

export function repairSkin(
  mesh,
  material,
  { atlas, regions, references, sharedSkin },
  { limit, strength, balance },
) {
  // As with chartContinuity, the caller supplies a validated capture and
  // its registered mesh. Never take the expected digest from an edit.
  const bytes = Buffer.from(material.baseColorPng);
  if (captureDigest(bytes) !== atlas) throw Error("Unbound skin atlas");
  if (
    !Array.isArray(regions) ||
    !regions.length ||
    regions.length > 16 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 255 ||
    !(strength > 0 && strength <= 1 && Number.isFinite(strength))
  )
    throw Error("Invalid skin repair controls");
  const zones = regions.map(registrationZone);
  if (
    balance !== undefined &&
    (!Array.isArray(references) ||
      references.length !== regions.length ||
      !Number.isFinite(balance) ||
      balance <= 0 ||
      balance > 1)
  )
    throw Error("Invalid registered tone controls");
  const refs = balance === undefined ? null : references.map(registrationZone);
  if (sharedSkin !== undefined && (!Array.isArray(sharedSkin) || sharedSkin.length !== regions.length))
    throw Error("Invalid shared skin registration");
  const envelopes = sharedSkin?.map(registrationZone);
  const before = chartContinuity(mesh, material, regions);
  const keep = (reason) => ({ material, report: { atlas, accepted: false, reason, before } });
  if (before.regions.every((r) => !r.count || !r.peak.rgbDistance))
    return keep("insufficient seam evidence");
  const image = PNG.sync.read(bytes);
  const protectedSamples = new Set();
  const measure = (data) =>
    refs && skinTones(mesh, { ...image, data }, zones, refs, balance, protectedSamples);
  const tones = measure(image.data);
  const { data, changed, owner } = project(
    mesh,
    image,
    surfaceColors(mesh, image, zones, tones),
    limit,
    strength,
    envelopes,
    protectedSamples,
  );
  if (!changed) return keep("no supported corrections");
  const encode = () => ({
    ...material,
    baseColorPng: [...PNG.sync.write({ ...image, data }, { colorType: 2, inputColorType: 6 })],
  });
  let candidate = encode();
  const trial = chartContinuity(mesh, candidate, regions);
  let assessed = measure(data);
  const improves = (a, i) => {
    if (!a.count || a.median > before.regions[i].median) return false;
    if (!tones) return a.peak.rgbDistance < before.regions[i].peak.rgbDistance;
    return (
      !!tones[i] &&
      !!assessed[i] &&
      assessed[i].distance < tones[i].distance &&
      a.peak.rgbDistance <= before.regions[i].peak.rgbDistance &&
      assessed[i].reference.every((v, k) => v === tones[i].reference[k])
    );
  };
  const applied = trial.regions.map(improves);
  if (!applied.some(Boolean)) {
    const rejected = keep("no improvement");
    if (tones) rejected.report.attempt = { tones, assessed, regions: trial.regions };
    return rejected;
  }
  let retained = changed;
  if (!applied.every(Boolean)) {
    for (let k = 0; k < owner.length; k++) {
      if (owner[k] <= 0 || applied[owner[k] - 1]) continue;
      if ([0, 1, 2].some((c) => data[4 * k + c] !== image.data[4 * k + c])) retained--;
      image.data.copy(data, 4 * k, 4 * k, 4 * k + 4);
    }
    candidate = encode();
  }
  const after = chartContinuity(mesh, candidate, regions);
  assessed = measure(data);
  const verified = after.regions.every((r, i) =>
    applied[i] ? improves(r, i) : JSON.stringify(r) === JSON.stringify(before.regions[i]),
  );
  if (!verified) return keep("interacting regions");
  return {
    material: candidate,
    report: {
      atlas,
      accepted: true,
      applied,
      changed: retained,
      before,
      after,
      ...(tones ? { tones, assessed } : {}),
    },
  };
}
