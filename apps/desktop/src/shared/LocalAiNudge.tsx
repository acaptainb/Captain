import { useState } from "react";
import type { AiCapability, AiMessage } from "../core/ai";
import { useServices } from "../core/services";

/**
 * Optional local-AI exploratory nudge embedded below HintLadderPanel in
 * Competitive Programming and Putnam. Strictly Socratic: never leaks topics when
 * no-spoiler mode is on and never outputs full solutions or complete code.
 */
export function LocalAiNudge({
  capability,
  noSpoiler,
  buildMessages,
}: {
  capability: Extract<AiCapability, "programming_hinting" | "putnam_hinting">;
  noSpoiler: boolean;
  buildMessages: () => AiMessage[];
}) {
  const { ai } = useServices();
  const [reply, setReply] = useState("");
  const [model, setModel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const askNudge = async () => {
    setBusy(true);
    setError(null);
    setReply("");
    setModel(null);
    try {
      const result = await ai.chat(
        {
          capability,
          messages: buildMessages(),
          temperature: 0.3,
        },
        (delta) => setReply((prev) => prev + delta),
      );
      setReply(result.content);
      setModel(result.model);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ai-nudge">
      <div className="actions">
        <button type="button" onClick={() => void askNudge()} disabled={busy}>
          {busy ? "Thinking locally…" : "Ask local AI for an exploratory nudge"}
        </button>
        {model && <span className="muted">Local model: {model}</span>}
      </div>
      <p className="muted">
        {noSpoiler
          ? "No-spoiler mode active: asks only Socratic questions and avoids naming topic tags or full solutions."
          : "Socratic mode: suggests a gentle next check without dumping the complete solution."}
      </p>
      {error && (
        <p className="notice" role="status">
          {error}
        </p>
      )}
      {reply && (
        <div className="mindscape-turn" aria-live="polite">
          <strong>Local AI nudge</strong>
          <p>{reply}</p>
        </div>
      )}
    </div>
  );
}
