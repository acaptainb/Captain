/**
 * Storage backend description, surfaced in Diagnostics and in module UIs so the
 * app never implies data is saved when it is not (doc 08 §7: honest status).
 */
export interface StorageBackendInfo {
  kind: "memory" | "sqlite";
  /** True only if data survives closing the app. */
  persistent: boolean;
  description: string;
}

export const MEMORY_BACKEND: StorageBackendInfo = {
  kind: "memory",
  persistent: false,
  description: "In-memory only. Data is lost when the window closes; saving needs the Captain desktop app.",
};

/** Desktop app: local SQLite (D-039). Honest about encryption (doc 06). */
export const SQLITE_BACKEND: StorageBackendInfo = {
  kind: "sqlite",
  persistent: true,
  description: "Saved on this computer in a local SQLite database in your user app-data folder. Not encrypted yet.",
};

/** Deliberately not saved in the desktop app until the encrypted vault exists (doc 06, D-039). */
export const MEMORY_UNTIL_VAULT: StorageBackendInfo = {
  kind: "memory",
  persistent: false,
  description: "Kept in memory on purpose: imported documents and free-form writing are not saved until the encrypted vault exists.",
};
