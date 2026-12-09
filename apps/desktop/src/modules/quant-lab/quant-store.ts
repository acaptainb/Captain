import { MEMORY_BACKEND, type StorageBackendInfo } from "../../core/storage";
import type { BacktestParams, Fill, Metrics } from "./backtest";
import type { Bar, Column } from "./csv";
import type { PaperPortfolio } from "./paper";
import type { Fold, WalkForwardOptions } from "./walkforward";

/**
 * A price dataset snapshot. Every field the user declares about the data is
 * kept with it (doc 03 §05: provider, currency, adjustment basis, freshness).
 */
export interface Dataset {
  /** SHA-256 of the original file text: the snapshot a backtest refers to. */
  id: string;
  symbol: string;
  currency: string;
  provider: string;
  /** What the user says the prices are. */
  priceBasis: "raw" | "split-adjusted" | "split-and-dividend-adjusted" | "unknown";
  /** When the user obtained the data (YYYY-MM-DD). */
  retrievedOn: string;
  fileName: string;
  columns: Column[];
  bars: Bar[];
  skippedRows: number;
  warnings: string[];
  importedAt: string;
}

/** A saved run with full provenance: dataset snapshot, engine version, parameters. */
export interface BacktestRun {
  id: string;
  datasetId: string;
  datasetLabel: string;
  engineVersion: number;
  params: BacktestParams;
  createdAt: string;
  metrics: Metrics;
  benchmark: Metrics;
  fills: Fill[];
}

/** "SPY · 2010-01-04 to 2020-12-31": how runs refer to their dataset. */
export const datasetLabel = (d: Dataset) => `${d.symbol} · ${d.bars[0]?.date.slice(0, 10)} to ${d.bars.at(-1)?.date.slice(0, 10)}`;

/**
 * A saved walk-forward test (D-049): everything needed to reproduce it (dataset
 * snapshot, engine versions, parameters, options), a summary for listing, and a
 * fingerprint of the complete result so a re-run can be checked bit for bit.
 * Equity curves and the sensitivity grid are not stored; re-running recreates them.
 */
export interface WalkForwardRun {
  id: string;
  datasetId: string;
  datasetLabel: string;
  engineVersion: number;
  walkForwardVersion: number;
  params: BacktestParams;
  options: WalkForwardOptions;
  createdAt: string;
  outOfSampleFrom: string;
  outOfSampleTo: string;
  pairsPerFold: number;
  oos: Metrics;
  benchmark: Metrics;
  meanTrainSharpe: number | null;
  oosSharpe: number | null;
  folds: Fold[];
  /** SHA-256 of the full result as JSON. */
  resultHash: string;
}

export interface QuantStore {
  readonly backend: StorageBackendInfo;
  saveDataset(d: Dataset): Promise<void>;
  getDataset(id: string): Promise<Dataset | null>;
  listDatasets(): Promise<Dataset[]>;
  saveRun(r: BacktestRun): Promise<void>;
  /** Newest first. */
  listRuns(): Promise<BacktestRun[]>;
  deleteRun(id: string): Promise<void>;
  saveWalkForward(r: WalkForwardRun): Promise<void>;
  /** Newest first. */
  listWalkForwards(): Promise<WalkForwardRun[]>;
  deleteWalkForward(id: string): Promise<void>;
  savePortfolio(p: PaperPortfolio): Promise<void>;
  /** Oldest first (creation order). */
  listPortfolios(): Promise<PaperPortfolio[]>;
  deletePortfolio(id: string): Promise<void>;
}

export class MemoryQuantStore implements QuantStore {
  readonly backend = MEMORY_BACKEND;
  private datasets = new Map<string, Dataset>();
  private runs = new Map<string, BacktestRun>();
  private walkForwards = new Map<string, WalkForwardRun>();
  private portfolios = new Map<string, PaperPortfolio>();

  async saveDataset(d: Dataset) {
    this.datasets.set(d.id, structuredClone(d));
  }
  async getDataset(id: string) {
    const d = this.datasets.get(id);
    return d ? structuredClone(d) : null;
  }
  async listDatasets() {
    return [...this.datasets.values()].sort((a, b) => b.importedAt.localeCompare(a.importedAt)).map((d) => structuredClone(d));
  }
  async saveRun(r: BacktestRun) {
    this.runs.set(r.id, structuredClone(r));
  }
  async listRuns() {
    return [...this.runs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => structuredClone(r));
  }
  async deleteRun(id: string) {
    this.runs.delete(id);
  }
  async saveWalkForward(r: WalkForwardRun) {
    this.walkForwards.set(r.id, structuredClone(r));
  }
  async listWalkForwards() {
    return [...this.walkForwards.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)).map((r) => structuredClone(r));
  }
  async deleteWalkForward(id: string) {
    this.walkForwards.delete(id);
  }
  async savePortfolio(p: PaperPortfolio) {
    this.portfolios.set(p.id, structuredClone(p));
  }
  async listPortfolios() {
    return [...this.portfolios.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).map((p) => structuredClone(p));
  }
  async deletePortfolio(id: string) {
    this.portfolios.delete(id);
  }
}
