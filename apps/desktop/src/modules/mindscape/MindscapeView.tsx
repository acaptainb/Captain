import { type FormEvent, useEffect, useState } from "react";
import type { AiRuntimeStatus } from "../../core/ai";
import { useServices } from "../../core/services";
import { buildMessages, type ChatTurn, MINDSCAPE_MODES, type MindscapeMode, modeSpec } from "./mindscape";

const newId = () => crypto.randomUUID();

/**
 * MINDSCAPE local text conversation slice (doc 03 §13, sprint item 11).
 * Session-only memory by default; calls only the local AI service (Ollama).
 */
export function MindscapeView() {
  const { ai } = useServices();
  const [status, setStatus] = useState<AiRuntimeStatus | null>(null);
  const [mode, setMode] = useState<MindscapeMode>("companion");
  const [preferredModel, setPreferredModel] = useState("");
  const [turnsByMode, setTurnsByMode] = useState<Record<MindscapeMode, ChatTurn[]>>({
    freeflow: [],
    companion: [],
    scenario: [],
    focus: [],
    reflection: [],
  });
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshStatus = () => {
    void ai.status().then(setStatus, (e: unknown) => {
      setStatus({ available: false, provider: "none", endpoint: "http://127.0.0.1:11434", version: null, models: [], error: String(e) });
    });
  };

  useEffect(() => {
    refreshStatus();
  }, [ai]);

  const spec = modeSpec(mode);
  const turns = turnsByMode[mode];

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setError(null);
    const userTurn: ChatTurn = { id: newId(), role: "user", content: text };
    const nextHistory = [...turns, userTurn];
    setTurnsByMode((prev) => ({ ...prev, [mode]: nextHistory }));
    setDraft("");
    setBusy(true);
    setStreaming("");
    try {
      let acc = "";
      const res = await ai.chat(
        {
          capability: "conversation_mindscape",
          messages: buildMessages(mode, turns, text),
          preferredModel: preferredModel || null,
        },
        (chunk) => {
          acc += chunk;
          setStreaming(acc);
        },
      );
      const reply: ChatTurn = { id: newId(), role: "assistant", content: res.content || acc, model: res.model };
      setTurnsByMode((prev) => ({ ...prev, [mode]: [...nextHistory, reply] }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setStreaming("");
      setBusy(false);
    }
  };

  return (
    <div className="mindscape">
      <section className="panel">
        <div className="measure-bar">
          <span>
            <strong>Session-only memory:</strong> conversations stay in memory and are not saved to disk.
          </span>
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
              onClick={() => setMode(m.id)}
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

        <div className="mindscape-thread" aria-live="polite">
          {turns.length === 0 && !streaming ? (
            <p className="muted">Start a private local session in {spec.label} mode.</p>
          ) : (
            turns.map((t) => (
              <div key={t.id} className={`mindscape-turn ${t.role}`}>
                <div className="muted">
                  <strong>{t.role === "user" ? "You" : "MINDSCAPE"}</strong>
                  {t.model ? ` · ${t.model}` : ""}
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
              <button type="button" disabled={busy} onClick={() => setTurnsByMode((prev) => ({ ...prev, [mode]: [] }))}>
                Clear session
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
