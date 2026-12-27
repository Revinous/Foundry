import type { Pose } from "./animation.js";
import { check, validateScene } from "./scene.js";
import type { Mesh, Scene, Vec3 } from "./types.js";

type Timeline = { frames: number; sample(frame: number): { pose: Pose } };
type Group = { a: readonly string[]; b: readonly string[] };

interface Contact {
  a: string;
  b: string;
  first: number;
  last: number;
  count: number;
  point: number[];
}

// Floating-point tolerance relative to world coordinates, not an artistic margin.
const tolerance = 64 * Number.EPSILON;
function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: Vec3, b: Vec3) {
  return a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
}

function normal(a: Vec3, b: Vec3): Vec3 {
  const x = a[1]*b[2] - a[2]*b[1];
  const y = a[2]*b[0] - a[0]*b[2];
  const z = a[0]*b[1] - a[1]*b[0];
  const len = Math.hypot(x, y, z);
  check(Number.isFinite(len) && len > 0, "clearance", "unresolved degenerate face");
  return [x/len, y/len, z/len];
}

type Face = [Vec3, Vec3, Vec3];

// Clip each edge to the opposing triangle's plane and three inside half-spaces.
// Keeping a parameter interval also handles edges lying in the plane, including
// fully nested faces and coplanar edge crossings without a vertex inside.
function edgesAgainstFace(edges: Face, face: Face, epsilon: number) {
  const n = normal(subtract(face[1], face[0]), subtract(face[2], face[0]));
  const distances = edges.map(p => dot(n, subtract(p, face[0])));
  if (distances.every(d => d > epsilon) || distances.every(d => d < -epsilon)) return;
  const inside = face.map((p, i) => normal(n, subtract(face[(i+1)%3]!, p)));
  for (let i = 0; i < 3; ++i) {
    const j = (i+1)%3;
    const start = edges[i]!, end = edges[j]!;
    const a = distances[i]!, b = distances[j]!;
    let lo = 0, hi = 1;
    if (Math.abs(a) > epsilon || Math.abs(b) > epsilon) {
      if ((a > epsilon && b > epsilon) || (a < -epsilon && b < -epsilon)) continue;
      lo = hi = Math.max(0, Math.min(1, a/(a-b)));
    }
    for (let k = 0; k < 3; ++k) {
      const u = dot(inside[k]!, subtract(start, face[k]!));
      const v = dot(inside[k]!, subtract(end, face[k]!));
      if (u < -epsilon && v < -epsilon) { lo = 1; hi = 0; break; }
      if (u < -epsilon) lo = Math.max(lo, (u+epsilon)/(u-v));
      if (v < -epsilon) hi = Math.min(hi, (u+epsilon)/(u-v));
    }
    if (lo <= hi) {
      const t = 0.5*(lo+hi);
      return start.map((v, k) => v + t * (end[k]! - v));
    }
  }
}

interface Bounds {
  x: number; y: number; z: number;
  X: number; Y: number; Z: number;
  epsilon: number;
}

function disjoint(a: Bounds, b: Bounds, e: number) {
  return a.x > b.X+e || a.X+e < b.x || a.y > b.Y+e || a.Y+e < b.y || a.z > b.Z+e || a.Z+e < b.z;
}

interface Surface {
  id: string;
  index: number;
  mesh: Mesh;
  world: Float64Array;
  root: Branch;
}

// Split and cache only the branches that survive the broad phase. Partition
// by triangle identity once. Refit bounds on demand with each new pose.
class Branch {
  private children?: [Branch, Branch];
  private box!: Bounds;
  private frame = -1;

  constructor(readonly faces: number[]) {}

  bounds(s: Surface, frame: number, work: Work) {
    if (this.frame === frame) return this.box;
    work.charge(this.faces.length);
    this.frame = frame;
    const p = s.world, idx = s.mesh.indices;
    let x = Infinity, y = Infinity, z = Infinity, X = -Infinity, Y = -Infinity, Z = -Infinity;
    for (const f of this.faces) for (let k = f; k < f+3; k++) {
      const i = 3*idx[k]!;
      x = Math.min(x,p[i]!); X = Math.max(X,p[i]!);
      y = Math.min(y,p[i+1]!); Y = Math.max(Y,p[i+1]!);
      z = Math.min(z,p[i+2]!); Z = Math.max(Z,p[i+2]!);
    }
    const epsilon = tolerance*Math.max(1,-x,-y,-z,X,Y,Z);
    this.box = {x,y,z,X,Y,Z,epsilon};
    return this.box;
  }

  split(s: Surface) {
    if (this.children) return this.children;
    const {x,y,z,X,Y,Z} = this.box;
    const axis = X-x >= Math.max(Y-y,Z-z) ? 0 : Y-y >= Z-z ? 1 : 2;
    const idx = s.mesh.indices;
    const at = (k: number) => s.world[3*idx[k]!+axis]!;
    const center = (f: number) => at(f) + at(f+1) + at(f+2);
    this.faces.sort((a,b) => center(a) - center(b));
    const mid = this.faces.length >> 1;
    this.children = [new Branch(this.faces.slice(0,mid)), new Branch(this.faces.slice(mid))];
    return this.children;
  }
}

function face(s: Surface, f: number): Face {
  function point(k: number): Vec3 {
    const i = 3*s.mesh.indices[k]!;
    return [s.world[i]!,s.world[i+1]!,s.world[i+2]!];
  }
  return [point(f), point(f+1), point(f+2)];
}

