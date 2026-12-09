import { MEMORY_BACKEND, type StorageBackendInfo } from "../../core/storage";
import type { ProofWorkspace, PutnamProblem } from "./putnam";

/**
 * Persistence port for the Putnam Academy (future tables: putnam_problems,
 * proof_documents, proof_versions, proof_hints; doc 02 §8).
 */
export interface PutnamStore {
  readonly backend: StorageBackendInfo;
  /** Upsert by id. */
  saveProblem(p: PutnamProblem): Promise<void>;
  listProblems(): Promise<PutnamProblem[]>;
  /** Upsert by problemId (one workspace per problem). */
  saveWorkspace(w: ProofWorkspace): Promise<void>;
  getWorkspace(problemId: string): Promise<ProofWorkspace | null>;
  listWorkspaces(): Promise<ProofWorkspace[]>;
}

export class MemoryPutnamStore implements PutnamStore {
  readonly backend = MEMORY_BACKEND;
  private readonly problems = new Map<string, PutnamProblem>();
  private readonly workspaces = new Map<string, ProofWorkspace>();

  async saveProblem(p: PutnamProblem) {
    this.problems.set(p.id, structuredClone(p));
  }
  async listProblems() {
    return [...this.problems.values()].map((p) => structuredClone(p));
  }
  async saveWorkspace(w: ProofWorkspace) {
    this.workspaces.set(w.problemId, structuredClone(w));
  }
  async getWorkspace(problemId: string) {
    const w = this.workspaces.get(problemId);
    return w ? structuredClone(w) : null;
  }
  async listWorkspaces() {
    return [...this.workspaces.values()].map((w) => structuredClone(w));
  }
}
