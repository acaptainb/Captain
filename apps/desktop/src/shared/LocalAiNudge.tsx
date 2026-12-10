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
  critiqueLabel,
  buildCritiqueMessages,
}: {
  capability: Extract<AiCapability, "programming_hinting" | "putnam_hinting">;
  noSpoiler: boolean;
  buildMessages: () => AiMessage[];
  critiqueLabel?: string;
  buildCritiqueMessages?: () => AiMessage[];
}) {
  const { ai } = useServices();
  const [reply, setReply] = useState("");
  const [replyKind, setReplyKind] = useState<"nudge" | "critique">("nudge");
  const [model, setModel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runPrompt = async (kind: "nudge" | "critique", messages: AiMessage[], temperature: number) => {
    setBusy(true);
    setError(null);
    setReply("");
    setReplyKind(kind);
    setModel(null);
    try {
      const result = await ai.chat(
        {
          capability,
          messages,
          temperature,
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
        <button type="button" onClick={() => void runPrompt("nudge", buildMessages(), 0.3)} disabled={busy}>
          {busy && replyKind === "nudge" ? "Thinking locally…" : "Ask local AI for an exploratory nudge"}
        </button>
        {buildCritiqueMessages && (
          <button type="button" onClick={() => void runPrompt("critique", buildCritiqueMessages(), 0.2)} disabled={busy}>
            {busy && replyKind === "critique" ? "Critiquing locally…" : (critiqueLabel ?? "Ask local AI for structured critique (exploratory)")}
          </button>
        )}
        {model && <span className="muted">Local model: {model}</span>}
      </div>
      <p className="muted">
        {noSpoiler
          ? "No-spoiler mode active: asks only Socratic questions and avoids naming topic tags or full solutions."
          : "Socratic mode: suggests gentle checks or gap critiques without dumping complete solutions or claiming formal proof verification."}
      </p>
      {error && (
        <p className="notice" role="status">
          {error}
        </p>
      )}
      {reply && (
        <div className="mindscape-turn" aria-live="polite">
          <strong>{replyKind === "critique" ? "Exploratory critique (unverified)" : "Local AI nudge"}</strong>
          <p>{reply}</p>
        </div>
      )}
    </div>
  );
}
