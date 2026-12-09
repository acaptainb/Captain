/**
 * Walk-forward (out-of-sample) testing and parameter sensitivity for the SMA
 * crossover (doc 03 §05, D-032, D-046). ALL MONEY IS SIMULATED.
 *
 * Each fold picks the best (fast, slow) pair on a training window using only
 * that window's data, then trades the *following* unseen test window with it.
 * The out-of-sample result is one continuous simulation over all test windows
 * in which the pair switches at fold boundaries, so it is what a trader
 * re-optimising on a schedule would actually have experienced.
 */
import { type BacktestParams, PriceContext, type SmaPair, type SpanResult, simulateSpan } from "./backtest";
import type { Bar } from "./csv";

export interface WalkForwardOptions {
  fastCandidates: number[];
  slowCandidates: number[];
  trainBars: number;
  testBars: number;
  /** true: every training window starts at the first bar; false: a rolling window of trainBars. */
  anchored: boolean;
}

export const DEFAULT_WALK_FORWARD: WalkForwardOptions = {
  fastCandidates: [5, 10, 20],
  slowCandidates: [30, 50, 100],
  trainBars: 252,
  testBars: 63,
  anchored: false,
};

/** Bump when a change to this file could change results for the same inputs. */
export const WALK_FORWARD_VERSION = 1;

export const MAX_COMBOS = 100;
export const MIN_TEST_BARS = 10;

export interface Fold {
  index: number;
  trainStart: number;
  trainEnd: number;
  testStart: number;
  testEnd: number;
  chosen: SmaPair;
  trainSharpe: number | null;
  trainReturn: number;
  /** Return of the continuous out-of-sample curve over this fold's test window. */
  testReturn: number;
}

export interface SensitivityCell extends SmaPair {
  sharpe: number | null;
  totalReturn: number;
}

export interface WalkForwardResult {
  folds: Fold[];
  oos: SpanResult;
  /** Mean in-sample Sharpe of the chosen pairs: what optimisation promised. */
  meanTrainSharpe: number | null;
  /** Sharpe actually achieved out of sample. */
  oosSharpe: number | null;
  /** Full-sample result for every pair (in-sample by construction: for robustness, not selection). */
  sensitivity: SensitivityCell[];
}

export class WalkForwardError extends Error {}

export function candidatePairs(o: Pick<WalkForwardOptions, "fastCandidates" | "slowCandidates">): SmaPair[] {
  const pairs: SmaPair[] = [];
  for (const fast of [...new Set(o.fastCandidates)].sort((a, b) => a - b)) {
    for (const slow of [...new Set(o.slowCandidates)].sort((a, b) => a - b)) if (fast < slow) pairs.push({ fast, slow });
  }
  return pairs;
}

export function validateWalkForward(o: WalkForwardOptions, barCount: number): string[] {
  const errs: string[] = [];
  const ints = (xs: number[]) => xs.length > 0 && xs.every((x) => Number.isInteger(x) && x >= 1 && x <= 500);
  if (!ints(o.fastCandidates)) errs.push("Fast candidates must be whole numbers from 1 to 500");
  if (!ints(o.slowCandidates)) errs.push("Slow candidates must be whole numbers from 1 to 500");
  const pairs = errs.length ? [] : candidatePairs(o);
  if (!errs.length && pairs.length === 0) errs.push("No candidate pair has a fast window shorter than a slow window");
  if (pairs.length > MAX_COMBOS) errs.push(`At most ${MAX_COMBOS} parameter pairs (you have ${pairs.length})`);
  const maxSlow = Math.max(0, ...o.slowCandidates.filter(Number.isFinite));
  if (!Number.isInteger(o.trainBars) || o.trainBars < maxSlow + 20) errs.push(`The training window must be at least ${maxSlow + 20} bars (largest slow window + 20)`);
  if (!Number.isInteger(o.testBars) || o.testBars < MIN_TEST_BARS) errs.push(`The test window must be at least ${MIN_TEST_BARS} bars`);
  if (!errs.length && barCount < o.trainBars + o.testBars) errs.push(`Need at least ${o.trainBars + o.testBars} bars for one training and one test window; the dataset has ${barCount}`);
  return errs;
}

/** Fold boundaries (inclusive indices). The last test window may be shorter but never below MIN_TEST_BARS. */
export function foldWindows(n: number, o: WalkForwardOptions): { trainStart: number; trainEnd: number; testStart: number; testEnd: number }[] {
  const out = [];
  for (let testStart = o.trainBars; testStart + MIN_TEST_BARS <= n; testStart += o.testBars) {
    out.push({
      trainStart: o.anchored ? 0 : testStart - o.trainBars,
      trainEnd: testStart - 1,
      testStart,
      testEnd: Math.min(n - 1, testStart + o.testBars - 1),
    });
  }
  return out;
}

