/**
 * Background job manager (sprint item 12, doc 02 §5.3, decision D-047).
 *
 * Heavy work runs in Web Workers so the interface never waits on it. Each job
 * has an id, type, state, progress, timestamps and error details; jobs can be
 * cancelled (the worker is terminated); at most `concurrency` run at once.
 * Job *records* are durable (the `jobs` collection in the desktop app); a job
 * that was queued or running when the app closed is marked "interrupted" on
 * the next start instead of pretending to still run. Results stay in memory.
 */
import { type Invoke, RecordCollection } from "./records";
import { MEMORY_BACKEND, SQLITE_BACKEND, type StorageBackendInfo } from "./storage";

export type JobState = "queued" | "running" | "succeeded" | "failed" | "cancelled" | "interrupted";

export interface JobRecord {
  id: string;
  type: string;
  title: string;
  state: JobState;
  /** 0–1 */
  progress: number;
  message: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
}

export const isActive = (s: JobState) => s === "queued" || s === "running";

/** Worker → manager messages. */
export type WorkerMessage = { kind: "progress"; progress: number; message: string } | { kind: "done"; result: unknown } | { kind: "error"; message: string };

/** The subset of the Worker API the manager uses (lets tests supply fakes). */
export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((e: { data: WorkerMessage }) => void) | null;
  onerror: ((e: { message?: string }) => void) | null;
}

export type WorkerFactory = (type: string) => WorkerLike;

export interface JobStore {
  readonly backend: StorageBackendInfo;
  save(j: JobRecord): Promise<void>;
  /** Newest first. */
  list(limit: number): Promise<JobRecord[]>;
}

export class MemoryJobStore implements JobStore {
  readonly backend = MEMORY_BACKEND;
  private items = new Map<string, JobRecord>();
  async save(j: JobRecord) {
    this.items.set(j.id, { ...j });
  }
  async list(limit: number) {
    return [...this.items.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit).map((j) => ({ ...j }));
  }
}

export class SqliteJobStore implements JobStore {
  readonly backend = SQLITE_BACKEND;
  private readonly c: RecordCollection<JobRecord>;
  constructor(invoke?: Invoke) {
    this.c = new RecordCollection("jobs", invoke);
  }
  save(j: JobRecord) {
    return this.c.put(j.id, j.createdAt, j);
  }
  list(limit: number) {
    return this.c.list({ descending: true, limit });
  }
}

export class JobCancelledError extends Error {
  constructor() {
    super("The job was cancelled.");
  }
}

interface Live {
  record: JobRecord;
  input: unknown;
  worker: WorkerLike | null;
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
}

const MAX_KEPT = 50;
const MAX_RESULTS = 20;

export class JobManager {
  private jobs = new Map<string, Live | { record: JobRecord }>();
  private results = new Map<string, unknown>();
  private listeners = new Set<(jobs: JobRecord[]) => void>();
  private ready: Promise<void> | null = null;

  constructor(
    private readonly store: JobStore,
    private readonly createWorker: WorkerFactory,
    private readonly options: { concurrency?: number; now?: () => Date; newId?: () => string } = {},
  ) {}

  private now() {
    return (this.options.now ?? (() => new Date()))().toISOString();
  }

  /** Loads job history; anything still queued/running from a previous session becomes "interrupted". */
  init(): Promise<void> {
    this.ready ??= (async () => {
      for (const r of await this.store.list(MAX_KEPT)) {
        if (this.jobs.has(r.id)) continue;
        let record = r;
        if (isActive(r.state)) {
          record = { ...r, state: "interrupted", finishedAt: r.finishedAt ?? this.now(), message: "Captain closed while this job was running." };
          await this.store.save(record);
        }
        this.jobs.set(r.id, { record });
      }
      this.emit();
    })();
    return this.ready;
  }

  /** Newest first. */
  list(): JobRecord[] {
    return [...this.jobs.values()].map((j) => j.record).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  }

  get(id: string): JobRecord | undefined {
    return this.jobs.get(id)?.record;
  }

  /** Most recent job of a type (lets a view reattach to a job started before it was unmounted). */
  latest(type: string): JobRecord | undefined {
    return this.list().find((j) => j.type === type);
  }

