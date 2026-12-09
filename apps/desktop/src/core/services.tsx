import { createContext, type ReactNode, useContext } from "react";
import { type DrillHistoryStore, MemoryDrillHistoryStore } from "../modules/math-gym/history-store";
import { MemoryPracticeStore, type PracticeStore } from "../modules/programming-academy/practice-store";
import { MemoryPutnamStore, type PutnamStore } from "../modules/putnam-academy/putnam-store";
import { MemoryReaderStore, type ReaderStore } from "../modules/reader/reader-store";
import { MemoryQuantStore, type QuantStore } from "../modules/quant-lab/quant-store";
import { MemoryQuantumStore, type QuantumStore } from "../modules/quantum-studio/quantum-store";
import { MemoryPhysicsStore, type PhysicsStore } from "../modules/physics-lab/physics-store";
import { type CognitiveStore, MemoryCognitiveStore } from "../modules/cognitive-training/cognitive-store";
import { isTauri } from "./records";
import { SqliteCognitiveStore, SqliteDrillHistoryStore, SqlitePhysicsStore, SqlitePracticeStore, SqliteQuantStore, SqliteQuantumStore } from "./sqlite-stores";
import { MEMORY_BACKEND, MEMORY_UNTIL_VAULT, SQLITE_BACKEND, type StorageBackendInfo } from "./storage";
import { MemorySettingsStore, type SettingsStore, SqliteSettingsStore } from "./app-settings";
import { JobManager, MemoryJobStore, SqliteJobStore } from "./jobs";
import { browserWorkerFactory } from "./worker-factory";
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { type Invoke, MemorySearchService, type SearchService, SqliteSearchService } from "./search";

/**
 * Shared services handed to modules (the "ModuleContext" of doc 02 §4).
 * Modules get services from here instead of constructing their own, so the
 * Tauri/SQLite implementations can be swapped in at one place.
 */
export interface CaptainServices {
  /** Overall storage: SQLite in the desktop app, memory in a plain browser. */
  storage: StorageBackendInfo;
  /** Where a given module's data lives (null for modules without data yet). */
  backendFor(moduleId: string): StorageBackendInfo | null;
  drillHistory: DrillHistoryStore;
  practice: PracticeStore;
  putnam: PutnamStore;
  reader: ReaderStore;
  quant: QuantStore;
  quantum: QuantumStore;
  physics: PhysicsStore;
  cognitive: CognitiveStore;
  settings: SettingsStore;
  jobs: JobManager;
  /** Library-wide search over saved, non-sensitive items (D-048). */
  search: SearchService;
}

type Stores = Omit<CaptainServices, "storage" | "backendFor">;

function withLookup(storage: StorageBackendInfo, stores: Stores): CaptainServices {
  const byModule: Record<string, { backend: StorageBackendInfo }> = {
    "math-gym": stores.drillHistory,
    "programming-academy": stores.practice,
    "putnam-academy": stores.putnam,
    reader: stores.reader,
    "quant-lab": stores.quant,
    "quantum-studio": stores.quantum,
    "physics-lab": stores.physics,
    "cognitive-training": stores.cognitive,
  };
  return { storage, ...stores, backendFor: (id) => byModule[id]?.backend ?? null };
}

/** Plain browser (development, e2e tests): everything in memory. */
export function createBrowserServices(): CaptainServices {
  const practice = new MemoryPracticeStore();
  const quant = new MemoryQuantStore();
  const quantum = new MemoryQuantumStore();
  const physics = new MemoryPhysicsStore();
  return withLookup(MEMORY_BACKEND, {
    drillHistory: new MemoryDrillHistoryStore(),
    practice,
    putnam: new MemoryPutnamStore(),
    reader: new MemoryReaderStore(),
    quant,
    quantum,
    physics,
    cognitive: new MemoryCognitiveStore(),
    settings: new MemorySettingsStore(),
    jobs: new JobManager(new MemoryJobStore(), browserWorkerFactory),
    search: new MemorySearchService({
      "cp-problems": () => practice.listProblems(),
      "quant-datasets": () => quant.listDatasets(),
      "quant-runs": () => quant.listRuns(),
      "quant-walkforward": () => quant.listWalkForwards(),
      "quant-portfolios": () => quant.listPortfolios(),
      "quantum-experiments": () => quantum.listExperiments(),
      "physics-experiments": () => physics.listExperiments(),
    }),
  });
}

/**
 * Desktop app: structured practice and experiment data goes to SQLite.
 * Imported documents (Reader) and free-form proof writing (Putnam) stay in
 * memory until the encrypted vault exists (doc 06, D-039).
 */
class VaultPendingReaderStore extends MemoryReaderStore {
  override readonly backend = MEMORY_UNTIL_VAULT;
}
class VaultPendingPutnamStore extends MemoryPutnamStore {
  override readonly backend = MEMORY_UNTIL_VAULT;
}

export function createDesktopServices(): CaptainServices {
  return withLookup(SQLITE_BACKEND, {
    drillHistory: new SqliteDrillHistoryStore(),
    practice: new SqlitePracticeStore(),
    putnam: new VaultPendingPutnamStore(),
    reader: new VaultPendingReaderStore(),
    quant: new SqliteQuantStore(),
    quantum: new SqliteQuantumStore(),
    physics: new SqlitePhysicsStore(),
    cognitive: new SqliteCognitiveStore(),
    settings: new SqliteSettingsStore(),
    jobs: new JobManager(new SqliteJobStore(), browserWorkerFactory),
    search: new SqliteSearchService(tauriInvoke as Invoke),
  });
}

export const createServices = (): CaptainServices => (isTauri() ? createDesktopServices() : createBrowserServices());

const ServicesContext = createContext<CaptainServices | null>(null);

export function ServicesProvider({ services, children }: { services: CaptainServices; children: ReactNode }) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

export function useServices(): CaptainServices {
  const s = useContext(ServicesContext);
  if (!s) throw new Error("useServices() called outside <ServicesProvider>");
  return s;
}
