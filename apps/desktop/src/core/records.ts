/**
 * Frontend side of the SQLite storage core (D-039): a typed wrapper over the
 * Tauri `record_*` commands. Values are JSON documents in whitelisted
 * collections; the Rust side enforces the whitelist, validation and transactions.
 */
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { matchDocs, type MemoryDoc, searchSourceFor, type SearchText } from "./search";

export type Collection =
  | "drill-sessions"
  | "cp-problems"
  | "cp-attempts"
  | "quant-datasets"
  | "quant-runs"
  | "quant-walkforward"
  | "quant-portfolios"
  | "quantum-experiments"
  | "physics-experiments"
  | "cognitive-sessions"
  | "reader-books"
  | "reader-positions"
  | "reader-bookmarks"
  | "reader-highlights"
  | "putnam-problems"
  | "putnam-workspaces"
  | "vault-notes"
  | "chess-games"
  | "recall-items"
  | "mission-tasks"
  | "mission-plans"
  | "mindscape-threads"
  | "app-settings"
  | "jobs";

export type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

/** True inside the Tauri desktop host. */
export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export class RecordCollection<T> {
  /** Searchable collections send their search text with every write (D-048). */
  private readonly searchText: ((value: T) => SearchText) | null;

  constructor(
    private readonly collection: Collection,
    private readonly invoke: Invoke = tauriInvoke as Invoke,
  ) {
    this.searchText = searchSourceFor(collection)?.text ?? null;
  }

  put(id: string, sortKey: string, value: T): Promise<void> {
    return this.invoke("record_put", { collection: this.collection, id, sortKey, data: JSON.stringify(value), search: this.searchText?.(value) ?? null });
  }

  /** All-or-nothing batch upsert. */
  putMany(items: readonly { id: string; sortKey: string; value: T }[]): Promise<void> {
    return this.invoke("record_put_many", {
      collection: this.collection,
      records: items.map((i) => ({ id: i.id, sortKey: i.sortKey, data: JSON.stringify(i.value), search: this.searchText?.(i.value) ?? null })),
    });
  }

  async get(id: string): Promise<T | null> {
    const raw = await this.invoke<string | null>("record_get", { collection: this.collection, id });
    return raw === null ? null : (JSON.parse(raw) as T);
  }

  async list(options: { descending?: boolean; limit?: number } = {}): Promise<T[]> {
    const raw = await this.invoke<string[]>("record_list", { collection: this.collection, descending: options.descending ?? false, limit: options.limit ?? null });
    return raw.map((r) => JSON.parse(r) as T);
  }

  delete(id: string): Promise<boolean> {
    return this.invoke("record_delete", { collection: this.collection, id });
  }
}

export interface SqliteStorageInfo {
  schemaVersion: number;
  sqliteVersion: string;
  journalMode: string;
  encrypted: boolean;
  collections: string[];
}

export function storageInfo(invoke: Invoke = tauriInvoke as Invoke): Promise<SqliteStorageInfo> {
  return invoke("storage_info");
}

/**
 * In-memory stand-in for the Rust commands with the same semantics
 * (whitelist, JSON-object check, upsert, sort order, all-or-nothing batches,
 * search index kept in step with writes).
 * Used by unit tests so adapters are tested against the real contract.
 */
export function createFakeInvoke(allowed: readonly Collection[]): Invoke {
  const tables = new Map<string, Map<string, { sortKey: string; data: string }>>();
  const objects = new Map<string, number[]>();
  const index = new Map<string, MemoryDoc>();
  const key = (c: string, id: string) => `${c} ${id}`;
  const setIndex = (c: string, id: string, search: SearchText | null | undefined) => {
    if (search) index.set(key(c, id), { collection: c, id, ...search });
    else index.delete(key(c, id));
  };
  const table = (c: string) => {
    if (!allowed.includes(c as Collection)) throw new Error(`unknown collection "${c}"`);
    if (!tables.has(c)) tables.set(c, new Map());
    return tables.get(c)!;
  };
  const check = (data: string) => {
    const v: unknown = JSON.parse(data);
    if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error("record is not a JSON object");
  };
  return (async (cmd: string, args: Record<string, unknown> = {}) => {
    switch (cmd) {
      case "search":
        return matchDocs(String(args.query), [...index.values()], Number(args.limit));
      case "search_status":
        return [...tables.entries()]
          .filter(([, t]) => t.size > 0)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([c, t]) => ({ collection: c, records: t.size, indexed: [...t.keys()].filter((id) => index.has(key(c, id))).length }));
      case "object_put":
        objects.set(String(args.id), [...(args.bytes as number[])]);
        return undefined;
      case "object_get":
        return objects.get(String(args.id)) ?? null;
      case "object_delete":
        return objects.delete(String(args.id));
    }
    const c = String(args.collection);
    const t = table(c);
    switch (cmd) {
      case "record_put":
        check(String(args.data));
        t.set(String(args.id), { sortKey: String(args.sortKey), data: String(args.data) });
        setIndex(c, String(args.id), args.search as SearchText | null);
        return undefined;
      case "record_put_many": {
        const recs = args.records as { id: string; sortKey: string; data: string; search?: SearchText | null }[];
        recs.forEach((r) => check(r.data));
        for (const r of recs) {
          t.set(r.id, { sortKey: r.sortKey, data: r.data });
          setIndex(c, r.id, r.search);
        }
        return undefined;
      }
      case "search_reindex": {
        for (const id of t.keys()) index.delete(key(c, id));
        let n = 0;
        for (const e of args.entries as ({ id: string } & SearchText)[]) {
          if (t.has(e.id) && !index.has(key(c, e.id))) {
            setIndex(c, e.id, { title: e.title, body: e.body });
            n++;
          }
        }
        return n;
      }
      case "record_get":
        return t.get(String(args.id))?.data ?? null;
      case "record_list": {
        const dir = args.descending ? -1 : 1;
        const rows = [...t.entries()].sort(([ia, a], [ib, b]) => dir * (a.sortKey.localeCompare(b.sortKey) || ia.localeCompare(ib)));
        const limit = typeof args.limit === "number" ? args.limit : rows.length;
        return rows.slice(0, limit).map(([, r]) => r.data);
      }
      case "record_delete":
        index.delete(key(c, String(args.id)));
        return t.delete(String(args.id));
      default:
        throw new Error(`unknown command ${cmd}`);
    }
  }) as Invoke;
}
