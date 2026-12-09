import { describe, expect, it } from "vitest";
import { MemoryDrillHistoryStore } from "../modules/math-gym/history-store";
import { ZETAMAC_DEFAULTS, startRound, toSessionRecord } from "../modules/math-gym/engine";
import { EMPTY_DRAFT, problemFromDraft, startAttempt } from "../modules/programming-academy/practice";
import { MemoryPracticeStore } from "../modules/programming-academy/practice-store";
import { pauseTimer } from "../shared/timer";
import { type Collection, createFakeInvoke, RecordCollection } from "./records";
import { SqliteCognitiveStore, SqliteDrillHistoryStore, SqlitePhysicsStore, SqlitePracticeStore, SqlitePutnamStore, SqliteQuantumStore, SqliteReaderStore, restoreAttempt } from "./sqlite-stores";

const ALL: Collection[] = [
  "drill-sessions",
  "cp-problems",
  "cp-attempts",
  "quant-datasets",
  "quant-runs",
  "quantum-experiments",
  "physics-experiments",
  "cognitive-sessions",
  "reader-books",
  "reader-positions",
  "reader-bookmarks",
  "reader-highlights",
  "putnam-problems",
  "putnam-workspaces",
];
const fake = () => createFakeInvoke(ALL);

describe("RecordCollection over the command contract", () => {
  it("round-trips JSON values, upserts, orders and deletes", async () => {
    const c = new RecordCollection<{ n: number }>("quant-runs", fake());
    await c.put("a", "2", { n: 1 });
    await c.put("b", "1", { n: 2 });
    await c.put("a", "2", { n: 3 });
    expect(await c.get("a")).toEqual({ n: 3 });
    expect(await c.get("zzz")).toBeNull();
    expect(await c.list()).toEqual([{ n: 2 }, { n: 3 }]);
    expect(await c.list({ descending: true, limit: 1 })).toEqual([{ n: 3 }]);
    expect(await c.delete("a")).toBe(true);
    expect(await c.list()).toEqual([{ n: 2 }]);
  });

  it("rejects collections outside the whitelist (as the Rust side does)", async () => {
    const invoke = createFakeInvoke(["drill-sessions"]);
    await expect(invoke("record_list", { collection: "reader-books", descending: false })).rejects.toThrow(/unknown collection/);
  });
});

