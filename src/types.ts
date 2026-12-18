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

export type Track = Channel<"translation", Vec3> | Channel<"scale", Vec3> | Channel<"rotation", Quat>;

export interface Clip {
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
