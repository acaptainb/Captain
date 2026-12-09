import { MEMORY_BACKEND, type StorageBackendInfo } from "../../core/storage";
import type { AttemptRecord, ProblemRecord } from "./practice";

/**
 * Persistence port for the Competitive Programming Academy (future tables:
 * problems, problem_tags, code_attempts, hint_sessions, hints_used; doc 02 §8).
 */
export interface PracticeStore {
  readonly backend: StorageBackendInfo;
  /** Upsert by id. */
  saveProblem(p: ProblemRecord): Promise<void>;
  /** Batch upsert (one transaction in the SQLite implementation). */
  saveProblems(ps: readonly ProblemRecord[]): Promise<void>;
  /** Oldest first (insertion order). */
  listProblems(): Promise<ProblemRecord[]>;
  /** Upsert by id. */
  saveAttempt(a: AttemptRecord): Promise<void>;
  /** Newest first. */
  listAttempts(): Promise<AttemptRecord[]>;
}

export class MemoryPracticeStore implements PracticeStore {
  readonly backend = MEMORY_BACKEND;
  private readonly problems = new Map<string, ProblemRecord>();
  private readonly attempts = new Map<string, AttemptRecord>();

  async saveProblem(p: ProblemRecord) {
    this.problems.set(p.id, structuredClone(p));
  }
  async saveProblems(ps: readonly ProblemRecord[]) {
    for (const p of ps) this.problems.set(p.id, structuredClone(p));
  }
  async listProblems() {
    return [...this.problems.values()].map((p) => structuredClone(p));
  }
  async saveAttempt(a: AttemptRecord) {
    this.attempts.set(a.id, structuredClone(a));
  }
  async listAttempts() {
    return [...this.attempts.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).map((a) => structuredClone(a));
  }
}
