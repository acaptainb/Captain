import { MEMORY_BACKEND, type StorageBackendInfo } from "../../core/storage";
import type { Circuit } from "./simulator";

/** A saved circuit experiment (doc 03 §07: "save the experiment locally"). */
export interface Experiment {
  id: string;
  name: string;
  circuit: Circuit;
  shots: number;
  /** Seed of the last measurement run, so its counts can be reproduced exactly. */
  seed: number | null;
  savedAt: string;
}

export interface QuantumStore {
  readonly backend: StorageBackendInfo;
  saveExperiment(e: Experiment): Promise<void>;
  listExperiments(): Promise<Experiment[]>;
  deleteExperiment(id: string): Promise<void>;
}

export class MemoryQuantumStore implements QuantumStore {
  readonly backend = MEMORY_BACKEND;
  private items = new Map<string, Experiment>();
  async saveExperiment(e: Experiment) {
    this.items.set(e.id, structuredClone(e));
  }
  async listExperiments() {
    return [...this.items.values()].sort((a, b) => b.savedAt.localeCompare(a.savedAt)).map((e) => structuredClone(e));
  }
  async deleteExperiment(id: string) {
    this.items.delete(id);
  }
}
