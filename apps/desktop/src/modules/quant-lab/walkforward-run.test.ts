import { describe, expect, it } from "vitest";
import { createFakeInvoke } from "../../core/records";
import { SqliteSearchService } from "../../core/search";
import { SqliteQuantStore } from "../../core/sqlite-stores";
import { mulberry32 } from "../../shared/random";
import { type BacktestParams, DEFAULT_PARAMS, ENGINE_VERSION } from "./backtest";
import type { Bar } from "./csv";
import { type Dataset, MemoryQuantStore } from "./quant-store";
import { WALK_FORWARD_VERSION, type WalkForwardOptions, walkForward } from "./walkforward";
import { compareWithSaved, reproductionBlockers, resultFingerprint, toWalkForwardRun } from "./walkforward-run";

function synthBars(n: number, seed = 11): Bar[] {
  const rnd = mulberry32(seed);
  let price = 100;
  return Array.from({ length: n }, (_, i) => {
    price *= 1 + 0.0003 + 0.002 * Math.sin(i / 15) + (rnd() - 0.5) * 0.02;
    return { date: new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10), open: null, high: null, low: null, close: price, adjClose: null, volume: null };
  });
}

const P: BacktestParams = { ...DEFAULT_PARAMS, basis: "close", execution: "next-close", feeBps: 5, slippageBps: 5, initialCapital: 10_000 };
const O: WalkForwardOptions = { fastCandidates: [5, 10], slowCandidates: [30, 60], trainBars: 200, testBars: 50, anchored: false };
const dataset = (bars: Bar[]): Dataset => ({
  id: "ds-hash",
  symbol: "SYN",
  currency: "USD",
  provider: "Synthetic",
  priceBasis: "unknown",
  retrievedOn: "2026-12-01",
  fileName: "syn.csv",
  columns: [],
  bars,
  skippedRows: 0,
  warnings: [],
  importedAt: "2026-12-08T10:00:00Z",
});

describe("saved walk-forward tests (D-049)", () => {
  const bars = synthBars(400);
  const ds = dataset(bars);

  it("record everything needed to reproduce them, plus a summary", async () => {
    const r = walkForward(bars, P, O);
    const run = await toWalkForwardRun("job-1", ds, P, O, r, new Date("2026-12-08T12:00:00Z"));
    expect(run).toMatchObject({
      id: "job-1",
      datasetId: "ds-hash",
      datasetLabel: "SYN · 2020-01-01 to 2021-02-03",
      engineVersion: ENGINE_VERSION,
      walkForwardVersion: WALK_FORWARD_VERSION,
      params: P,
      options: O,
      createdAt: "2026-12-08T12:00:00.000Z",
      outOfSampleFrom: "2020-07-19",
      outOfSampleTo: "2021-02-03",
      pairsPerFold: 4,
      oos: r.oos.metrics,
      benchmark: r.oos.benchmark,
      folds: r.folds,
    });
    expect(run.resultHash).toMatch(/^[0-9a-f]{64}$/);
    // No equity curves or grids: the record stays small.
    expect(JSON.stringify(run).length).toBeLessThan(10_000);
  });

  it("re-running the same inputs gives the same fingerprint; different inputs do not", async () => {
    const run = await toWalkForwardRun("job-1", ds, P, O, walkForward(bars, P, O), new Date());
    expect(await compareWithSaved(run, walkForward(bars, run.params, run.options))).toEqual({ identical: true, message: expect.stringMatching(/^Reproduced/) });
    expect((await compareWithSaved(run, walkForward(bars, { ...P, feeBps: 6 }, O))).identical).toBe(false);
    expect(await resultFingerprint(walkForward(bars, P, { ...O, anchored: true }))).not.toBe(run.resultHash);
    // A change in the data itself (one price) is detected too.
    const tweaked = bars.map((b, i) => (i === 300 ? { ...b, close: b.close * 1.01 } : b));
    expect((await compareWithSaved(run, walkForward(tweaked, P, O))).identical).toBe(false);
  });

  it("say why a saved test cannot be re-run exactly", async () => {
    const run = await toWalkForwardRun("job-1", ds, P, O, walkForward(bars, P, O), new Date());
    expect(reproductionBlockers(run, ds)).toEqual([]);
    expect(reproductionBlockers(run, undefined)).toEqual(["The dataset for this test is no longer available."]);
    expect(reproductionBlockers({ ...run, engineVersion: 0, walkForwardVersion: 0 }, ds)).toEqual([
      `It was made with backtest engine version 0; this is version ${ENGINE_VERSION}.`,
      `It was made with walk-forward version 0; this is version ${WALK_FORWARD_VERSION}.`,
    ]);
  });

  it("are stored newest first in both stores and are searchable on the desktop", async () => {
    const invoke = createFakeInvoke(["quant-walkforward"]);
    const sql = new SqliteQuantStore(invoke);
    const mem = new MemoryQuantStore();
    const r = walkForward(bars, P, O);
    const older = await toWalkForwardRun("a", ds, P, O, r, new Date("2026-12-08T10:00:00Z"));
    const newer = await toWalkForwardRun("b", ds, P, { ...O, anchored: true }, r, new Date("2026-12-08T11:00:00Z"));
    for (const s of [sql, mem]) {
      await s.saveWalkForward(older);
      await s.saveWalkForward(newer);
      expect((await s.listWalkForwards()).map((x) => x.id)).toEqual(["b", "a"]);
    }
    const hits = await new SqliteSearchService(invoke).search("walk anchored");
    expect(hits.map((h) => [h.id, h.kind, h.moduleId])).toEqual([["b", "Walk-forward test", "quant-lab"]]);
  });
});
