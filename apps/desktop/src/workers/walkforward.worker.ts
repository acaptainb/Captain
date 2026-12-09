/// <reference lib="webworker" />
/**
 * Runs a walk-forward test off the main thread (job type "walk-forward", D-047).
 * Input: { bars, params, options }. Posts progress per fold, then the result.
 */
import type { WorkerMessage } from "../core/jobs";
import type { BacktestParams } from "../modules/quant-lab/backtest";
import type { Bar } from "../modules/quant-lab/csv";
import { type WalkForwardOptions, walkForward } from "../modules/quant-lab/walkforward";

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: WorkerMessage) => ctx.postMessage(m);

ctx.onmessage = (e: MessageEvent<{ bars: Bar[]; params: BacktestParams; options: WalkForwardOptions }>) => {
  try {
    const { bars, params, options } = e.data;
    const result = walkForward(bars, params, options, (done, total, label) => post({ kind: "progress", progress: done / total, message: label }));
    post({ kind: "done", result });
  } catch (err) {
    post({ kind: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
