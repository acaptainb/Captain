import { MEMORY_BACKEND, SQLITE_BACKEND, type StorageBackendInfo } from "../../core/storage";
import { type Invoke, RecordCollection } from "../../core/records";
import type { RecallItem } from "./recall";

/** Storage port for the shared review queue (D-020 pattern). */
export interface RecallStore {
  readonly backend: StorageBackendInfo;
  /** Upsert by id. */
  save(item: RecallItem): Promise<void>;
  /** Adds only items whose id is not stored yet; returns how many were new. */
  addIfMissing(items: readonly RecallItem[]): Promise<number>;
  get(id: string): Promise<RecallItem | null>;
  /** All items, oldest first. */
  list(): Promise<RecallItem[]>;
  delete(id: string): Promise<void>;
}

export class MemoryRecallStore implements RecallStore {
  readonly backend: StorageBackendInfo = MEMORY_BACKEND;
  private items = new Map<string, RecallItem>();
  async save(item: RecallItem) {
    this.items.set(item.id, structuredClone(item));
  }
  async addIfMissing(items: readonly RecallItem[]) {
    let added = 0;
    for (const i of items) {
      if (!this.items.has(i.id)) {
        this.items.set(i.id, structuredClone(i));
        added++;
      }
    }
    return added;
  }
  async get(id: string) {
    const i = this.items.get(id);
    return i ? structuredClone(i) : null;
  }
  async list() {
    return [...this.items.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).map((i) => structuredClone(i));
  }
  async delete(id: string) {
    this.items.delete(id);
  }
}

export class SqliteRecallStore implements RecallStore {
  readonly backend: StorageBackendInfo = SQLITE_BACKEND;
  private readonly c: RecordCollection<RecallItem>;
  constructor(invoke?: Invoke) {
    this.c = new RecordCollection("recall-items", invoke);
  }
  save(item: RecallItem) {
    return this.c.put(item.id, item.createdAt, item);
  }
  async addIfMissing(items: readonly RecallItem[]) {
    const fresh: RecallItem[] = [];
    for (const i of items) if ((await this.c.get(i.id)) === null) fresh.push(i);
    if (fresh.length > 0) await this.c.putMany(fresh.map((i) => ({ id: i.id, sortKey: i.createdAt, value: i })));
    return fresh.length;
  }
  get(id: string) {
    return this.c.get(id);
  }
  list() {
    return this.c.list();
  }
  async delete(id: string) {
    await this.c.delete(id);
  }
}
