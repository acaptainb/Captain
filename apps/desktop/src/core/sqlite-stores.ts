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
import type { ProofWorkspace, PutnamProblem } from "../modules/putnam-academy/putnam";
import type { PutnamStore } from "../modules/putnam-academy/putnam-store";
import type { PaperPortfolio } from "../modules/quant-lab/paper";
import type { BacktestRun, Dataset, QuantStore, WalkForwardRun } from "../modules/quant-lab/quant-store";
import type { Experiment, QuantumStore } from "../modules/quantum-studio/quantum-store";
import type { BookRecord, Bookmark, Highlight, ReaderStore, ReadingPosition } from "../modules/reader/reader-store";
import type { ChessStore, SavedChessGame } from "../modules/chess-strategy/chess-store";
import type { VaultNote } from "../modules/knowledge-vault/vault-notes";
import type { VaultNotesStore } from "../modules/knowledge-vault/vault-store";
import { elapsedMs } from "../shared/timer";
import { type Invoke, RecordCollection } from "./records";
import { SQLITE_BACKEND } from "./storage";
import { objectGet, objectPut } from "./vault";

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
  async deleteRun(id: string) {
    await this.runs.delete(id);
  }
  saveWalkForward(r: WalkForwardRun) {
    return this.walkForwards.put(r.id, r.createdAt, r);
  }
  listWalkForwards() {
    return this.walkForwards.list({ descending: true });
  }
  async deleteWalkForward(id: string) {
    await this.walkForwards.delete(id);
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

type StoredBook = Omit<BookRecord, "original"> & { hasOriginal?: boolean };

/**
 * SQLite + encrypted object-store persistence for Reader (sprint item 5, D-045).
 * EPUB original bytes are kept in the AEAD object store rather than inline in JSON.
 */
export class SqliteReaderStore implements ReaderStore {
  readonly backend = SQLITE_BACKEND;
  private readonly books: RecordCollection<StoredBook>;
  private readonly positions: RecordCollection<ReadingPosition>;
  private readonly bookmarks: RecordCollection<Bookmark>;
  private readonly highlights: RecordCollection<Highlight>;

  constructor(private readonly invoke?: Invoke) {
    this.books = new RecordCollection("reader-books", invoke);
    this.positions = new RecordCollection("reader-positions", invoke);
    this.bookmarks = new RecordCollection("reader-bookmarks", invoke);
    this.highlights = new RecordCollection("reader-highlights", invoke);
  }

  async saveBook(b: BookRecord) {
    const { original, ...rest } = b;
    if (original) {
      await objectPut(b.id, original, this.invoke);
    }
    await this.books.put(b.id, b.lastOpenedAt, { ...rest, hasOriginal: Boolean(original) || undefined });
  }

  async getBook(id: string): Promise<BookRecord | null> {
    const stored = await this.books.get(id);
    if (!stored) return null;
    const { hasOriginal, ...rest } = stored;
    const original = hasOriginal ? ((await objectGet(id, this.invoke)) ?? undefined) : undefined;
    return original ? { ...rest, original } : rest;
  }

  async listBooks(): Promise<BookRecord[]> {
    const list = await this.books.list({ descending: true });
    return list.map(({ hasOriginal: _hasOriginal, ...rest }) => rest);
  }

  savePosition(p: ReadingPosition) {
    return this.positions.put(p.bookId, p.bookId, p);
  }

  getPosition(bookId: string) {
    return this.positions.get(bookId);
  }

  saveBookmark(b: Bookmark) {
    return this.bookmarks.put(b.id, `${b.bookId}#${String(b.blockIndex).padStart(8, "0")}#${b.id}`, b);
  }

  async deleteBookmark(id: string) {
    await this.bookmarks.delete(id);
  }

  async listBookmarks(bookId: string) {
    return (await this.bookmarks.list()).filter((b) => b.bookId === bookId).sort((a, b) => a.blockIndex - b.blockIndex);
  }

  saveHighlight(h: Highlight) {
    return this.highlights.put(h.id, `${h.bookId}#${String(h.blockIndex).padStart(8, "0")}#${String(h.start).padStart(8, "0")}#${h.id}`, h);
  }

  async deleteHighlight(id: string) {
    await this.highlights.delete(id);
  }

  async listHighlights(bookId: string) {
    return (await this.highlights.list())
      .filter((h) => h.bookId === bookId)
      .sort((a, b) => a.blockIndex - b.blockIndex || a.start - b.start);
  }
}

export class SqlitePutnamStore implements PutnamStore {
  readonly backend = SQLITE_BACKEND;
  private readonly problems: RecordCollection<PutnamProblem>;
  private readonly workspaces: RecordCollection<ProofWorkspace>;

  constructor(invoke?: Invoke) {
    this.problems = new RecordCollection("putnam-problems", invoke);
    this.workspaces = new RecordCollection("putnam-workspaces", invoke);
  }

  saveProblem(p: PutnamProblem) {
    return this.problems.put(p.id, `${p.year}#${p.exam}${p.number}#${p.id}`, p);
  }

  listProblems() {
    return this.problems.list();
  }

  saveWorkspace(w: ProofWorkspace) {
    return this.workspaces.put(w.problemId, w.problemId, w);
  }

  getWorkspace(problemId: string) {
    return this.workspaces.get(problemId);
  }

  listWorkspaces() {
    return this.workspaces.list();
  }
}

export class SqliteVaultNotesStore implements VaultNotesStore {
  readonly backend = SQLITE_BACKEND;
  private readonly c: RecordCollection<VaultNote>;
  constructor(invoke?: Invoke) {
    this.c = new RecordCollection("vault-notes", invoke);
  }
  saveNote(n: VaultNote) {
    return this.c.put(n.id, n.updatedAt, n);
  }
  listNotes() {
    return this.c.list({ descending: true });
  }
  async deleteNote(id: string) {
    await this.c.delete(id);
  }
}

export class SqliteChessStore implements ChessStore {
  readonly backend = SQLITE_BACKEND;
  private readonly c: RecordCollection<SavedChessGame>;
  constructor(invoke?: Invoke) {
    this.c = new RecordCollection("chess-games", invoke);
  }
  saveGame(g: SavedChessGame) {
    return this.c.put(g.id, g.updatedAt, g);
  }
  listGames() {
    return this.c.list({ descending: true });
  }
  async deleteGame(id: string) {
    await this.c.delete(id);
  }
}
