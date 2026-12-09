import { useEffect, useState } from "react";
import type { AiRuntimeStatus } from "../core/ai";
import type { CaptainModule } from "../core/module-contract";
import { isTauri, type SqliteStorageInfo, storageInfo } from "../core/records";
import { useServices } from "../core/services";

declare const __Captain_VERSION__: string;

/**
 * About / diagnostics page (doc 08 Hour 1–3). Shows only non-sensitive facts:
 * no user content, file paths or identifiers (doc 06 §6).
 */
export function Diagnostics({ modules }: { modules: readonly CaptainModule[] }) {
  const { storage, search, ai } = useServices();
  const [aiStatus, setAiStatus] = useState<AiRuntimeStatus | null>(null);
  const [reindex, setReindex] = useState<{ busy: boolean; message: string | null }>({ busy: false, message: null });
  const rebuild = async () => {
    setReindex({ busy: true, message: null });
    try {
      const n = await search.rebuild();
      setReindex({ busy: false, message: `Search index rebuilt: ${n} saved item${n === 1 ? "" : "s"} indexed.` });
    } catch (e) {
      setReindex({ busy: false, message: `Rebuild failed: ${e instanceof Error ? e.message : String(e)}` });
    }
  };
  const [db, setDb] = useState<SqliteStorageInfo | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);
  useEffect(() => {
    void ai.status().then(setAiStatus, (e: unknown) => setAiStatus({ available: false, provider: "none", endpoint: "http://127.0.0.1:11434", version: null, models: [], error: String(e) }));
  }, [ai]);
  useEffect(() => {
    if (!isTauri()) return;
    storageInfo().then(setDb, (e: unknown) => setDbError(String(e)));
  }, []);
  const counts = modules.reduce<Record<string, number>>((acc, m) => ({ ...acc, [m.status]: (acc[m.status] ?? 0) + 1 }), {});

  const rows: [string, string][] = [
    ["Version", __Captain_VERSION__],
    ["Build", import.meta.env.MODE],
    ["Host", isTauri() ? "Captain desktop app (Tauri)" : "Browser only: data is not saved (run the desktop app to save)"],
    ["Storage", `${storage.kind}: ${storage.description}`],
    ...(isTauri()
      ? ([
          [
            "Database",
            db
              ? `SQLite ${db.sqliteVersion}, schema v${db.schemaVersion}, ${db.journalMode.toUpperCase()} journal, ${db.encrypted ? "encrypted" : "not encrypted"}`
              : dbError
                ? `Unavailable: ${dbError}`
                : "Checking…",
          ],
        ] as [string, string][])
      : []),
    [
      "Data persists after closing",
      storage.persistent ? "Yes, inside your encrypted SQLCipher vault" : "No",
    ],
    [
      "Search",
      isTauri()
        ? "Full-text index (SQLite FTS5, encrypted with the vault) of saved problems, books, Putnam problems, price datasets, backtest runs, walk-forward tests, paper portfolios and experiments."
        : "Searches the in-memory items of this session",
    ],
    [
      "Local AI runtime",
      !aiStatus
        ? "Checking…"
        : aiStatus.available
          ? `Ollama ${aiStatus.version ?? ""} (${aiStatus.endpoint}) · ${aiStatus.models.length} model${aiStatus.models.length === 1 ? "" : "s"} installed`
          : aiStatus.error ?? "Not connected",
    ],
    ["Cloud AI", "Disabled. Captain has no cloud AI route."],
    ["Network use by Captain features", "None"],
    ["Telemetry", "None"],
  ];

  return (
    <div className="module">
      <header>
        <h1>Diagnostics</h1>
        <p className="muted">What this build can and cannot do. Contains no personal data.</p>
      </header>
      <section className="panel">
        <table className="table">
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k}>
                <th scope="row">{k}</th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="measure-bar search-rebuild">
          <button onClick={() => void rebuild()} disabled={reindex.busy}>
            {reindex.busy ? "Rebuilding…" : "Rebuild search index"}
          </button>
          <span className="muted">Rebuilds the index from your saved items. Nothing else is changed.</span>
        </div>
        {reindex.message && (
          <p className="notice" role="status">
            {reindex.message}
          </p>
        )}
      </section>
      <section className="panel">
        <h2>Environments</h2>
        <p className="muted">
          {Object.entries(counts)
            .map(([status, n]) => `${n} ${status}`)
            .join(" · ")}
        </p>
        <table className="table">
          <thead>
            <tr>
              <th>#</th>
              <th>Environment</th>
              <th>Status</th>
              <th>Roadmap phase</th>
            </tr>
          </thead>
          <tbody>
            {modules.map((m) => (
              <tr key={m.id}>
                <td>{m.number}</td>
                <td>{m.title}</td>
                <td>
                  <span className={`badge ${m.status}`}>{m.status}</span>
                </td>
                <td>{m.phase}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
