// Evaluated by check-viewport.py in an isolated browser page, never served by the demo.
async ({ frames }) => {
  const T = await import("/three.module.js");
  const { createViewport, sampleMotion, compareMotion } = await import("/viewer/three.mjs");
  const { balance } = await import("/balance.mjs");
  const { compileSampler, importGLB, sceneDigest } = await import("/dist/index.js");
  const canvas = document.createElement("canvas");
  canvas.style.width = "640px";
  canvas.style.height = "480px";
  const files = [...document.querySelectorAll("input[type=file]")];
  document.body.replaceChildren(canvas);
  const assert = (ok, msg) => {
    if (!ok) throw Error(msg);
  };
  const status = [];
  let renderer;
  class Instrumented extends T.WebGLRenderer {
    constructor(opts) {
      super(opts);
      renderer = this;
    }
  }
  const viewport = createViewport({ ...T, WebGLRenderer: Instrumented }, canvas, {
    onStatus: (s) => status.push(s),
  });
  const gl = renderer.getContext(),
    ext = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unavailable";
  const suite = [["balance", balance()]];
  for (const input of files) {
    for (const file of input.files)
      suite.push([file.name, importGLB(new Uint8Array(await file.arrayBuffer())).scene]);
  }
  const results = [];
  const raf = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const pct = (numbers) => {
    const sorted = numbers.sort((a, b) => a - b);
    return [0.5, 0.95].map((q) => Number(sorted[Math.ceil(q * sorted.length) - 1].toFixed(3)));
  };
  const bytes = () => performance.memory?.usedJSHeapSize ?? 0;
  const checksum = () => canvas.toDataURL();
  for (const [name, s] of suite) {
    const clip = s.clips[0],
      at = compileSampler(s, clip?.id ?? null),
      revision = await sceneDigest(s);
    assert(
      await viewport.replace(s, revision, at(0), { preserve: false }),
      "replace failed " + JSON.stringify(status),
    );
    if (name === "balance") {
      const original = checksum(), render = renderer.render;
      let shadowMaps = 0;
      renderer.render = function (...args) {
        if (this.shadowMap.needsUpdate) shadowMaps++;
        return render.apply(this, args);
      };
      try {
        const still = (samples) => viewport.still({ width: 256, height: 256, samples }).toDataURL();
        const quick = still(4);
        assert(shadowMaps === 1, "quick inspection should use a single stable shadow");
        assert(still(4) === quick, "inspection drift");
        shadowMaps = 0;
        assert(still(16) !== quick && shadowMaps === 17, "area-light accumulation or restoration missing");
        assert(original === checksum(), "inspection changed the displayed frame");
      } finally {
        renderer.render = render;
      }
    }
    for (const clip of s.clips) {
      const at = compileSampler(s, clip.id);
      const { peak, samples } = sampleMotion(s, clip, at);
      assert(peak, "no sampled motion");
      const angles = [];
      for (const yaw of [0.42, -0.48]) {
        const captures = [peak.low, peak.high].map((t) => {
          assert(viewport.show(at(t), { yaw }), "draw failed");
          return viewport.capture(peak.id, clip.id);
        });
        const [a, b] = captures,
          check = compareMotion(a, b);
        assert(check.valid, JSON.stringify([peak, check, a.visible, b.visible]));
        assert(!compareMotion(a, a).valid, "stalled proof");
        angles.push({ yaw, visible: [a.visible, b.visible], changes: check.changes });
      }
      viewport.show(at(peak.low), { panX: 1e6 });
      assert(!viewport.capture(peak.id, clip.id).visible, "out of frame");
      viewport.reset();
      results.push({ name, clip: clip.id, peak, samples, angles });
    }
    const still = at(0);
    if (frames) {
      for (const moving of clip && name === "balance" ? [false, true] : [!!clip]) {
        const metrics = {
          elapsed: [],
          calls: [],
          triangles: [],
          geometries: [],
          textures: [],
          interval: [],
          pick: [],
          heap: [],
        };
        let last;
        for (let i = -4; i < frames; i++) {
          const start = await raf();
          const before = performance.now();
          viewport.pick(0.5, 0.5);
          const pick = performance.now() - before;
          assert(viewport.show(moving ? at((i + 4) * 67) : still), "frame failed");
          if (i >= 0) {
            const stats = { ...viewport.stats, pick, interval: start - last, heap: bytes() };
            for (const key in metrics) metrics[key].push(stats[key]);
          }
          last = start;
        }
        results.push({
          name,
          moving,
          ...Object.fromEntries(Object.entries(metrics).map(([k, v]) => [k, pct(v)])),
        });
      }
    }
  }
  // A smaller object buried in a larger opaque object must have zero visible pixels.
  const occluded = balance();
  const front = occluded.nodes[0];
  const inside = { ...front, id: "buried", transform: { ...front.transform, scale: [0.4, 0.4, 0.4] } };
  occluded.nodes = [front, inside];
  occluded.clips = [];
  assert(
    await viewport.replace(occluded, await sceneDigest(occluded), compileSampler(occluded, null)(0), {
      preserve: false,
    }),
    "occlusion scene",
  );
  const hidden = viewport.capture("buried", "test");
  assert(hidden.ok && !hidden.visible, "failed to reject buried object");
  viewport.show(undefined, { selected: "buried", isolated: true });
  assert(viewport.capture("buried", "test").visible, "isolation failed");
  const s = balance(),
    pose = compileSampler(s, "rock")(0);
  const rev = await sceneDigest(s);
  assert(await viewport.replace(s, rev, pose, { preserve: false }), "base");
  viewport.show(pose, { yaw: -0.32, selected: "tip", zoom: 1.3 });
  const before = checksum(),
    prefs = JSON.stringify(viewport.state);
  const bad = structuredClone(s);
  bad.nodes = [];
  assert(!(await viewport.replace(bad, "bad", pose)), "invalid revision admitted");
  assert(
    checksum() === before && viewport.revision === rev && status.at(-1).revision === rev,
    "last frame lost",
  );
  assert(!viewport.capture("tip", "rock").ok, "failed render accepted");
  assert(await viewport.replace(s, rev, pose), "retry failed");
  assert(JSON.stringify(viewport.state) === prefs && before === checksum(), "camera drift");
  const lose = gl.getExtension("WEBGL_lose_context");
  assert(lose, "context loss cannot be exercised");
  lose.loseContext();
  await new Promise((resolve) => setTimeout(resolve, 180));
  assert(!viewport.capture("tip", "rock").ok && before === checksum(), "context loss");
  lose.restoreContext();
  for (let i = 0; i < 100 && !status.at(-1).restored; i++) await raf();
  assert(status.at(-1).restored && viewport.revision === rev && before === checksum(), "restore failed");
  viewport.dispose();
  viewport.dispose();
  assert(gl.isContextLost() && before === checksum(), "private context or public frame leaked");
  // Compile an invalid shader in a fresh renderer to exercise the driver error callback.
  class Broken extends T.MeshStandardMaterial {
    onBeforeCompile(shader) {
      shader.vertexShader = "intentionally invalid";
    }
  }
  const rejected = [];
  const invalid = createViewport({ ...T, MeshStandardMaterial: Broken }, canvas, {
    onStatus: (s) => rejected.push(s),
  });
  assert(!(await invalid.replace(s, rev, pose)), "bad shader was accepted");
  assert(
    rejected.some((s) => s.error?.includes("Shader")) &&
      !invalid.capture("tip", "rock").ok &&
      checksum() === before,
    "shader error admitted as evidence",
  );
  invalid.dispose();
  return { gpu, frames, results, recovery: "passed", shaderRejection: "passed" };
};
