/** Deterministic fixed-step simulation for a scene in metres. Baking keeps every
 * solver sample so playback, seeking and rendering do not re-run the solver. */
import { compileSampler } from "./animation.js";
import { add, sub, mul, dot, cross, unit, edge, vector, finite, positive, count, reserve } from "./geometry-core.js";
import { canonicalJSON, check, identifier, record, sceneDigest, validateScene } from "./scene.js";
import type { Scene, Mesh, MeshSamples, Track, Clip, Vec3, Quat } from "./types.js";

interface Contact {
  nodeId: string;
  radius: number;
}
interface Moving extends Contact {
  velocity?: Vec3;
  /** Half width of uniform initial velocity noise in m/s per axis. */
  jitter?: number;
  bounce?: number;
  friction?: number;
}
type Solid = Moving & ({ kind:"rigid"; spin?: Vec3 } | { kind:"particle" });
type Sheet = Contact & {
  kind:"hair" | "cloth";
  pins?: readonly number[];
  wind?: Vec3;
  selfContact?: boolean;
};

export interface DynamicsSpec {
  durationMs: number;
  stepMs: number;
  substeps: number;
  seed: number;
  gravity?: Vec3;
  floor?: number;
  /** Optional non-looping source clip for moving spherical colliders and scenery. */
  clip?: string;
  bodies: readonly (Solid | Sheet)[];
  colliders?: readonly Contact[];
}
interface Measurement {
  nodeId: string;
  contacts: number;
  maxPenetrationM: number;
  maxSlipMps: number;
  maxStretchM: number;
}
interface Sphere extends Contact { p: Vec3; v: Vec3 }
interface Ball extends Sphere {
  q: Quat; w: Vec3;
  rigid: boolean;
  friction: number; bounce: number;
  times: number[]; positions: Vec3[];
  rotations: Quat[];
}

const zero: Vec3 = [0,0,0];
const len = (a: Vec3) => Math.hypot(...a);
const tangent = (v: Vec3, n: Vec3) => sub(v,mul(n,dot(v,n)));
const valid = (ok: unknown, reason: string) => check(ok, "dynamics", reason);

function advance(q: Quat, w: Vec3, dt: number): Quat {
  const rate = len(w);
  if (!rate) return q;
  valid(rate*dt < Math.PI,"angular aliasing, increase substeps");
  const half = rate*dt/2, c = Math.cos(half), u = mul(w,Math.sin(half)/rate);
  const v: Vec3 = [q[0],q[1],q[2]];
  const xyz = add(add(mul(u,q[3]),mul(v,c)),cross(u,v));
  const a = c*q[3] - dot(u,v), k = Math.hypot(...xyz,a);
  return [xyz[0]/k,xyz[1]/k,xyz[2]/k,a/k];
}

// First hit of a point against a sphere in the obstacle's frame. Reject a
// crossing even when both ends of a step are outside the obstacle.
function hit(relative: Vec3, velocity: Vec3, radius: number, end: number) {
  const b = dot(relative,velocity);
  if (b >= -1e-12) return;
  const c = dot(relative,relative)-radius*radius;
  const discr = b*b-dot(velocity,velocity)*c;
  if (discr <= 0) return;
  const time = Math.max(0,c/(-b+Math.sqrt(discr)));
  if (time <= end) return {time,n:unit(add(relative,mul(velocity,time)))};
}

function touch(a: Ball, b: Ball|undefined, speed: Vec3, n: Vec3,
               measure: Map<string, Measurement>) {
  // Unit masses. Friction includes the angular response of a solid sphere
  // about its centre (I = 2*r*r/5). Particles do not have angular momentum.
  const relative = sub(a.v,speed);
  const vn = dot(relative,n);
  const bounce = b ? Math.min(a.bounce,b.bounce) : a.bounce;
  const impulse = -vn*(vn < -0.05 ? 1+bounce : 1)/(b ? 2 : 1);
  const surface = sub(relative,cross(add(mul(a.w,a.radius),b ? mul(b.w,b.radius) : zero),n));
  const slip = tangent(surface,n);
  const divisor = 1 + Number(!!b) + (a.rigid ? 2.5 : 0) + (b?.rigid ? 2.5 : 0);
  const friction = b ? Math.min(a.friction,b.friction) : a.friction;
  const jt = mul(slip,-Math.min(1/divisor,friction*impulse/Math.max(len(slip),1e-12)));
  const change = add(mul(n,impulse),jt);
  a.v = add(a.v,change);
  if (b) b.v = sub(b.v,change);
  for (const body of b ? [a,b] : [a]) {
    if (body.rigid) body.w = sub(body.w,mul(cross(n,jt),2.5/body.radius));
    const m = measure.get(body.nodeId)!;
    m.contacts++;
    m.maxSlipMps = Math.max(m.maxSlipMps,len(add(slip,mul(jt,divisor))));
  }
}

