import type { Scene, Transaction, Vec3 } from "../dist/index.js";
export function balance(): Scene;
export function finishEdit(scene: Scene, base: string, color: Vec3): Transaction;
