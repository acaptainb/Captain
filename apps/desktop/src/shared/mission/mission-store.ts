import { MEMORY_BACKEND, SQLITE_BACKEND, type StorageBackendInfo } from "../../core/storage";
import { type Invoke, RecordCollection } from "../../core/records";
import type { IfThenPlan, MissionTask } from "./mission";

export interface MissionStore {
  readonly backend: StorageBackendInfo;
  saveTask(t: MissionTask): Promise<void>;
  /** Saves several tasks together (e.g. after pinning). */
  saveTasks(ts: readonly MissionTask[]): Promise<void>;
  listTasks(): Promise<MissionTask[]>;
  deleteTask(id: string): Promise<void>;
  savePlan(p: IfThenPlan): Promise<void>;
  listPlans(): Promise<IfThenPlan[]>;
  deletePlan(id: string): Promise<void>;
}

export class MemoryMissionStore implements MissionStore {
  readonly backend: StorageBackendInfo = MEMORY_BACKEND;
  private tasks = new Map<string, MissionTask>();
  private plans = new Map<string, IfThenPlan>();
  async saveTask(t: MissionTask) {
    this.tasks.set(t.id, structuredClone(t));
  }
  async saveTasks(ts: readonly MissionTask[]) {
    for (const t of ts) this.tasks.set(t.id, structuredClone(t));
  }
  async listTasks() {
    return [...this.tasks.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((t) => structuredClone(t));
  }
  async deleteTask(id: string) {
    this.tasks.delete(id);
  }
  async savePlan(p: IfThenPlan) {
    this.plans.set(p.id, structuredClone(p));
  }
  async listPlans() {
    return [...this.plans.values()].sort((a, b) => a.time.localeCompare(b.time)).map((p) => structuredClone(p));
  }
  async deletePlan(id: string) {
    this.plans.delete(id);
  }
}

export class SqliteMissionStore implements MissionStore {
  readonly backend: StorageBackendInfo = SQLITE_BACKEND;
  private readonly tasks: RecordCollection<MissionTask>;
  private readonly plans: RecordCollection<IfThenPlan>;
  constructor(invoke?: Invoke) {
    this.tasks = new RecordCollection("mission-tasks", invoke);
    this.plans = new RecordCollection("mission-plans", invoke);
  }
  saveTask(t: MissionTask) {
    return this.tasks.put(t.id, t.createdAt, t);
  }
  saveTasks(ts: readonly MissionTask[]) {
    return this.tasks.putMany(ts.map((t) => ({ id: t.id, sortKey: t.createdAt, value: t })));
  }
  listTasks() {
    return this.tasks.list();
  }
  async deleteTask(id: string) {
    await this.tasks.delete(id);
  }
  savePlan(p: IfThenPlan) {
    return this.plans.put(p.id, p.time, p);
  }
  listPlans() {
    return this.plans.list();
  }
  async deletePlan(id: string) {
    await this.plans.delete(id);
  }
}