function contact(a: Surface, b: Surface, left: Branch, right: Branch, frame: number, work: Work): number[] | undefined {
  work.charge(1);
  const l = left.bounds(a,frame,work), r = right.bounds(b,frame,work);
  const e = Math.max(l.epsilon, r.epsilon);
  if (disjoint(l,r,e)) return;
  if (left.faces.length > 3 && left.faces.length >= right.faces.length) {
    const [x,y] = left.split(a);
    return contact(a,b,x,right,frame,work) ?? contact(a,b,y,right,frame,work);
  }
  if (right.faces.length > 3) {
    const [x,y] = right.split(b);
    return contact(a,b,left,x,frame,work) ?? contact(a,b,left,y,frame,work);
  }
  for (const i of left.faces) for (const j of right.faces) {
    work.charge(64);
    const p = face(a,i), q = face(b,j);
    const hit = edgesAgainstFace(p,q,e) ?? edgesAgainstFace(q,p,e);
    if (hit) return hit;
  }
}

// Guard storage before allocation and charge actual refit/triangle traversal.
// Exceeding any bound aborts the complete inspection, never returns partial proof.
class Work {
  private remaining = 500_000_000;
  charge(cost: number) {
    this.remaining -= cost;
    check(this.remaining >= 0, "clearance", "inspection work exceeded");
  }
}

function transform(s: Surface, pose: Pose, deformed: Map<string,readonly number[]>) {
  const node = pose.nodes[s.index];
  check(node?.id === s.id, "clearance", "mismatched pose");
  const m = node.worldMatrix, w = s.world;
  const p = deformed.get(s.mesh.id) ?? s.mesh.positions;
  check(p.length === w.length, "clearance", "invalid deformation");
  for (let i=0;i<p.length;i+=3) {
    const x = p[i]!, y = p[i+1]!, z = p[i+2]!;
    w[i]   = x*m[0]!+y*m[4]!+z*m[8]!+m[12]!;
    w[i+1] = x*m[1]!+y*m[5]!+z*m[9]!+m[13]!;
    w[i+2] = x*m[2]!+y*m[6]!+z*m[10]!+m[14]!;
    check(Math.max(Math.abs(w[i]!),Math.abs(w[i+1]!),Math.abs(w[i+2]!)) < 1e70,
      "clearance","nonfinite or unsupported world coordinate");
  }
}

/**
 * Inspect scoped pairs of triangle surfaces on every integer frame of a film
 * compiled from this exact scene. Includes hidden nodes. Reports one witness
 * on the first touching frame and counts distinct touching frames per pair.
 * Does not certify containment, sub-frame sweeps or a minimum separation.
 */
export function inspectClearance(scene: Scene, timeline: Timeline, groups: readonly Group[]) {
  validateScene(scene);
  const frames = timeline.frames;
  check(Number.isSafeInteger(frames) && frames > 0 && frames <= 100_000, "clearance", "invalid frame budget");
  check(Array.isArray(groups) && groups.length > 0, "clearance", "expected pair groups");
  const work = new Work();
  const nodes = new Map(scene.nodes.map((n,i)=>[n.id,i]));
  const meshes = new Map(scene.meshes.map(m=>[m.id,m]));
  const parts = new Map<string,Surface>();
  let size = 0;
  function part(id: string) {
    const existing = parts.get(id);
    if (existing) return existing;
    const index = nodes.get(id);
    const mesh = meshes.get(scene.nodes[index ?? -1]?.meshId ?? "");
    check(mesh && index !== undefined, "clearance", "missing mesh node " + id);
    const count = mesh.indices.length/3;
    size += count + mesh.positions.length/3;
    check(size <= 2_000_000, "clearance", "inspection storage exceeded");
    const root = new Branch(Array.from({length:count}, (_,i) => i*3));
    const surface = {id,index,mesh,world:new Float64Array(mesh.positions.length),root};
    parts.set(id,surface);
    return surface;
  }
  const pairs = new Map<string,[Surface,Surface]>();
  let requested = 0;
  for (const {a,b} of groups) {
    check(Array.isArray(a) && Array.isArray(b) && a.length && b.length, "clearance", "expected two nonempty sides");
    requested += a.length*b.length;
    check(requested <= 100_000, "clearance", "inspection pair budget exceeded");
    check(new Set(a).size===a.length && new Set(b).size===b.length, "clearance", "duplicate node");
    for (const u of a) for (const v of b) {
      check(u !== v, "clearance", "self pair");
      const key = u < v ? u + "/" + v : v + "/" + u;
      if (!pairs.has(key)) pairs.set(key,[part(u),part(v)]);
    }
  }
  const contacts = new Map<string, Contact>();
  for (let frame=0;frame<frames;frame++) {
    work.charge(size + scene.nodes.length);
    const {pose} = timeline.sample(frame);
    const deformed = new Map(pose.meshSamples?.map(row=>[row.meshId,row.positions]));
    for (const s of parts.values()) transform(s,pose,deformed);
    for (const [key,[a,b]] of pairs) {
      const point = contact(a,b,a.root,b.root,frame,work);
      if (!point) continue;
      const prior = contacts.get(key);
      if (prior) { prior.last = frame; prior.count++; }
      else contacts.set(key,{a:a.id,b:b.id,first:frame,last:frame,count:1,point});
    }
  }
  return {frames, contacts:[...contacts.values()]};
}
