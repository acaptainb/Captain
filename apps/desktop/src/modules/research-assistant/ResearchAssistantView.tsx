import { type FormEvent, useEffect, useState } from "react";
import type { AiRuntimeStatus } from "../../core/ai";
import { toNavigateTarget, useNavigateItem } from "../../core/focus";
import { unmarked } from "../../core/search";
import { useServices } from "../../core/services";
import { buildCitations, buildResearchMessages, rankCitationsHybrid, type ResearchCitation } from "./research";

export function ResearchAssistantView() {
  const { search, ai } = useServices();
  const navigate = useNavigateItem();
  const [question, setQuestion] = useState("");
  const [citations, setCitations] = useState<ResearchCitation[]>([]);
  const [answer, setAnswer] = useState<string | null>(null);
  const [streaming, setStreaming] = useState("");
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [embedModel, setEmbedModel] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<AiRuntimeStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  useEffect(() => {
    void ai.status().then(setAiStatus, () => setAiStatus(null));
  }, [ai]);

  const ask = async (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    setError(null);
    setAnswer(null);
    setModelUsed(null);
    setEmbedModel(null);
    setStreaming("");
    setBusy(true);
    try {
      const hits = await search.search(q, 16);
      let cites = buildCitations(hits, 6);
      if (hits.length > 0 && ai.embed) {
        try {
          const texts = [q, ...hits.map((h) => `${unmarked(h.title)}\n${unmarked(h.snippet)}`)];
          const emb = await ai.embed(texts);
          if (emb && emb.vectors.length >= hits.length + 1) {
            cites = rankCitationsHybrid(hits, emb.vectors[0]!, emb.vectors.slice(1), 6);
            setEmbedModel(emb.model);
          }
        } catch {
          // Pure FTS5 fallback remains active when embeddings are unavailable.
        }
      }
      setCitations(cites);
      setHasSearched(true);

      let acc = "";
      const res = await ai.chat(
        {
          capability: "long_context_synthesis",
          messages: buildResearchMessages(q, cites),
        },
        (delta) => {
          acc += delta;
          setStreaming(acc);
        },
      );
      setAnswer(res.content || acc);
      setModelUsed(res.model);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setStreaming("");
      setBusy(false);
    }
  };

  return (
    <div className="research-assistant">
      <section className="panel">
        <p className="muted">
          Searches your Knowledge Vault, books, problems, datasets, chess studies, and lab experiments via local FTS5 (MINDSCAPE is excluded),
          then synthesizes an answer using your local Ollama model with clickable citations.
        </p>
        {aiStatus && !aiStatus.available && (
          <p className="notice" role="status">
            Local AI offline ({aiStatus.error ?? "Ollama not reachable"}). FTS5 retrieval still shows matching sources.
          </p>
        )}
        <form onSubmit={(e) => void ask(e)} className="measure-bar">
          <input
            type="search"
            aria-label="Research question"
            placeholder="Ask a question across your saved library…"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={busy}
            style={{ flex: 1 }}
          />
          <button type="submit" className="primary" disabled={busy || !question.trim()}>
            {busy ? "Searching & synthesizing…" : "Ask library"}
          </button>
        </form>
      </section>

      {hasSearched && (
        <section className="panel">
          <h2>
            Retrieved sources ({citations.length}){embedModel ? <span className="muted"> · hybrid FTS5 + {embedModel}</span> : null}
          </h2>
          {citations.length === 0 ? (
            <p className="muted">No matching library items found for that query.</p>
          ) : (
            <ol className="research-citations">
              {citations.map((c) => (
                <li key={`${c.collection}/${c.id}`}>
                  <button
                    type="button"
                    className="link"
                    onClick={() => navigate?.(toNavigateTarget(c))}
                  >
                    <strong>[{c.index}] {c.title}</strong>
                  </button>{" "}
                  <span className="muted">({c.kind})</span>
                  {c.snippet && <p className="muted">{c.snippet}</p>}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {(streaming || answer || error) && (
        <section className="panel">
          <h2>
            Grounded answer {modelUsed ? <span className="muted">({modelUsed})</span> : null}
          </h2>
          {error && (
            <p className="errors" role="alert">
              {error}
            </p>
          )}
          {(streaming || answer) && <p className="research-answer">{streaming || answer}</p>}
        </section>
      )}
    </div>
  );
}