const better = (a: { sharpe: number | null; ret: number; pair: SmaPair }, b: { sharpe: number | null; ret: number; pair: SmaPair }) => {
  const sa = a.sharpe ?? -Infinity;
  const sb = b.sharpe ?? -Infinity;
  if (sa !== sb) return sa > sb;
  if (a.ret !== b.ret) return a.ret > b.ret;
  // Deterministic tie-break: prefer the slower (smoother) pair, then the slower fast window.
  return a.pair.slow !== b.pair.slow ? a.pair.slow > b.pair.slow : a.pair.fast > b.pair.fast;
};

/** @param onProgress called after each fold and after the sensitivity grid (for background jobs). */
export function walkForward(bars: readonly Bar[], p: BacktestParams, o: WalkForwardOptions, onProgress?: (done: number, total: number, label: string) => void): WalkForwardResult {
  const errs = validateWalkForward(o, bars.length);
  if (errs.length) throw new WalkForwardError(errs.join("; "));
  const ctx = new PriceContext(bars, p);
  const pairs = candidatePairs(o);
  const windows = foldWindows(bars.length, o);

  const totalSteps = windows.length + 2; // folds, the out-of-sample run, the sensitivity grid
  const folds: Fold[] = windows.map((w, index) => {
    let best: { sharpe: number | null; ret: number; pair: SmaPair } | null = null;
    for (const pair of pairs) {
      // Training uses only bars up to trainEnd: the span stops there and decisions only look backwards.
      const m = simulateSpan(ctx, w.trainStart, w.trainEnd, () => pair).metrics;
      const cand = { sharpe: m.sharpe, ret: m.totalReturn, pair };
      if (!best || better(cand, best)) best = cand;
    }
    onProgress?.(index + 1, totalSteps, `Fold ${index + 1} of ${windows.length}`);
    return { index, ...w, chosen: best!.pair, trainSharpe: best!.sharpe, trainReturn: best!.ret, testReturn: 0 };
  });

  const first = folds[0]!.testStart;
  const last = folds.at(-1)!.testEnd;
  const foldOf = (t: number) => folds.find((f) => t >= f.testStart && t <= f.testEnd) ?? folds[0]!;
  const oos = simulateSpan(ctx, first, last, (t) => foldOf(t).chosen);

  for (const f of folds) {
    const startEq = f.testStart === first ? p.initialCapital : oos.equity[f.testStart - first - 1]!;
    f.testReturn = oos.equity[f.testEnd - first]! / startEq - 1;
  }

  onProgress?.(windows.length + 1, totalSteps, "Out-of-sample run");
  const trainSharpes = folds.map((f) => f.trainSharpe).filter((s): s is number => s !== null);
  const sensitivity = pairs.map((pair) => {
    const m = simulateSpan(ctx, 0, bars.length - 1, () => pair).metrics;
    return { ...pair, sharpe: m.sharpe, totalReturn: m.totalReturn };
  });

  onProgress?.(totalSteps, totalSteps, "Sensitivity grid");
  return {
    folds,
    oos,
    meanTrainSharpe: trainSharpes.length ? trainSharpes.reduce((a, b) => a + b, 0) / trainSharpes.length : null,
    oosSharpe: oos.metrics.sharpe,
    sensitivity,
  };
}

/**
 * Plain-language reading of the gap between in-sample and out-of-sample Sharpe.
 * Graded by the *relative* drop: some decay is normal, losing most of it is not.
 */
export function describeOptimismGap(meanTrainSharpe: number | null, oosSharpe: number | null): string {
  if (meanTrainSharpe === null || oosSharpe === null) return "Not enough variation in returns to compare risk-adjusted performance.";
  if (oosSharpe <= 0) return "Out of sample it earned no positive risk-adjusted return, so the in-sample results were most likely fitting noise.";
  if (meanTrainSharpe > 0 && oosSharpe < meanTrainSharpe * 0.5) return "Out-of-sample performance fell by more than half: a typical sign of overfitting.";
  if (oosSharpe >= meanTrainSharpe) return "Out-of-sample performance held up as well as in sample on this data, which is unusual; check it on other periods and symbols.";
  return "Some decay from in-sample to out-of-sample is normal; this drop is moderate.";
}

/** Parses "5, 10 20" into numbers; null if any entry is not a whole number. */
export function parseCandidates(raw: string): number[] | null {
  const parts = raw.split(/[\s,;]+/).filter(Boolean);
  if (parts.length === 0) return null;
  const nums = parts.map(Number);
  return nums.every((x) => Number.isInteger(x)) ? nums : null;
}
