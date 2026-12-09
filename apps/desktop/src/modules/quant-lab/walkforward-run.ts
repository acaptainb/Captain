/**
 * Saving and reproducing walk-forward tests (D-049). ALL MONEY IS SIMULATED.
 */
import { contentHash } from "../../shared/hash";
import { type BacktestParams, ENGINE_VERSION } from "./backtest";
import { type Dataset, datasetLabel, type WalkForwardRun } from "./quant-store";
import { candidatePairs, WALK_FORWARD_VERSION, type WalkForwardOptions, type WalkForwardResult } from "./walkforward";

/** SHA-256 of the complete result. The engine is deterministic, so the same inputs give the same fingerprint. */
export function resultFingerprint(r: WalkForwardResult): Promise<string> {
  return contentHash(JSON.stringify(r));
}

export async function toWalkForwardRun(id: string, dataset: Dataset, params: BacktestParams, options: WalkForwardOptions, r: WalkForwardResult, now: Date): Promise<WalkForwardRun> {
  const day = (i: number) => dataset.bars[i]!.date.slice(0, 10);
  return {
    id,
    datasetId: dataset.id,
    datasetLabel: datasetLabel(dataset),
    engineVersion: ENGINE_VERSION,
    walkForwardVersion: WALK_FORWARD_VERSION,
    params,
    options,
    createdAt: now.toISOString(),
    outOfSampleFrom: day(r.folds[0]!.testStart),
    outOfSampleTo: day(r.folds.at(-1)!.testEnd),
    pairsPerFold: candidatePairs(options).length,
    oos: r.oos.metrics,
    benchmark: r.oos.benchmark,
    meanTrainSharpe: r.meanTrainSharpe,
    oosSharpe: r.oosSharpe,
    folds: r.folds,
    resultHash: await resultFingerprint(r),
  };
}

/** Why a saved test cannot be re-run exactly, or an empty list if it can. */
export function reproductionBlockers(run: WalkForwardRun, dataset: Dataset | undefined): string[] {
  const out: string[] = [];
  if (!dataset) out.push("The dataset for this test is no longer available.");
  if (run.engineVersion !== ENGINE_VERSION) out.push(`It was made with backtest engine version ${run.engineVersion}; this is version ${ENGINE_VERSION}.`);
  if (run.walkForwardVersion !== WALK_FORWARD_VERSION) out.push(`It was made with walk-forward version ${run.walkForwardVersion}; this is version ${WALK_FORWARD_VERSION}.`);
  return out;
}

/** The comparison shown after re-running a saved test. */
export async function compareWithSaved(run: WalkForwardRun, r: WalkForwardResult): Promise<{ identical: boolean; message: string }> {
  const identical = (await resultFingerprint(r)) === run.resultHash;
  return identical
    ? { identical, message: "Reproduced: re-running this saved test gave identical results (same SHA-256 fingerprint)." }
    : { identical, message: "Re-running gave different results than when this test was saved." };
}
