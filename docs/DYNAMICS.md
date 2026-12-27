# Dynamics and simulation caches

Use `createDynamics` to solve a finite interval of a scene in metres. The solver writes sampled
transforms and vertex positions. Seeking the result uses the same pose sampler as a film and does
not run physics again. The original scene remains available for adjustments.

## Animate a falling prop

In this example, `scene` contains a root mesh node named `pearl` with a radius of 20 mm. Its local
origin is at the centre and it begins above the floor. The visible mesh, material and actor ID
survive the bake.

```js
import { createDynamics, openDynamics, createProduction } from "@revinous/foundry";

const solved = await createDynamics(scene, {
  durationMs: 2000, stepMs: 20, substeps: 4, seed: 17,
  bodies: [{
    kind: "rigid", nodeId: "pearl", radius: .02,
    velocity: [.12, 0, .04], spin: [0, 0, 1.2], friction: .4, bounce: .5,
  }],
});

const saved = solved.save();
const reopened = await openDynamics(scene, saved, solved.digest);
const { scene: animated, losses } = reopened.bake("fall");
const project = await createProduction(animated);
const cut = project.start("fall", 24);
const frame = project.compile(cut).sample(23);
console.log(frame.pose, reopened.measurements, losses);
```

Store the expected digest with the project's trusted history. The checksum in the cache alone
can detect accidental corruption. It cannot authenticate a rewritten file. Opening rejects a
different source scene, including edits to materials or animation. The cache retains the seed,
inputs, sampled clip and measurements. The film contains the baked clip. To change a physical
parameter, edit a copy of `reopened.spec` and solve again from the original scene.

## Bodies and contact

- **Rigid** uses equal unit masses and spherical collision proxies. Impacts use swept contacts,
  restitution and Coulomb friction with angular response. Velocity is in m/s, spin in rad/s.
  The visible geometry can be detailed. The sphere controls contact, so match its radius and centre.
- **Particle** uses one node per particle. Nodes can share meshes. Set `jitter` to perturb each
  velocity component by a uniform amount in m/s. The unsigned 32-bit seed and node ID select each
  stream, so reordering a spray preserves its starting velocities. Particles interact with the floor
  and explicit colliders only. Provide the emitter's particle nodes at time zero.
- **Cloth** uses a triangle mesh with distance constraints along edges and weaker bending links.
  `pins` lists fixed vertex indices. `wind` is an acceleration vector in m/s². The radius controls
  vertex thickness. Optional `selfContact: true` separates nonadjacent vertices at each solver step.
  Edge crossings and collisions between faces are outside this approximation.
- **Hair** uses a guide ribbon with two vertices per row, edges down both sides and an edge
  connecting each pair. The first two vertices are fixed by default. Longitudinal bending links
  control curvature. Like cloth, it needs a unique mesh without a rest rotation.
- Give each body a distinct root mesh node with unit scale and zero pivot. A dynamic node cannot
  already have animation in the selected driver. Collider proxies also use distinct root nodes.
  Gravity defaults to `[0, -9.81, 0]` and the floor to `y = 0`. Use `colliders: [{nodeId: "prop",
  radius: .05}]` to introduce a stationary or moving spherical obstacle. To animate it, set
  `clip` to a non-looping scene clip of the same duration. Collider translation keys must be
  linear and lie on solver substeps. Kinematic obstacles influence the actors without receiving
  impulses. Cloth and hair interact with these obstacles and the floor. They do not exchange
  forces with dynamic rigid bodies.

## Sampling and diagnostics

One solver step lasts `stepMs / substeps` milliseconds. The duration must contain a whole number
of steps. Use short steps for fast motions. Solver and cache budgets reject excessive work before
large allocations, with additional limits on simultaneous contact solving. Reduce the number of
bodies, mesh density or interval if the request exceeds available work. Excessive angular advance,
initial overlap and unresolved penetration fail the solve.

Each actor reports contact count, maximum residual penetration in metres, maximum relative
tangential slip in m/s and maximum absolute edge stretch in metres. These describe sampled proxy
and vertex contacts. They do not establish visible mesh clearance between samples. Rigid motion
adds intermediate keys for impacts that are distinct at float32 time precision. Playback interpolates
the cached states. Review the reported bake losses, especially for fast rotations and deformations.
Rigid and particle motion use the ordinary translation and rotation track format. Keep the Foundry
project for cloth and hair deformation caches.

Run `npm run build` and `node --test test/dynamics.test.mjs` for contact, slide, gravity,
seeded replay, actor identity, GLB rigid playback and editable film cache checks.