  resultOf<T>(id: string): T | undefined {
    return this.results.get(id) as T | undefined;
  }

  subscribe(listener: (jobs: JobRecord[]) => void): () => void {
    this.listeners.add(listener);
    listener(this.list());
    return () => this.listeners.delete(listener);
  }

  submit<TOut>(type: string, title: string, input: unknown): { id: string; result: Promise<TOut> } {
    const id = (this.options.newId ?? (() => crypto.randomUUID()))();
    const record: JobRecord = { id, type, title, state: "queued", progress: 0, message: "Waiting to start", createdAt: this.now(), startedAt: null, finishedAt: null, error: null };
    let resolve!: (v: unknown) => void;
    let reject!: (e: Error) => void;
    const result = new Promise<TOut>((res, rej) => {
      resolve = res as (v: unknown) => void;
      reject = rej;
    });
    // Callers may ignore the promise (they can read resultOf later); avoid unhandled rejections.
    result.catch(() => undefined);
    this.jobs.set(id, { record, input, worker: null, resolve, reject });
    this.persist(record);
    this.trim();
    this.pump();
    this.emit();
    return { id, result };
  }

  cancel(id: string): void {
    const j = this.jobs.get(id);
    if (!j || !("resolve" in j) || !isActive(j.record.state)) return;
    j.worker?.terminate();
    this.finish(j, { state: "cancelled", message: "Cancelled" });
    j.reject(new JobCancelledError());
  }

  private running(): number {
    return this.list().filter((r) => r.state === "running").length;
  }

  private pump() {
    const limit = this.options.concurrency ?? 2;
    const queued = [...this.jobs.values()].filter((j): j is Live => "resolve" in j && j.record.state === "queued").sort((a, b) => a.record.createdAt.localeCompare(b.record.createdAt));
    for (const j of queued) {
      if (this.running() >= limit) break;
      this.start(j);
    }
  }

  private start(j: Live) {
    let worker: WorkerLike;
    try {
      worker = this.createWorker(j.record.type);
    } catch (e) {
      this.fail(j, e instanceof Error ? e.message : String(e));
      return;
    }
    j.worker = worker;
    this.update(j, { state: "running", startedAt: this.now(), message: "Starting" }, true);
    worker.onmessage = ({ data }) => {
      if (j.record.state !== "running") return;
      if (data.kind === "progress") {
        this.update(j, { progress: Math.max(0, Math.min(1, data.progress)), message: data.message }, false);
      } else if (data.kind === "done") {
        worker.terminate();
        this.results.set(j.record.id, data.result);
        while (this.results.size > MAX_RESULTS) this.results.delete(this.results.keys().next().value!);
        this.finish(j, { state: "succeeded", progress: 1, message: "Finished" });
        j.resolve(data.result);
      } else {
        worker.terminate();
        this.fail(j, data.message);
      }
    };
    worker.onerror = (e) => {
      worker.terminate();
      this.fail(j, e.message || "The background worker crashed.");
    };
    worker.postMessage(j.input);
  }

  private fail(j: Live, message: string) {
    this.finish(j, { state: "failed", error: message, message: "Failed" });
    j.reject(new Error(message));
  }

  private finish(j: Live, patch: Partial<JobRecord>) {
    j.worker = null;
    j.input = undefined; // release large inputs
    this.update(j, { ...patch, finishedAt: this.now() }, true);
    this.pump();
  }

  private update(j: Live, patch: Partial<JobRecord>, persist: boolean) {
    j.record = { ...j.record, ...patch };
    if (persist) this.persist(j.record);
    this.emit();
  }

  private persist(r: JobRecord) {
    void this.store.save(r).catch(() => undefined);
  }

  private trim() {
    const finished = this.list().filter((r) => !isActive(r.state));
    for (const r of finished.slice(Math.max(0, MAX_KEPT - this.list().filter((x) => isActive(x.state)).length))) {
      this.jobs.delete(r.id);
      this.results.delete(r.id);
    }
  }

  private emit() {
    const snapshot = this.list();
    for (const l of this.listeners) l(snapshot);
  }
}