function snapshot(a:Ball, timeMs:number) {
  if (a.times.at(-1)===timeMs) return;
  a.times.push(timeMs);
  a.positions.push(a.p);
  if (a.rigid) a.rotations.push(a.q);
}

function solids(balls: Ball[], obstacles: Sphere[], floor: number, gravity: Vec3,
                dt: number, measure: Map<string,Measurement>, start:number, end:number,
                charge:()=>void) {
  for (const a of balls) a.v = add(a.v,mul(gravity,dt));
  let left = dt;
  for (let pass=0; left>0; pass++) {
    valid(pass < 16 + balls.length*4,"contact solver did not converge");
    charge();
    let until = left, collide: (()=>void)|undefined;
    function impulse(a:Ball, b:Ball|undefined, velocity:Vec3, normal:Vec3) {
      // Store the exact bounce, including impacts inside a solver substep.
      const time = end - left*1000;
      if (time>start && time<end && Math.fround(time/1000)>Math.fround(start/1000)
          && Math.fround(time/1000)<Math.fround(end/1000)) {
        for (const body of b ? [a,b] : [a])
          if (Math.fround(time/1000)>Math.fround(body.times.at(-1)!/1000)) snapshot(body,time);
      }
      touch(a,b,velocity,normal,measure);
    }
    for (const [i,a] of balls.entries()) {
      if (a.v[1]<-1e-10) {
        const t = Math.max(0,(floor+a.radius-a.p[1])/a.v[1]);
        if (t <= until) {
          until = t;
          collide = () => impulse(a,undefined,zero,[0,1,0]);
        }
      }
      for (const shape of obstacles) {
        const loc = add(shape.p,mul(shape.v,dt-left));
        const impact = hit(sub(a.p,loc),sub(a.v,shape.v),a.radius+shape.radius,until);
        if (impact) {
          until = impact.time;
          collide = () => impulse(a,undefined,shape.v,impact.n);
        }
      }
      if (!a.rigid) continue;
      for (let j=0;j<i;j++) {
        const b=balls[j]!;
        if (!b.rigid) continue;
        const impact = hit(sub(a.p,b.p),sub(a.v,b.v),a.radius+b.radius,until);
        if (impact) {
          until = impact.time;
          collide = () => impulse(a,b,b.v,impact.n);
        }
      }
    }
    for (const body of balls) {
      body.p=add(body.p,mul(body.v,until));
      if (body.rigid) body.q=advance(body.q,body.w,until);
    }
    left-=until;
    collide?.();
  }
}

function separation(p:Vec3, r:number, floor:number, obstacles:Sphere[], dt:number, m:Measurement) {
  m.maxPenetrationM=Math.max(m.maxPenetrationM,floor+r-p[1]);
  for (const s of obstacles)
    m.maxPenetrationM=Math.max(m.maxPenetrationM,s.radius+r-len(sub(p,add(s.p,mul(s.v,dt)))));
  valid(m.maxPenetrationM<1e-7,"overlap at "+m.nodeId+" (check starting pose, pins or substeps)");
}

