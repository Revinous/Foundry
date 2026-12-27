import type { Scene, Pose, Clip, Vec3 } from "../dist/index.js";

export interface ViewState {
  yaw: number;
  pitch: number;
  zoom: number;
  panX: number;
  panY: number;
  exposure: number;
  light: number;
  reflections: number;
  softness: number;
  selected: string | null;
  isolated: boolean;
  focus?: Vec3 | null;
}
export type Capture = { ok: false } | {
  ok: true;
  id: string;
  revision: string;
  clip: string | null;
  view: string;
  frame: number;
  matrix: number[];
  time: number;
  width: number;
  height: number;
  rgba: Uint8Array;
  mask: Uint8Array;
  visible: number;
};
export interface Viewport {
  replace(scene: Scene, revision: string, pose: Pose, options?: { preserve?: boolean }): Promise<boolean>;
  show(pose?: Pose, patch?: Partial<ViewState>): boolean;
  filmFrame(frame: import("../dist/index.js").FilmFrame, width: number, height: number): HTMLCanvasElement;
  inspectFrames(frames: readonly import("../dist/index.js").FilmFrame[], ids: readonly string[],
    view?: { yaw?: number; pitch?: number; zoom?: number; wireframe?: boolean }): HTMLCanvasElement[];
  surfaceHit(u: number, v: number): { id: string; point: [number,number,number]; unitsPerPixel: number } | null;
  pick(u: number, v: number): string | null;
  pan(dx: number, dy: number): boolean;
  focus(id?: string): boolean;
  reset(): boolean;
  capture(id: string, clip: string | null): Capture;
  still(options?: { width?: number; height?: number; samples?: number; background?: string }): HTMLCanvasElement;
  dispose(): void;
  readonly state: ViewState;
  readonly revision: string | undefined;
  readonly stats: Partial<Record<"frame" | "elapsed" | "calls" | "triangles" | "geometries" | "textures", number>>;
}
/** Pass the host's Three.js namespace. No Three.js import or renderer initialization on module load. */
export function createViewport(
  three: { WebGLRenderer: Function; OrthographicCamera: Function; PerspectiveCamera: Function; Mesh: Function },
  canvas: HTMLCanvasElement,
  options?: { onStatus?: (status: { error?: string; revision?: string; restored?: boolean }) => void },
): Viewport;
export function sampleMotion(scene: Scene, clip: Clip, sample: (ms: number) => Pose, divisions?: number): {
  samples: number;
  featured: null | { id: string; axis: "x" | "y" | "z"; travel: number; low: number; high: number };
  peak: null | { id: string; axis: "x" | "y" | "z"; travel: number; low: number; high: number };
};
export function compareMotion(a: Capture, b: Capture): { valid: true; changes: number } | { valid: false; reason: string };
