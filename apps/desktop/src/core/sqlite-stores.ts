/**
 * SQLite-backed implementations of the module store interfaces (D-039).
 * Each maps onto one or two whitelisted record collections. Sort keys
 * reproduce the in-memory stores' orderings exactly.
 */
import type { CognitiveSession, CognitiveStore } from "../modules/cognitive-training/cognitive-store";
import type { DrillSessionRecord } from "../modules/math-gym/engine";
import type { DrillHistoryStore } from "../modules/math-gym/history-store";
import type { PhysicsExperiment, PhysicsStore } from "../modules/physics-lab/physics-store";
import type { AttemptRecord, ProblemRecord } from "../modules/programming-academy/practice";
import type { PracticeStore } from "../modules/programming-academy/practice-store";
import type { PaperPortfolio } from "../modules/quant-lab/paper";
import type { BacktestRun, Dataset, QuantStore, WalkForwardRun } from "../modules/quant-lab/quant-store";
import type { Experiment, QuantumStore } from "../modules/quantum-studio/quantum-store";
import { elapsedMs } from "../shared/timer";
import { type Invoke, RecordCollection } from "./records";
import { SQLITE_BACKEND } from "./storage";

export class SqliteDrillHistoryStore implements DrillHistoryStore {
  readonly backend = SQLITE_BACKEND;
  private readonly c: RecordCollection<DrillSessionRecord>;
  constructor(invoke?: Invoke) {
    this.c = new RecordCollection("drill-sessions", invoke);
  }
  save(r: DrillSessionRecord) {
    return this.c.put(r.id, r.startedAt, r);
  }
  list(options: { limit?: number } = {}) {
    return this.c.list({ descending: true, limit: options.limit });
  }
}

/** Saved alongside an attempt so a later app launch can restore its working time. */
type StoredAttempt = AttemptRecord & { appSession: string; elapsedAtSaveMs: number };

/**
 * `TimerState.runningSince` is a monotonic reading that is only meaningful in
 * the app session that wrote it. An attempt saved by an earlier session is
 * reloaded paused, with the working time it had at its last save.
 */
export function restoreAttempt(stored: StoredAttempt, currentSession: string): AttemptRecord {
  const { appSession, elapsedAtSaveMs, ...attempt } = stored;
  if (appSession === currentSession || attempt.timer.runningSince === null) return attempt;
  return { ...attempt, timer: { accumulatedMs: elapsedAtSaveMs, runningSince: null } };
}

export class SqlitePracticeStore implements PracticeStore {
  readonly backend = SQLITE_BACKEND;
  private readonly problems: RecordCollection<ProblemRecord>;
  private readonly attempts: RecordCollection<StoredAttempt>;
  constructor(
    invoke?: Invoke,
    private readonly session: string = crypto.randomUUID(),
    private readonly now: () => number = () => performance.now(),
  ) {
    this.problems = new RecordCollection("cp-problems", invoke);
    this.attempts = new RecordCollection("cp-attempts", invoke);
  }
  // Sort key keeps insertion order, including the order within an imported batch.
  saveProblem(p: ProblemRecord) {
    return this.problems.put(p.id, `${p.addedAt}#000000`, p);
  }
  saveProblems(ps: readonly ProblemRecord[]) {
    return this.problems.putMany(ps.map((p, i) => ({ id: p.id, sortKey: `${p.addedAt}#${String(i).padStart(6, "0")}`, value: p })));
  }
  listProblems() {
    return this.problems.list();
  }
  saveAttempt(a: AttemptRecord) {
    return this.attempts.put(a.id, a.startedAt, { ...a, appSession: this.session, elapsedAtSaveMs: elapsedMs(a.timer, this.now()) });
  }
  async listAttempts() {
    return (await this.attempts.list({ descending: true })).map((s) => restoreAttempt(s, this.session));
  }
}

export class SqliteQuantStore implements QuantStore {
  readonly backend = SQLITE_BACKEND;
  private readonly datasets: RecordCollection<Dataset>;
  private readonly runs: RecordCollection<BacktestRun>;
  private readonly walkForwards: RecordCollection<WalkForwardRun>;
  private readonly portfolios: RecordCollection<PaperPortfolio>;
  constructor(invoke?: Invoke) {
    this.datasets = new RecordCollection("quant-datasets", invoke);
    this.runs = new RecordCollection("quant-runs", invoke);
    this.walkForwards = new RecordCollection("quant-walkforward", invoke);
    this.portfolios = new RecordCollection("quant-portfolios", invoke);
  }
  saveDataset(d: Dataset) {
    return this.datasets.put(d.id, d.importedAt, d);
  }
  getDataset(id: string) {
    return this.datasets.get(id);
  }
  listDatasets() {
    return this.datasets.list({ descending: true });
  }
  saveRun(r: BacktestRun) {
    return this.runs.put(r.id, r.createdAt, r);
  }
  listRuns() {
    return this.runs.list({ descending: true });
  }
  saveWalkForward(r: WalkForwardRun) {
    return this.walkForwards.put(r.id, r.createdAt, r);
  }
  listWalkForwards() {
    return this.walkForwards.list({ descending: true });
  }
  savePortfolio(p: PaperPortfolio) {
    return this.portfolios.put(p.id, p.createdAt, p);
  }
  listPortfolios() {
    return this.portfolios.list();
  }
  async deletePortfolio(id: string) {
    await this.portfolios.delete(id);
  }
}

/** Shared shape of the "saved experiments" stores (quantum, physics). */
class ExperimentCollection<T extends { id: string; savedAt: string }> {
  private readonly c: RecordCollection<T>;
  constructor(collection: "quantum-experiments" | "physics-experiments", invoke?: Invoke) {
    this.c = new RecordCollection(collection, invoke);
  }
  saveExperiment(e: T) {
    return this.c.put(e.id, e.savedAt, e);
  }
  listExperiments() {
    return this.c.list({ descending: true });
  }
  async deleteExperiment(id: string) {
    await this.c.delete(id);
  }
}

export class SqliteQuantumStore extends ExperimentCollection<Experiment> implements QuantumStore {
  readonly backend = SQLITE_BACKEND;
  constructor(invoke?: Invoke) {
    super("quantum-experiments", invoke);
  }
}

export class SqlitePhysicsStore extends ExperimentCollection<PhysicsExperiment> implements PhysicsStore {
  readonly backend = SQLITE_BACKEND;
  constructor(invoke?: Invoke) {
    super("physics-experiments", invoke);
  }
}

export class SqliteCognitiveStore implements CognitiveStore {
  readonly backend = SQLITE_BACKEND;
  private readonly c: RecordCollection<CognitiveSession>;
  constructor(invoke?: Invoke) {
    this.c = new RecordCollection("cognitive-sessions", invoke);
  }
  saveSession(s: CognitiveSession) {
    return this.c.put(s.id, s.startedAt, s);
  }
  listSessions() {
    return this.c.list();
  }
}