// Triangle-based cloth and ordered two-vertex guide ribbons. A ribbon's
// bending links follow the longitudinal strand rather than triangulation.
function sheet(mesh: Mesh, offset: Vec3, spec: Sheet, m: Measurement) {
  const points:Vec3[]=[];
  for (let i=0;i<mesh.positions.length;i+=3)
    points.push(add(offset,[mesh.positions[i]!,mesh.positions[i+1]!,mesh.positions[i+2]!]));
  const hair=spec.kind==="hair";
  const n=points.length;
  const pins=spec.pins ?? (hair ? [0,1] : []);
  const fixed=new Set(pins);
  valid(Array.isArray(pins) && pins.length<n && fixed.size===pins.length &&
    pins.every(i=>Number.isInteger(i) && i>=0 && i<n),"invalid pins");
  const velocity=points.map(()=>zero);
  const links:{i:number;j:number;k:number;rest:number}[]=[];
  const edges=new Map<string,number>();
  function link(i:number,j:number,k:number) {
    links.push({i,j,k,rest:positive(len(sub(points[i]!,points[j]!)))});
  }
  for (let f=0;f<mesh.indices.length;f+=3) {
    for (let a=0;a<3;a++) {
      const i=mesh.indices[f+a]!, j=mesh.indices[f+(a+1)%3]!, other=mesh.indices[f+(a+2)%3]!;
      const key=edge(i,j), adjacent=edges.get(key);
      if (adjacent===undefined) {
        link(i,j,1);
        edges.set(key,other);
      } else {
        valid(adjacent>=0,"non-manifold sheet");
        if (!hair) link(other,adjacent,0.045);
        edges.set(key,-1);
      }
    }
  }
  if (hair) {
    valid(n>=4 && n%2===0,"hair needs pairs of ribbon vertices");
    for (let i=0;i<n;i+=2) {
      valid(edges.has(edge(i,i+1)) && (!i || (edges.has(edge(i-2,i)) && edges.has(edge(i-1,i+1)))),
        "hair rows need connected ribbon edges");
      if (i>=4) { link(i-4,i,0.35);link(i-3,i+1,0.35); }
    }
  }
  const frames:number[][]=[];
  const radius=spec.radius;
  function capture(floor:number,obstacles: Sphere[],dt:number) {
    const row:number[]=[];
    for (const [i,point] of points.entries()) {
      separation(point,radius,floor,obstacles,dt,m);
      if (!frames.length || fixed.has(i)) row.push(...mesh.positions.slice(i*3,i*3+3));
      else row.push(...sub(point,offset));
      if (spec.selfContact) for (let j=0;j<i;j++) {
        if (!edges.has(edge(i,j))) {
          m.maxPenetrationM=Math.max(m.maxPenetrationM,2*radius-len(sub(point,points[j]!)));
          valid(m.maxPenetrationM<1e-7,"unresolved self-contact");
        }
      }
    }
    for (const {i,j,k,rest} of links)
      if (k===1) m.maxStretchM=Math.max(m.maxStretchM,Math.abs(len(sub(points[i]!,points[j]!))-rest));
    frames.push(row);
  }
  const wind=spec.wind ?? zero;
  vector(wind);
  function step(dt:number,gravity:Vec3,floor:number,obstacles: Sphere[]) {
    const before=points.slice();
    for (let i=0;i<n;i++) if (!fixed.has(i)) {
      velocity[i]=add(mul(velocity[i]!,Math.exp(-3*dt)),mul(add(gravity,wind),dt));
      points[i]=add(points[i]!,mul(velocity[i]!,dt));
    }
    function constrain(i:number,j:number,target:number,k:number) {
      const a=Number(!fixed.has(i)),b=Number(!fixed.has(j));
      if (!a&&!b) return;
      const d=sub(points[j]!,points[i]!), distance=len(d);
      if (distance<=1e-12) return;
      const correction=mul(d,k*(1-target/distance)/(a+b));
      if (a) points[i]=add(points[i]!,correction);
      if (b) points[j]=sub(points[j]!,correction);
    }
    for (let pass=0;pass<8;pass++) {
      for (const {i,j,k,rest} of links) constrain(i,j,rest,k);
      for (let i=0;i<n;i++) {
        if (spec.selfContact) for (let j=0;j<i;j++)
          if (!edges.has(edge(i,j)) && len(sub(points[i]!,points[j]!))<2*radius)
            constrain(i,j,2*radius,1);
        if (fixed.has(i)) continue;
        let p=points[i]!;
        const from=before[i]!;
        function slide(d:Vec3, normal:Vec3, fraction:number) {
          const free=mul(tangent(d,normal),0.9);
          if (pass===7) {
            m.contacts++;
            m.maxSlipMps=Math.max(m.maxSlipMps,len(free)/dt);
          }
          return add(mul(d,fraction),mul(free,1-fraction));
        }
        if (p[1]<floor+radius) {
          const d=sub(p,from),t=d[1]<0 ? Math.max(0,(floor+radius-from[1])/d[1]) : 0;
          const move = add(from,slide(d,[0,1,0],t));
          p=[move[0],floor+radius,move[2]];
        }
        for (const s of obstacles) {
          const shift=mul(s.v,dt), d=sub(sub(p,from),shift);
          const impact=hit(sub(from,s.p),d,radius+s.radius,1);
          if (impact) p=add(add(from,shift),slide(d,impact.n,impact.time));
        }
        points[i]=p;
      }
    }
    for (let i=0;i<n;i++) velocity[i]=mul(sub(points[i]!,before[i]!),1/dt);
    capture(floor,obstacles,dt);
  }
  return {capture,step,frames,work:links.length+(spec.selfContact?n*n:0)};
}


