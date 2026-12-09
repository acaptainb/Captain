import { MEMORY_BACKEND, type StorageBackendInfo } from "../../core/storage";
import type { DrillSessionRecord } from "./engine";

/**
 * Persistence port for drill sessions. The SQLite implementation (behind a
 * Tauri command) will implement this same interface; the view does not change.
 */
export interface DrillHistoryStore {
  readonly backend: StorageBackendInfo;
  /** Insert or replace by record.id (idempotent). */
  save(record: DrillSessionRecord): Promise<void>;
  /** Newest first. */
  list(options?: { limit?: number }): Promise<DrillSessionRecord[]>;
}

export class MemoryDrillHistoryStore implements DrillHistoryStore {
  readonly backend = MEMORY_BACKEND;
  private readonly records = new Map<string, DrillSessionRecord>();

  async save(record: DrillSessionRecord): Promise<void> {
    // Clone so later mutation by the caller cannot alter stored history.
    this.records.set(record.id, structuredClone(record));
  }

  async list(options: { limit?: number } = {}): Promise<DrillSessionRecord[]> {
    const all = [...this.records.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    const limited = options.limit === undefined ? all : all.slice(0, Math.max(0, options.limit));
    return limited.map((r) => structuredClone(r));
  }
}
