import { MEMORY_BACKEND, type StorageBackendInfo } from "../../core/storage";
import type { NBackScore, NBackSettings } from "./nback";
import type { StroopScore, StroopSettings } from "./stroop";

/** One played session. Each game keeps its own measures; there is no combined score (doc 03 §08). */
export type CognitiveSession =
  | { id: string; game: "nback"; settings: NBackSettings; seed: number; startedAt: string; score: NBackScore }
  | { id: string; game: "stroop"; settings: StroopSettings; seed: number; startedAt: string; score: StroopScore };

export interface CognitiveStore {
  readonly backend: StorageBackendInfo;
  /** Upsert by id (finishing a session twice is harmless). */
  saveSession(s: CognitiveSession): Promise<void>;
  /** Oldest first. */
  listSessions(): Promise<CognitiveSession[]>;
}

export class MemoryCognitiveStore implements CognitiveStore {
  readonly backend = MEMORY_BACKEND;
  private items = new Map<string, CognitiveSession>();
  async saveSession(s: CognitiveSession) {
    this.items.set(s.id, structuredClone(s));
  }
  async listSessions() {
    return [...this.items.values()].sort((a, b) => a.startedAt.localeCompare(b.startedAt)).map((s) => structuredClone(s));
  }
}