function initialVelocity(spec:Solid,seed:number) {
  const velocity=spec.velocity ?? zero;
  vector(velocity);
  const jitter=finite(spec.jitter ?? 0);
  valid(jitter>=0,"negative velocity spread");
  // Named streams keep the same particle when unrelated emitters are added.
  let s=seed;
  for (const c of spec.nodeId) s=Math.imul(s^c.charCodeAt(0),16777619);
  function noise() {
    s=(Math.imul(1664525,s)+1013904223)>>>0;
    return jitter*(2*s/2**32-1);
  }
  return add(velocity,[noise(),noise(),noise()]);
}

function setup(scene:Scene,spec:DynamicsSpec) {
  record(spec,"dynamics",["durationMs","stepMs","substeps","seed","bodies"],["clip","floor","gravity","colliders"]);
  const {durationMs,seed,bodies,colliders=[]}=spec;
  const gravity=spec.gravity ?? [0,-9.81,0];
  vector(gravity);
  const floor=finite(spec.floor ?? 0);
  const exact=positive(durationMs)/positive(spec.stepMs)*count(spec.substeps);
  const steps=count(Math.round(exact));
  reserve(steps,100000);
  valid(Math.abs(exact-steps)<1e-7 && durationMs/steps>=1e-6,"unaligned or tiny substeps");
  valid(Number.isInteger(seed) && seed>=0 && seed<=0xffffffff,"seed must be a uint32");
  valid(Array.isArray(bodies)&&bodies.length&&Array.isArray(colliders),"invalid bodies");
  const base=scene.clips.find(c=>c.id===spec.clip);
  valid(spec.clip===undefined || (base && !base.loop && base.durationMs===durationMs),
    "source must be a non-looping clip of the same duration");
  const index=new Map(scene.nodes.map((node,i)=>[node.id,i]));
  const meshes=new Map(scene.meshes.map(m=>[m.id,m]));
  reserve((steps+1)*spec.bodies.length,1000000);
  const meshRefs=new Map<string, number>();
  for (const {meshId} of scene.nodes)
    if (meshId) meshRefs.set(meshId,(meshRefs.get(meshId) ?? 0)+1);
  const ids = new Set<string>();
  const balls:Ball[]=[], cloth=new Map<string,ReturnType<typeof sheet>>();
  const measure=new Map<string,Measurement>();
  let work=0, coordinates=0;
  function bind(contact:Contact) {
    const id=identifier(contact.nodeId,"body.nodeId");
    positive(contact.radius);
    const node=scene.nodes[index.get(id)!];
    check(node && !ids.has(id) && node.parentId===null && node.meshId,id,"expected unique root mesh node");
    ids.add(id);
    valid(!node.transform.pivot.some(Boolean)&&node.transform.scale.every(n=>n===1),
      "dynamics requires unit scale and zero pivot");
    return node;
  }
  for (const collider of colliders) {
    record(collider,"collider",["nodeId","radius"]);
    bind(collider);
  }
  const colliderIds=new Set(ids);
  for (const track of base?.tracks ?? []) {
    if(!colliderIds.has(track.nodeId)) continue;
    valid(track.channel==="translation" && track.interpolation==="linear" &&
      track.keys.every(k=>Math.abs(k.timeMs*steps/durationMs-Math.round(k.timeMs*steps/durationMs))<1e-8),
      "moving sphere translations need linear keys aligned with substeps");
  }
  for (const body of spec.bodies) {
    const node=bind(body);
    const {id,transform:t}=node;
    const m={nodeId:id,contacts:0,maxPenetrationM:0,maxStretchM:0,maxSlipMps:0};
    measure.set(id,m);
    valid(!base?.tracks.some(track=>track.nodeId===id) &&
      !base?.meshSamples?.some(s=>s.meshId===node.meshId),"body already animated");
    if (body.kind==="rigid"||body.kind==="particle") {
      const rigid=body.kind==="rigid";
      record(body,id,["nodeId","kind","radius"],["velocity","jitter","bounce","friction",...(rigid?["spin"]:[])]);
      const w=body.kind==="rigid" && body.spin!==undefined ? body.spin : zero;
      vector(w);
      const friction=finite(body.friction ?? 0.2), bounce=finite(body.bounce ?? 0.35);
      valid(friction>=0 && bounce>=0 && bounce<=1,"invalid friction or restitution");
      balls.push({nodeId:id,radius:body.radius,p:t.translation,q:t.rotation,
        v:initialVelocity(body,seed),w,friction,bounce,rigid,times:[],positions:[],rotations:[]});
      coordinates+=rigid ? 7 : 3;
    } else {
      valid(body.kind==="hair" || body.kind==="cloth","unsupported body");
      record(body,id,["nodeId","kind","radius"],["pins","wind","selfContact"]);
      valid(body.selfContact===undefined || typeof body.selfContact==="boolean","invalid self-contact flag");
      valid(t.rotation[3]===1 && !t.rotation.slice(0,3).some(Boolean) &&
        meshRefs.get(node.meshId!)===1,
        "sheet needs an unshared unrotated mesh");
      const mesh=meshes.get(node.meshId!)!;
      coordinates+=mesh.positions.length;
      reserve(coordinates*(steps+1),4000000);
      reserve(mesh.indices.length*steps,12000000);
      const solver=sheet(mesh,t.translation,body,m);
      cloth.set(mesh.id,solver);
      work+=solver.work;
    }
  }
  const rigid=balls.filter(a=>a.rigid);
  reserve(coordinates*(steps+1),4000000);
  reserve((work + (1+colliders.length)*(coordinates+rigid.length**2) +
    (colliders.length ? scene.nodes.length : 0))*steps,12000000);
  return {floor,steps,gravity,colliders,index,measure,cloth,base,balls,rigid};
}

