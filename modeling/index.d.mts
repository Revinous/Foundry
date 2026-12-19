import type { Archive, Scene } from "../dist/index.js";

export type Binding =
  | { capability: "create"; base: null; target: null }
  | { capability: "resize" | "revise"; base: string; target: string };
export type Asset = Binding & { source: Uint8Array };
export type Request = Binding & { asset: string; operation: string };
export interface Adapter {
  name: string;
  version: string;
  capabilities: readonly Binding["capability"][];
  evaluate(bytes: Uint8Array, input: {
    scene: Scene | null; target: string | null; capability: Binding["capability"]; signal?: AbortSignal;
  }): Promise<{ scene: Scene; usage?: unknown }>;
}
export type Receipt = Request & {
  contract: "foundry-model-1";
  engine: string;
  version: string;
  sourceHash: string;
  manifest: Archive["manifest"];
  wallMs: number;
  usage: unknown;
  outputs: 1;
  materials: number;
  components: number;
  preserved: string[] | null;
  channels: [string, string, string, number][];
};
export type Result = { receipt: Receipt; scene: Scene; glb: Uint8Array };
export function createModeler(options: {
  directory: string;
  adapter: Adapter;
  assets: Iterable<readonly [string, Asset]>;
  enabled?: readonly Binding["capability"][];
  onActivity?: (event: { operation: string; kind: "start" | "finish"; atMs: number }) => void;
}): {
  run(request: Request, current?: Scene | null, options?: { signal?: AbortSignal }): Promise<Result & { replayed: boolean }>;
};
export function reopenModel(directory: string, operation: string): Promise<Result & {
  original: Uint8Array; source: Archive["manifest"]["source"];
}>;
export function geometryAdapter(options?: import("../dist/geometry.js").GeometryBudget): Adapter;
export function sceneAdapter(): Adapter;
export const mmcadVersion: Readonly<{ version: string; commit: string; sha256: string; cargoLock: string }>;
export function mmcadAdapter(bytes: Uint8Array, limits?: {
  timeoutMs?: number; memoryMiB?: number; sourceBytes?: number; outputBytes?: number;
}): Adapter;