describe("SQLite store adapters match the in-memory stores", () => {
  it("drill history: newest first with limit, idempotent saves", async () => {
    const rec = (iso: string, seed: number) => toSessionRecord(startRound(structuredClone(ZETAMAC_DEFAULTS), seed, 0), new Date(iso));
    const records = [rec("2026-12-08T10:00:00Z", 1), rec("2026-12-08T12:00:00Z", 2), rec("2026-12-08T11:00:00Z", 3)];
    const sql = new SqliteDrillHistoryStore(fake());
    const mem = new MemoryDrillHistoryStore();
    for (const r of [...records, records[0]!]) {
      await sql.save(r);
      await mem.save(r);
    }
    expect(await sql.list()).toEqual(await mem.list());
    expect(await sql.list({ limit: 2 })).toEqual(await mem.list({ limit: 2 }));
    expect(sql.backend.persistent).toBe(true);
  });

  it("practice: problems keep insertion order (including within a batch); attempts newest first", async () => {
    const make = (title: string, at: string) => {
      const r = problemFromDraft({ ...EMPTY_DRAFT, source: "other", title }, title, new Date(at));
      if (!r.ok) throw new Error();
      return r.problem;
    };
    const sql = new SqlitePracticeStore(fake(), "s1", () => 0);
    const mem = new MemoryPracticeStore();
    const first = make("zeta", "2026-12-08T10:00:00Z");
    const batch = ["m", "b", "x"].map((t) => make(t, "2026-12-08T11:00:00Z"));
    for (const s of [sql, mem]) {
      await s.saveProblem(first);
      await s.saveProblems(batch);
    }
    expect((await sql.listProblems()).map((p) => p.title)).toEqual(["zeta", "m", "b", "x"]);
    expect((await sql.listProblems()).map((p) => p.title)).toEqual((await mem.listProblems()).map((p) => p.title));

    const a1 = startAttempt("a1", first.id, 0, new Date("2026-12-08T10:00:00Z"));
    const a2 = startAttempt("a2", first.id, 0, new Date("2026-12-08T12:00:00Z"));
    await sql.saveAttempt(a1);
    await sql.saveAttempt(a2);
    expect((await sql.listAttempts()).map((a) => a.id)).toEqual(["a2", "a1"]);
  });

  it("restores a running attempt from an earlier app session as paused at its saved working time", async () => {
    const invoke = fake();
    // Session 1: attempt started at t = 1000, saved at t = 61000 while running.
    let t = 61_000;
    const s1 = new SqlitePracticeStore(invoke, "session-1", () => t);
    const running = startAttempt("a", "p", 1000, new Date("2026-12-08T10:00:00Z"));
    await s1.saveAttempt(running);
    // Same session: the live timer is kept as is.
    expect((await s1.listAttempts())[0]!.timer).toEqual({ accumulatedMs: 0, runningSince: 1000 });
    // New session: paused at 60 s of work, no stale monotonic stamp.
    const s2 = new SqlitePracticeStore(invoke, "session-2", () => 5);
    expect((await s2.listAttempts())[0]!.timer).toEqual({ accumulatedMs: 60_000, runningSince: null });
    // An attempt that was already paused is returned unchanged.
    t = 70_000;
    await s1.saveAttempt({ ...running, timer: pauseTimer(running.timer, 31_000) });
    expect((await s2.listAttempts())[0]!.timer).toEqual({ accumulatedMs: 30_000, runningSince: null });
    // Bookkeeping fields never leak into the record the UI sees.
    expect(Object.keys((await s2.listAttempts())[0]!)).not.toContain("appSession");
    expect(restoreAttempt({ ...running, appSession: "x", elapsedAtSaveMs: 5 }, "x")).toEqual(running);
  });

  it("experiments and cognitive sessions", async () => {
    const q = new SqliteQuantumStore(fake());
    await q.saveExperiment({ id: "e1", name: "old", circuit: { qubits: 1, ops: [] }, shots: 1, seed: null, savedAt: "2026-12-08T10:00:00Z" });
    await q.saveExperiment({ id: "e2", name: "new", circuit: { qubits: 1, ops: [] }, shots: 1, seed: 5, savedAt: "2026-12-08T11:00:00Z" });
    expect((await q.listExperiments()).map((e) => e.name)).toEqual(["new", "old"]);
    await q.deleteExperiment("e2");
    expect((await q.listExperiments()).map((e) => e.name)).toEqual(["old"]);

    const p = new SqlitePhysicsStore(fake());
    expect(await p.listExperiments()).toEqual([]);

    const c = new SqliteCognitiveStore(fake());
    const base = { game: "stroop" as const, settings: { trials: 8, congruentRate: 0.5 }, seed: 1, score: { accuracy: 1, congruentAccuracy: 1, incongruentAccuracy: 1, congruentRtMs: 1, incongruentRtMs: 1, interferenceMs: 0, rtSdMs: null } };
    await c.saveSession({ ...base, id: "s2", startedAt: "2026-12-08T11:00:00Z" });
    await c.saveSession({ ...base, id: "s1", startedAt: "2026-12-08T10:00:00Z" });
    expect((await c.listSessions()).map((s) => s.id)).toEqual(["s1", "s2"]);
  });

  it("reader and putnam persist via SQLite and encrypted object store", async () => {
    const invoke = fake();
    const r = new SqliteReaderStore(invoke);
    const epubBytes = new Uint8Array([80, 75, 3, 4, 1, 2, 3]);
    await r.saveBook({
      id: "a".repeat(64),
      title: "Sample Book",
      author: "Author",
      fileName: "sample.epub",
      format: "epub",
      sizeBytes: 7,
      wordCount: 2,
      blockCount: 1,
      text: JSON.stringify({ blocks: [{ kind: "paragraph", text: "Hello vault" }] }),
      original: epubBytes,
      importedAt: "2026-12-09T10:00:00Z",
      lastOpenedAt: "2026-12-09T10:00:00Z",
    });
    const list = await r.listBooks();
    expect(list).toHaveLength(1);
    expect(list[0]!.original).toBeUndefined();
    const loaded = await r.getBook("a".repeat(64));
    expect(loaded?.original).toEqual(epubBytes);
    await r.savePosition({ bookId: "a".repeat(64), blockIndex: 4, updatedAt: "2026-12-09T10:05:00Z" });
    expect((await r.getPosition("a".repeat(64)))?.blockIndex).toBe(4);
    await r.saveBookmark({ id: "bm1", bookId: "a".repeat(64), blockIndex: 4, label: "Ch 2", createdAt: "2026-12-09T10:05:00Z" });
    await r.saveHighlight({ id: "h1", bookId: "a".repeat(64), blockIndex: 0, start: 0, end: 5, quote: "Hello", note: "test", createdAt: "2026-12-09T10:05:00Z" });
    expect((await r.listBookmarks("a".repeat(64))).map((b) => b.label)).toEqual(["Ch 2"]);
    expect((await r.listHighlights("a".repeat(64))).map((h) => h.quote)).toEqual(["Hello"]);

    const pu = new SqlitePutnamStore(invoke);
    await pu.saveProblem({
      id: "p1",
      year: 2020,
      exam: "A",
      number: 1,
      topics: ["number-theory"],
      statement: "Find all positive integers",
      officialUrl: null,
      solutionUrl: null,
      userDifficulty: 2,
      addedAt: "2026-12-09T10:00:00Z",
    });
    expect((await pu.listProblems()).map((p) => p.id)).toEqual(["p1"]);
  });
});