interface Frames {
  clip:Clip;
  measurements: Measurement[];
}
function simulate(scene:Scene,spec:DynamicsSpec):Frames {
  const {durationMs}=spec;
  const {floor,steps,gravity,colliders,index,measure,cloth,base,balls,rigid}=setup(scene,spec);
  // Sampling a driver must not expand unrelated deformation caches at every substep.
  const driver=compileSampler({...scene,clips:base ? [{
    id:base.id,tracks:base.tracks.filter(t=>colliders.some(c=>c.nodeId===t.nodeId)),durationMs,loop:false
  }] : []},base?.id??null);
  const passCost = balls.length*(1+colliders.length+rigid.length);
  let total=0;
  function charge() { reserve(total+=passCost,24000000); }
  const timesMs=Array.from({length:steps+1},(_,i)=>i===steps ? durationMs : i*durationMs/steps);
  const dt=durationMs/steps/1000;
  function positions(t:number) {
    if (!colliders.length) return [];
    const pose=driver(t);
    return colliders.map(c=>pose.nodes[index.get(c.nodeId)!]!.local.translation);
  }
  let prev=positions(0);
  for (const [i,t] of timesMs.entries()) {
    const next=positions(t);
    const obstacles:Sphere[]=colliders.map((c,j)=>({...c,p:prev[j]!,v:mul(sub(next[j]!,prev[j]!),1/dt)}));
    if (i && balls.length) solids(balls,obstacles,floor,gravity,dt,measure,timesMs[i-1]!,t,charge);
    for (const solver of cloth.values()) {
      if (i) solver.step(dt,gravity,floor,obstacles);
      else solver.capture(floor,obstacles,0);
    }
    for (const a of balls) {
      const m=measure.get(a.nodeId)!;
      separation(a.p,a.radius,floor,obstacles,dt,m);
      if (a.rigid) for (const b of rigid) if (a!==b)
        m.maxPenetrationM=Math.max(m.maxPenetrationM,a.radius+b.radius-len(sub(a.p,b.p)));
      valid(m.maxPenetrationM<1e-7,"intersecting rigid bodies");
      snapshot(a,t);
    }
    prev=next;
  }
  const tracks:Track[]=[...(base?.tracks??[])];
  for (const {nodeId,times,positions,rotations,rigid} of balls) {
    tracks.push({nodeId,channel:"translation",interpolation:"linear",
      keys:times.map((timeMs,i)=>({timeMs,value:positions[i]!}))});
    if (rigid) tracks.push({nodeId,channel:"rotation",interpolation:"linear",
      keys:times.map((timeMs,i)=>({timeMs,value:rotations[i]!}))});
  }
  const meshSamples:MeshSamples[]=[...(base?.meshSamples??[])];
  for (const [meshId,solver] of cloth)
    meshSamples.push({meshId,timesMs,positions:solver.frames});
  const clip={id:"dynamics",durationMs,loop:false,tracks,...(meshSamples.length?{meshSamples}:{})};
  return {clip,measurements:[...measure.values()]};
}

