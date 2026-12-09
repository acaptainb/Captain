import { describe, expect, it } from "vitest";
import { mulberry32 } from "../../shared/random";
import { type BacktestParams, DEFAULT_PARAMS, PriceContext, simulateSpan } from "./backtest";
import type { Bar } from "./csv";
import { type WalkForwardOptions, candidatePairs, describeOptimismGap, foldWindows, parseCandidates, validateWalkForward, walkForward } from "./walkforward";

/** Deterministic synthetic market: trend + cycles + noise, weekday-agnostic daily dates. */
function synthBars(n: number, seed = 7): Bar[] {
  const rnd = mulberry32(seed);
  let price = 100;
  return Array.from({ length: n }, (_, i) => {
    price *= 1 + 0.0004 + 0.012 * Math.sin(i / 20) * 0.1 + (rnd() - 0.5) * 0.02;
    const date = new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
    return { date, open: null, high: null, low: null, close: price, adjClose: null, volume: null };
  });
}

const P: BacktestParams = { ...DEFAULT_PARAMS, basis: "close", execution: "next-close", feeBps: 5, slippageBps: 5, initialCapital: 10_000 };
const O: WalkForwardOptions = { fastCandidates: [5, 10, 20], slowCandidates: [30, 60], trainBars: 200, testBars: 50, anchored: false };

describe("walk-forward setup", () => {
  it("builds fast<slow pairs, sorted and de-duplicated", () => {
    expect(candidatePairs({ fastCandidates: [20, 5, 5, 40], slowCandidates: [30, 10] })).toEqual([
      { fast: 5, slow: 10 },
      { fast: 5, slow: 30 },
      { fast: 20, slow: 30 },
    ]);
  });

  it("lays out rolling and anchored folds, keeping a short final window only if ≥ 10 bars", () => {
    expect(foldWindows(330, O)).toEqual([
      { trainStart: 0, trainEnd: 199, testStart: 200, testEnd: 249 },
      { trainStart: 50, trainEnd: 249, testStart: 250, testEnd: 299 },
      { trainStart: 100, trainEnd: 299, testStart: 300, testEnd: 329 },
    ]);
    expect(foldWindows(305, O)).toHaveLength(2); // a 5-bar tail is too short to test
    expect(foldWindows(330, { ...O, anchored: true }).map((f) => f.trainStart)).toEqual([0, 0, 0]);
  });

  it("validates options against the data", () => {
    expect(validateWalkForward(O, 400)).toEqual([]);
    expect(validateWalkForward({ ...O, fastCandidates: [50], slowCandidates: [10] }, 400)).toContain("No candidate pair has a fast window shorter than a slow window");
    expect(validateWalkForward({ ...O, trainBars: 60 }, 400)[0]).toMatch(/at least 80 bars/);
    expect(validateWalkForward({ ...O, testBars: 5 }, 400)).toContain("The test window must be at least 10 bars");
    expect(validateWalkForward(O, 240)[0]).toMatch(/Need at least 250 bars/);
    expect(validateWalkForward({ ...O, fastCandidates: Array.from({ length: 20 }, (_, i) => i + 1), slowCandidates: Array.from({ length: 10 }, (_, i) => 100 + i) }, 400)[0]).toMatch(/At most 100/);
    expect(parseCandidates("5, 10 20;40")).toEqual([5, 10, 20, 40]);
    expect(parseCandidates("5, x")).toBeNull();
    expect(parseCandidates("  ")).toBeNull();
  });
});

describe("optimism gap wording", () => {
  it("grades the relative drop, not the absolute one", () => {
    expect(describeOptimismGap(3.31, 2.6)).toMatch(/moderate/);
    expect(describeOptimismGap(2, 0.8)).toMatch(/more than half/);
    expect(describeOptimismGap(1.5, -0.2)).toMatch(/no positive risk-adjusted return/);
    expect(describeOptimismGap(1, 1.2)).toMatch(/held up/);
    expect(describeOptimismGap(null, 1)).toMatch(/Not enough variation/);
  });
});

describe("walk-forward results", () => {
  const bars = synthBars(500);
  const r = walkForward(bars, P, O);

  it("picks, for each fold, the pair with the best training Sharpe on that window only", () => {
    const ctx = new PriceContext(bars, P);
    for (const f of r.folds) {
      const sharpes = candidatePairs(O).map((pair) => simulateSpan(ctx, f.trainStart, f.trainEnd, () => pair).metrics.sharpe ?? -Infinity);
      expect(f.trainSharpe).toBeCloseTo(Math.max(...sharpes), 12);
    }
  });

  it("never uses data after a training window to choose its parameters (no look-ahead)", () => {
    const f0 = r.folds[0]!;
    // Replace every price after fold 0's training window with a very different path.
    const altered = bars.map((b, i) => (i > f0.trainEnd ? { ...b, close: b.close * (1 + Math.sin(i) * 0.3) } : b));
    const r2 = walkForward(altered, P, O);
    expect(r2.folds[0]!.chosen).toEqual(f0.chosen);
    expect(r2.folds[0]!.trainSharpe).toBe(f0.trainSharpe);
  });

  it("the out-of-sample curve up to a fold's end does not depend on later data", () => {
    const f0 = r.folds[0]!;
    const altered = bars.map((b, i) => (i > f0.testEnd ? { ...b, close: b.close * 2 } : b));
    const r2 = walkForward(altered, P, O);
    const len = f0.testEnd - f0.testStart + 1;
    expect(r2.oos.equity.slice(0, len)).toEqual(r.oos.equity.slice(0, len));
  });

  it("fold test returns compound to the out-of-sample total return", () => {
    const compounded = r.folds.reduce((acc, f) => acc * (1 + f.testReturn), 1) - 1;
    expect(compounded).toBeCloseTo(r.oos.metrics.totalReturn, 10);
    expect(r.oos.dates[0]).toBe(bars[r.folds[0]!.testStart]!.date);
    expect(r.oos.dates.at(-1)).toBe(bars[r.folds.at(-1)!.testEnd]!.date);
  });

  it("reports the optimism gap and a full sensitivity grid, deterministically", () => {
    expect(r.meanTrainSharpe).not.toBeNull();
    expect(r.sensitivity).toHaveLength(candidatePairs(O).length);
    expect(walkForward(bars, P, O)).toEqual(r);
  });
});
