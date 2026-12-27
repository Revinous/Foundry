/** Metres, right-handed, Y up. Quaternion components are x, y, z, w. */
export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];

export interface Transform {
  readonly translation: Vec3;
  readonly rotation: Quat;
  readonly scale: Vec3;
  readonly pivot: Vec3;
}

export interface Material {
  readonly id: string;
  readonly name?: string;
  /** Linear RGB. */
  readonly baseColor: Vec3;
  readonly opacity?: number;
  readonly emission?: Vec3;
  readonly emissionStrength?: number;
  readonly clearcoat?: number;
  readonly clearcoatRoughness?: number;
  readonly anisotropy?: number;
  readonly transmission?: number;
  readonly baseColorPng?: readonly number[];
  readonly metallic: number;
  readonly roughness: number;
}

export interface Mesh {
  readonly id: string;
  readonly name?: string;
  readonly positions: readonly number[];
  readonly indices: readonly number[];
  readonly normals?: readonly number[];
  readonly uv?: readonly number[];
}

export interface SceneNode {
  readonly id: string;
  readonly name?: string;
  readonly parentId: string | null;
  readonly transform: Transform;
  readonly meshId?: string;
  readonly materialId?: string;
}

interface Channel<C, V> {
  readonly nodeId: string;
  readonly channel: C;
  readonly interpolation: "linear" | "step";
  readonly keys: readonly { readonly timeMs: number; readonly value: V }[];
}

export type Track = Channel<"translation", Vec3> | Channel<"scale", Vec3> | Channel<"rotation", Quat>
  | (Channel<"visibility", boolean> & { readonly interpolation: "step" });

export interface Joint {
  readonly id: string;
  readonly nodeId: string;
  readonly kind: "hinge" | "slider" | "rotor";
  /** Unit axis in the parent frame. Hinge angles in radians, slider offsets in metres. */
  readonly axis: Vec3;
  readonly min: number;
  readonly max: number;
  readonly easing: "linear" | "smoothstep" | "smootherstep";
  readonly keys: readonly { readonly timeMs: number; readonly value: number }[];
}

export interface Motion {
  readonly version: 1;
  readonly driver: "timeline" | "event";
  readonly fixed: readonly string[];
  readonly joints: readonly Joint[];
}

export interface MeshSamples {
  readonly meshId: string;
  readonly timesMs: readonly number[];
  readonly positions: readonly (readonly number[])[];
}

export interface Clip {
  readonly meshSamples?: readonly MeshSamples[];
  readonly motion?: Motion;
  readonly id: string;
  readonly name?: string;
  readonly durationMs: number;
  readonly loop: boolean;
  readonly tracks: readonly Track[];
}

export interface Scene {
  readonly version: 1;
  readonly units: "m";
  readonly up: "Y";
  readonly nodes: readonly SceneNode[];
  readonly meshes: readonly Mesh[];
  readonly materials: readonly Material[];
  readonly clips: readonly Clip[];
}
