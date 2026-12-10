import { type Invoke, RecordCollection } from "../../core/records";
import { MEMORY_BACKEND, SQLITE_BACKEND, type StorageBackendInfo } from "../../core/storage";
import type { MindscapeThread } from "./mindscape";

export interface MindscapeStore {
  readonly backend: StorageBackendInfo;
  saveThread(thread: MindscapeThread): Promise<void>;
  listThreads(): Promise<MindscapeThread[]>;
  deleteThread(id: string): Promise<void>;
}

const clone = <T>(v: T): T => structuredClone(v);

export class MemoryMindscapeStore implements MindscapeStore {
  readonly backend = MEMORY_BACKEND;
  private readonly threads = new Map<string, MindscapeThread>();

  async saveThread(thread: MindscapeThread): Promise<void> {
    this.threads.set(thread.id, clone(thread));
  }

  async listThreads(): Promise<MindscapeThread[]> {
    return [...this.threads.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(clone);
  }

  async deleteThread(id: string): Promise<void> {
    this.threads.delete(id);
  }
}

/**
 * Persists MINDSCAPE threads strictly inside SQLCipher (`mindscape-threads`).
 * Never provides a SearchSource, keeping threads excluded from FTS5 & Research Assistant.
 */
export class SqliteMindscapeStore implements MindscapeStore {
  readonly backend = SQLITE_BACKEND;
  private readonly c: RecordCollection<MindscapeThread>;

  constructor(invoke?: Invoke) {
    this.c = new RecordCollection("mindscape-threads", invoke);
  }

  saveThread(thread: MindscapeThread): Promise<void> {
    return this.c.put(thread.id, thread.updatedAt, thread);
  }

  listThreads(): Promise<MindscapeThread[]> {
    return this.c.list({ descending: true });
  }

  async deleteThread(id: string): Promise<void> {
    await this.c.delete(id);
  }
}