interface Saved {
  format:"foundry-dynamics-1";
  source:string;
  spec:DynamicsSpec;
  frames:Frames;
}
async function hash(value:unknown) {
  const bytes=new TextEncoder().encode(canonicalJSON(value));
  const result=await crypto.subtle.digest("SHA-256",bytes);
  return [...new Uint8Array(result)].map(n=>n.toString(16).padStart(2,"0")).join("");
}

async function playback(scene:Scene,cache:Saved) {
  const {clip,measurements}=cache.frames;
  const sample=compileSampler({...scene,clips:[clip]},clip.id);
  const ids = cache.spec.bodies.map(b=>b.nodeId);
  valid(measurements.length===ids.length && measurements.every((m,i)=>
    m.nodeId===ids[i] && [m.contacts,m.maxPenetrationM,m.maxSlipMps,m.maxStretchM].every(x=>Number.isFinite(x)&&x>=0)),
    "invalid measurement binding");
  const digest=await hash(cache);
  return Object.freeze({
    digest,source:cache.source,sample,
    get measurements() {return structuredClone(measurements);},
    get spec() {return structuredClone(cache.spec);},
    save:()=>canonicalJSON({cache,digest}),
    bake(clipId:string) {
      const baked=structuredClone({...clip,id:identifier(clipId,"clipId")});
      const losses=["Positions and orientations interpolate between substeps. Impacts closer than float32 key precision can be smoothed.",
        "The baked clip omits solver settings, velocities and contact history. Keep the simulation cache."];
      if (clip.meshSamples) losses.push("Vertex caches require Foundry playback or a compatible mesh-cache format.");
      if (scene.clips.find(c=>c.id===cache.spec.clip)?.motion)
        losses.push("The driver is sampled as keyframes. Original joint controls remain on the source clip.");
      return {scene:validateScene(structuredClone({...scene,clips:[...scene.clips,baked]})),losses};
    },
  });
}

export async function createDynamics(input:Scene, settings:DynamicsSpec) {
  const scene=structuredClone(validateScene(input));
  const spec=structuredClone(settings);
  const frames=simulate(scene,spec);
  return playback(scene,{format:"foundry-dynamics-1",source:await sceneDigest(scene),spec,frames});
}

/** The optional digest comes from the host's trusted record. The embedded
 * checksum alone detects accidental changes, not a rewritten cache. */
export async function openDynamics(input:Scene, text:string, expected?:string) {
  const scene=structuredClone(validateScene(input));
  const saved=JSON.parse(text) as {cache:Saved;digest:string};
  const {cache,digest}=saved;
  valid(cache.format==="foundry-dynamics-1" && cache.source===await sceneDigest(scene),
    "stale simulation source");
  valid((expected===undefined || expected===digest) && await hash(cache)===digest,
    "wrong cache or altered frames");
  setup(scene,cache.spec);
  valid(cache.frames.clip.durationMs===cache.spec.durationMs,"wrong cache duration");
  return playback(scene,cache);
}
