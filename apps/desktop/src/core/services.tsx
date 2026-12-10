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
import { type ChessStore, MemoryChessStore } from "../modules/chess-strategy/chess-store";
import { MemoryVaultNotesStore, type VaultNotesStore } from "../modules/knowledge-vault/vault-store";
import { MemoryMissionStore, type MissionStore, SqliteMissionStore } from "../shared/mission/mission-store";
import { MemoryRecallStore, type RecallStore, SqliteRecallStore } from "../shared/recall/recall-store";
import { MemoryMindscapeStore, type MindscapeStore, SqliteMindscapeStore } from "../modules/mindscape/mindscape-store";
import { SqliteChessStore, SqliteCognitiveStore, SqliteDrillHistoryStore, SqlitePhysicsStore, SqlitePracticeStore, SqlitePutnamStore, SqliteQuantStore, SqliteQuantumStore, SqliteReaderStore, SqliteVaultNotesStore } from "./sqlite-stores";
import { MEMORY_BACKEND, SQLITE_BACKEND, type StorageBackendInfo } from "./storage";
import { MemorySettingsStore, type SettingsStore, SqliteSettingsStore } from "./app-settings";
import { JobManager, MemoryJobStore, SqliteJobStore } from "./jobs";
import { browserWorkerFactory } from "./worker-factory";
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { type AiService, OllamaTauriAiService, UnavailableAiService } from "./ai";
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
  vaultNotes: VaultNotesStore;
  chess: ChessStore;
  recall: RecallStore;
  mission: MissionStore;
  mindscape: MindscapeStore;
  settings: SettingsStore;
  jobs: JobManager;
  /** Library-wide search over saved, non-sensitive items (D-048). */
  search: SearchService;
  /** Local-only AI runtime adapter (Ollama on loopback, doc 05). */
  ai: AiService;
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
    "knowledge-vault": stores.vaultNotes,
    "chess-strategy": stores.chess,
    mindscape: stores.mindscape,
  };
  return { storage, ...stores, backendFor: (id) => byModule[id]?.backend ?? null };
}

/** Plain browser (development, e2e tests): everything in memory. */
export function createBrowserServices(): CaptainServices {
  const practice = new MemoryPracticeStore();
  const putnam = new MemoryPutnamStore();
  const reader = new MemoryReaderStore();
  const quant = new MemoryQuantStore();
  const quantum = new MemoryQuantumStore();
  const physics = new MemoryPhysicsStore();
  const vaultNotes = new MemoryVaultNotesStore();
  const chess = new MemoryChessStore();
  return withLookup(MEMORY_BACKEND, {
    drillHistory: new MemoryDrillHistoryStore(),
    practice,
    putnam,
    reader,
    quant,
    quantum,
    physics,
    cognitive: new MemoryCognitiveStore(),
    vaultNotes,
    chess,
    recall: new MemoryRecallStore(),
    mission: new MemoryMissionStore(),
    mindscape: new MemoryMindscapeStore(),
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
      "reader-books": () => reader.listBooks(),
      "putnam-problems": () => putnam.listProblems(),
      "vault-notes": () => vaultNotes.listNotes(),
      "chess-games": () => chess.listGames(),
    }),
    ai: new UnavailableAiService(),
  });
}

/**
 * Desktop app: all stores (including Reader, Putnam, Knowledge Vault, Chess,
 * and encrypted EPUB originals) persist inside the SQLCipher vault (doc 06, D-039, D-045).
 */
export function createDesktopServices(): CaptainServices {
  return withLookup(SQLITE_BACKEND, {
    drillHistory: new SqliteDrillHistoryStore(),
    practice: new SqlitePracticeStore(),
    putnam: new SqlitePutnamStore(),
    reader: new SqliteReaderStore(),
    quant: new SqliteQuantStore(),
    quantum: new SqliteQuantumStore(),
    physics: new SqlitePhysicsStore(),
    cognitive: new SqliteCognitiveStore(),
    vaultNotes: new SqliteVaultNotesStore(),
    chess: new SqliteChessStore(),
    recall: new SqliteRecallStore(),
    mission: new SqliteMissionStore(),
    mindscape: new SqliteMindscapeStore(),
    settings: new SqliteSettingsStore(),
    jobs: new JobManager(new SqliteJobStore(), browserWorkerFactory),
    search: new SqliteSearchService(tauriInvoke as Invoke),
    ai: new OllamaTauriAiService(tauriInvoke as Invoke),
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
