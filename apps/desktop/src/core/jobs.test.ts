import { describe, expect, it } from "vitest";
import { JobCancelledError, type JobRecord, JobManager, MemoryJobStore, SqliteJobStore, type WorkerLike, type WorkerMessage } from "./jobs";
import { createFakeInvoke } from "./records";

/** A controllable fake worker: tests decide when it reports progress, finishes or fails. */
class FakeWorker implements WorkerLike {
  onmessage: ((e: { data: WorkerMessage }) => void) | null = null;
  onerror: ((e: { message?: string }) => void) | null = null;
  received: unknown[] = [];
  terminated = false;
  postMessage(m: unknown) {
    this.received.push(m);
  }
  terminate() {
    this.terminated = true;
  }
  send(data: WorkerMessage) {
    this.onmessage?.({ data });
  }
}

function setup(concurrency = 2) {
  const workers: FakeWorker[] = [];
  const store = new MemoryJobStore();
  let t = 0;
  let n = 0;
  const m = new JobManager(
    store,
    () => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    },
    { concurrency, now: () => new Date(Date.UTC(2026, 11, 8, 12, 0, t++)), newId: () => `job${++n}` },
  );
  return { m, workers, store };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("JobManager", () => {
  it("runs a job in a worker, reports progress and resolves with the result", async () => {
    const { m, workers, store } = setup();
    const seen: JobRecord[][] = [];
    m.subscribe((jobs) => seen.push(jobs));
    const { id, result } = m.submit<number>("calc", "Big calculation", { n: 3 });
    expect(workers).toHaveLength(1);
    expect(workers[0]!.received).toEqual([{ n: 3 }]);
    expect(m.get(id)).toMatchObject({ state: "running", progress: 0 });
    workers[0]!.send({ kind: "progress", progress: 0.5, message: "Half way" });
    expect(m.get(id)).toMatchObject({ progress: 0.5, message: "Half way" });
    workers[0]!.send({ kind: "done", result: 42 });
    await expect(result).resolves.toBe(42);
    expect(m.get(id)).toMatchObject({ state: "succeeded", progress: 1, error: null });
    expect(m.get(id)!.finishedAt).not.toBeNull();
    expect(workers[0]!.terminated).toBe(true);
    expect(m.resultOf(id)).toBe(42);
    expect(m.latest("calc")?.id).toBe(id);
    await flush();
    expect((await store.list(10))[0]).toMatchObject({ id, state: "succeeded" });
    expect(seen.length).toBeGreaterThan(3);
  });

  it("limits concurrency and starts queued jobs in order", async () => {
    const { m, workers } = setup(2);
    const a = m.submit("t", "A", 1);
    const b = m.submit("t", "B", 2);
    const c = m.submit("t", "C", 3);
    expect(workers).toHaveLength(2);
    expect(m.get(c.id)!.state).toBe("queued");
    workers[0]!.send({ kind: "done", result: "a" });
    await a.result;
    expect(workers).toHaveLength(3);
    expect(workers[2]!.received).toEqual([3]);
    expect(m.get(c.id)!.state).toBe("running");
    void b;
  });

  it("cancels running and queued jobs", async () => {
    const { m, workers } = setup(1);
    const a = m.submit("t", "A", 1);
    const b = m.submit("t", "B", 2);
    m.cancel(b.id); // queued
    await expect(b.result).rejects.toBeInstanceOf(JobCancelledError);
    expect(m.get(b.id)!.state).toBe("cancelled");
    m.cancel(a.id); // running
    expect(workers[0]!.terminated).toBe(true);
    await expect(a.result).rejects.toBeInstanceOf(JobCancelledError);
    expect(m.get(a.id)).toMatchObject({ state: "cancelled", message: "Cancelled" });
    // Late messages from a cancelled worker are ignored.
    workers[0]!.send({ kind: "done", result: 1 });
    expect(m.get(a.id)!.state).toBe("cancelled");
  });

  it("records failures from the worker, crashes and unknown job types", async () => {
    const { m, workers } = setup();
    const a = m.submit("t", "A", 1);
    workers[0]!.send({ kind: "error", message: "bad input" });
    await expect(a.result).rejects.toThrow("bad input");
    expect(m.get(a.id)).toMatchObject({ state: "failed", error: "bad input" });

    const b = m.submit("t", "B", 1);
    workers[1]!.onerror?.({});
    await expect(b.result).rejects.toThrow(/crashed/);

    const broken = new JobManager(new MemoryJobStore(), () => {
      throw new Error("no worker for type x");
    });
    const c = broken.submit("x", "C", 1);
    await expect(c.result).rejects.toThrow("no worker for type x");
  });

  it("marks jobs left running by a previous session as interrupted", async () => {
    const invoke = createFakeInvoke(["jobs"]);
    const previous = new JobManager(new SqliteJobStore(invoke), () => new FakeWorker(), { newId: () => "old" });
    previous.submit("t", "Long job", 1);
    await flush();
    // New app session: same store, fresh manager.
    const next = new JobManager(new SqliteJobStore(invoke), () => new FakeWorker());
    await next.init();
    expect(next.get("old")).toMatchObject({ state: "interrupted", message: "Captain closed while this job was running." });
    expect((await new SqliteJobStore(invoke).list(5))[0]!.state).toBe("interrupted");
  });
});
