import { MEMORY_BACKEND, type StorageBackendInfo } from "../../core/storage";
import type { RlcParams } from "./rlc";

/** A saved experiment: the inputs only; results are recomputed deterministically. */
export interface PhysicsExperiment {
  id: string;
  name: string;
  kind: "series-rlc-step";
  engineVersion: 1;
  params: RlcParams;
  savedAt: string;
}

export interface PhysicsStore {
  readonly backend: StorageBackendInfo;
  saveExperiment(e: PhysicsExperiment): Promise<void>;
  listExperiments(): Promise<PhysicsExperiment[]>;
  deleteExperiment(id: string): Promise<void>;
}

export class MemoryPhysicsStore implements PhysicsStore {
  readonly backend = MEMORY_BACKEND;
  private items = new Map<string, PhysicsExperiment>();
  async saveExperiment(e: PhysicsExperiment) {
    this.items.set(e.id, structuredClone(e));
  }
  async listExperiments() {
    return [...this.items.values()].sort((a, b) => b.savedAt.localeCompare(a.savedAt)).map((e) => structuredClone(e));
  }
  async deleteExperiment(id: string) {
    this.items.delete(id);
  }
}
