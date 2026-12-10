import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { AiRuntimeStatus } from "../../core/ai";
import { useServices } from "../../core/services";
import { noteFromDraft } from "../knowledge-vault/vault-notes";
import {
  buildMessages,
  type ChatTurn,
  deriveThreadTitle,
  exportThreadJson,
  MINDSCAPE_MODES,
  type MindscapeMode,
  type MindscapeThread,
  modeSpec,
  promoteTurnToVaultNoteDraft,
} from "./mindscape";

const newId = () => crypto.randomUUID();

/**
 * MINDSCAPE — Private local companion (doc 03 §13, Sprint D).
 *
 * Persists threads inside SQLCipher by default (strictly excluded from Ctrl+K
 * Search and Research Assistant), provides a per-chat "Ephemeral (session-only)"
 * toggle, isolates Scenario Studio fictional worlds per thread, and allows explicit
 * opt-in promotion of individual insights to the Knowledge Vault.
 */
export function MindscapeView() {
  const { ai, mindscape, vaultNotes } = useServices();
  const [status, setStatus] = useState<AiRuntimeStatus | null>(null);
  const [mode, setMode] = useState<MindscapeMode>("companion");
  const [preferredModel, setPreferredModel] = useState("");
  const [threads, setThreads] = useState<MindscapeThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [ephemeral, setEphemeral] = useState(() => !mindscape.backend.persistent);
  const [ephemeralTurns, setEphemeralTurns] = useState<Record<MindscapeMode, ChatTurn[]>>({
    freeflow: [],
    companion: [],
    scenario: [],
    focus: [],
    reflection: [],
  });
  const [worldName, setWorldName] = useState("");
  const [worldBrief, setWorldBrief] = useState("");
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refreshStatus = useCallback(() => {
    void ai.status().then(setStatus, (e: unknown) => {
      setStatus({ available: false, provider: "none", endpoint: "http://127.0.0.1:11434", version: null, models: [], error: String(e) });
    });
  }, [ai]);

  const reloadThreads = useCallback(async () => {
    const all = await mindscape.listThreads();
    setThreads(all);
  }, [mindscape]);

  useEffect(() => {
    refreshStatus();
    void reloadThreads();
  }, [refreshStatus, reloadThreads]);

  const spec = modeSpec(mode);
  const modeThreads = threads.filter((t) => t.mode === mode);
  const activeSaved = !ephemeral && activeThreadId ? modeThreads.find((t) => t.id === activeThreadId) ?? null : null;
  const turns = ephemeral ? ephemeralTurns[mode] : activeSaved?.turns ?? [];

  const selectMode = (nextMode: MindscapeMode) => {
    setMode(nextMode);
    setNotice(null);
    setError(null);
    if (!ephemeral) {
      const firstInMode = threads.find((t) => t.mode === nextMode);
      setActiveThreadId(firstInMode?.id ?? null);
      setWorldName(firstInMode?.worldName ?? "");
      setWorldBrief(firstInMode?.worldBrief ?? "");
    }
  };

  const openSavedThread = (t: MindscapeThread) => {
    setEphemeral(false);
    setMode(t.mode);
    setActiveThreadId(t.id);
    setWorldName(t.worldName ?? "");
    setWorldBrief(t.worldBrief ?? "");
    setNotice(null);
    setError(null);
  };

  const startNewChat = (asEphemeral: boolean) => {
    setNotice(null);
    setError(null);
    setEphemeral(asEphemeral);
    if (asEphemeral) {
      setEphemeralTurns((prev) => ({ ...prev, [mode]: [] }));
    } else {
      setActiveThreadId(null);
      if (mode === "scenario") {
        setWorldName("");
        setWorldBrief("");
      }
    }
  };

  const persistTurns = async (nextTurns: ChatTurn[], firstText?: string): Promise<MindscapeThread> => {
    const now = new Date().toISOString();
    const base = activeSaved;
    const thread: MindscapeThread = {
      id: base?.id ?? newId(),
      mode,
      title: base?.title ?? deriveThreadTitle(mode, firstText ?? "", worldName),
      worldName: mode === "scenario" ? worldName.trim() || null : null,
      worldBrief: mode === "scenario" ? worldBrief.trim() || null : null,
      turns: nextTurns,
      createdAt: base?.createdAt ?? now,
      updatedAt: now,
    };
    await mindscape.saveThread(thread);
    setActiveThreadId(thread.id);
    await reloadThreads();
    return thread;
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setError(null);
    setNotice(null);
    const userTurn: ChatTurn = { id: newId(), role: "user", content: text };
    const nextHistory = [...turns, userTurn];

    if (ephemeral) {
      setEphemeralTurns((prev) => ({ ...prev, [mode]: nextHistory }));
    } else {
      await persistTurns(nextHistory, text);
    }

    setDraft("");
    setBusy(true);
    setStreaming("");
    try {
      let acc = "";
      const res = await ai.chat(
        {
          capability: "conversation_mindscape",
          messages: buildMessages(mode, turns, text, mode === "scenario" ? { worldName, worldBrief } : undefined),
          preferredModel: preferredModel || null,
        },
        (chunk) => {
          acc += chunk;
          setStreaming(acc);
        },
      );
      const reply: ChatTurn = { id: newId(), role: "assistant", content: res.content || acc, model: res.model };
      const finalTurns = [...nextHistory, reply];
      if (ephemeral) {
        setEphemeralTurns((prev) => ({ ...prev, [mode]: finalTurns }));
      } else {
        await persistTurns(finalTurns, text);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setStreaming("");
      setBusy(false);
    }
  };

  const deleteSaved = async (id: string) => {
    await mindscape.deleteThread(id);
    if (activeThreadId === id) {
      setActiveThreadId(null);
      setWorldName("");
      setWorldBrief("");
    }
    await reloadThreads();
    setNotice("Deleted encrypted thread from MINDSCAPE vault.");
  };

  const exportActive = () => {
    const thread: MindscapeThread = activeSaved ?? {
      id: "ephemeral-session",
      mode,
      title: `${spec.label} (session export)`,
      worldName: mode === "scenario" ? worldName.trim() || null : null,
      worldBrief: mode === "scenario" ? worldBrief.trim() || null : null,
      turns,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const json = exportThreadJson(thread);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mindscape-${mode}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice("Exported MINDSCAPE thread as JSON.");
  };

  const promoteTurn = async (turn: ChatTurn) => {
    const draftNote = promoteTurnToVaultNoteDraft(mode, turn.content, activeSaved?.title ?? `${spec.label} note`);
    const created = noteFromDraft(draftNote, newId(), new Date());
    if (!created.ok) {
      setError(created.errors.join("; "));
      return;
    }
    await vaultNotes.saveNote(created.note);
    setNotice(`Saved selected insight to Knowledge Vault ("${created.note.title}").`);
  };

  const toggleEphemeral = (checked: boolean) => {
    setEphemeral(checked);
    setNotice(null);
    if (!checked) {
      const first = modeThreads[0] ?? null;
      setActiveThreadId(first?.id ?? null);
      setWorldName(first?.worldName ?? "");
      setWorldBrief(first?.worldBrief ?? "");
    }
  };

  return (
    <div className="mindscape">
      <section className="panel">
        <div className="measure-bar">
          <span>
            {ephemeral ? (
              <>
                <strong>Session-only memory:</strong> conversations stay in memory and are not saved to disk.
              </>
            ) : (
              <>
                <strong>Encrypted thread memory ({mindscape.backend.persistent ? "SQLCipher" : "session store"}):</strong> saved chats stay private to MINDSCAPE and are excluded from Ctrl+K Search and Research Assistant.
              </>
            )}
          </span>
          <label className="check">
            <input type="checkbox" checked={ephemeral} onChange={(e) => toggleEphemeral(e.target.checked)} disabled={busy} />
            Ephemeral (session-only)
          </label>
          <button type="button" onClick={refreshStatus} disabled={busy}>
            Refresh local AI
          </button>
        </div>
        {!status ? (
          <p className="muted">Checking local Ollama runtime…</p>
        ) : !status.available ? (
          <p className="notice" role="status">
            Local AI offline ({status.error ?? "Ollama not detected at 127.0.0.1:11434"}). Start Ollama locally and refresh.
          </p>
        ) : status.models.length === 0 ? (
          <p className="notice" role="status">
            Ollama {status.version ?? ""} is running, with 0 models installed. Run <code>ollama pull &lt;model&gt;</code> in a terminal, then refresh.
          </p>
        ) : (
          <div className="measure-bar">
            <span className="muted">
              Ollama {status.version ?? ""} · {status.models.length} local model{status.models.length === 1 ? "" : "s"} ready
            </span>
            <label>
              Model{" "}
              <select aria-label="Local model" value={preferredModel} onChange={(e) => setPreferredModel(e.target.value)}>
                <option value="">Auto (capability router)</option>
                {status.models.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="tabs" role="tablist" aria-label="MINDSCAPE mode">
          {MINDSCAPE_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              className={mode === m.id ? "primary" : undefined}
              onClick={() => selectMode(m.id)}
              disabled={busy}
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="muted">
          {spec.description}
          {spec.fictional && " (Isolated fictional context.)"}
        </p>

        {!ephemeral && (
          <div className="measure-bar" style={{ marginBottom: "0.75rem" }}>
            <label>
              Saved threads ({modeThreads.length}){" "}
              <select
                aria-label="Saved MINDSCAPE thread"
                value={activeSaved?.id ?? ""}
                onChange={(e) => {
                  const found = modeThreads.find((t) => t.id === e.target.value);
                  if (found) openSavedThread(found);
                  else startNewChat(false);
                }}
                disabled={busy}
              >
                <option value="">New saved thread</option>
                {modeThreads.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.turns.length} turns)
                  </option>
                ))}
              </select>
            </label>
            <button type="button" onClick={() => startNewChat(false)} disabled={busy}>
              New thread
            </button>
            {activeSaved && (
              <button type="button" onClick={() => void deleteSaved(activeSaved.id)} disabled={busy}>
                Delete thread
              </button>
            )}
          </div>
        )}

        {mode === "scenario" && (
          <div className="cp-example-grid" style={{ marginBottom: "0.75rem" }}>
            <label className="block">
              World / setting name
              <input
                type="text"
                aria-label="Scenario world name"
                placeholder="e.g. Alder Bay (isolated fictional world)"
                value={worldName}
                onChange={(e) => setWorldName(e.target.value)}
                disabled={busy}
              />
            </label>
            <label className="block">
              World premise / rules
              <input
                type="text"
                aria-label="Scenario world premise"
                placeholder="Fictional constraints kept separate from personal memory"
                value={worldBrief}
                onChange={(e) => setWorldBrief(e.target.value)}
                disabled={busy}
              />
            </label>
          </div>
        )}

        <div className="mindscape-thread" aria-live="polite">
          {turns.length === 0 && !streaming ? (
            <p className="muted">
              {ephemeral ? `Start a temporary session in ${spec.label} mode.` : `Start an encrypted ${spec.label} thread (never indexed by Search).`}
            </p>
          ) : (
            turns.map((t) => (
              <div key={t.id} className={`mindscape-turn ${t.role}`}>
                <div className="measure-bar muted">
                  <span>
                    <strong>{t.role === "user" ? "You" : "MINDSCAPE"}</strong>
                    {t.model ? ` · ${t.model}` : ""}
                  </span>
                  <button type="button" className="link" onClick={() => void promoteTurn(t)}>
                    Save to Knowledge Vault
                  </button>
                </div>
                <p>{t.content}</p>
              </div>
            ))
          )}
          {streaming && (
            <div className="mindscape-turn assistant">
              <div className="muted">
                <strong>MINDSCAPE</strong> · streaming…
              </div>
              <p>{streaming}</p>
            </div>
          )}
        </div>

        {notice && (
          <p className="notice mindscape-notice" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="errors" role="alert">
            {error}
          </p>
        )}

        <form onSubmit={(e) => void send(e)} className="mindscape-compose">
          <textarea
            aria-label="Message"
            rows={3}
            placeholder={`Write in ${spec.label} mode…`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            disabled={busy}
          />
          <div className="actions">
            <button type="submit" className="primary" disabled={busy || !draft.trim()}>
              {busy ? "Generating locally…" : "Send"}
            </button>
            {turns.length > 0 && (
              <>
                <button type="button" disabled={busy} onClick={exportActive}>
                  Export JSON
                </button>
                {ephemeral && (
                  <button type="button" disabled={busy} onClick={() => startNewChat(true)}>
                    Clear session
                  </button>
                )}
              </>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
