import { useState } from "react";
import { type HintContent, type HintLevel, type HintPolicy, type LadderState, type LevelNames, checkReveal, nextLevel, provenanceLabel, reveal } from "./hint-ladder";
import { MathText } from "./MathText";

/**
 * Shared hint UI. The panel enforces the ladder rules (via hint-ladder.ts) and
 * labels provenance; the caller supplies hint text and persists the new state.
 */
export function HintLadderPanel({
  ladder,
  policy,
  levelNames,
  nowMono,
  getContent,
  onChange,
}: {
  ladder: LadderState;
  policy: HintPolicy;
  levelNames: LevelNames;
  /** Current monotonic time; the caller ticks it so cooldowns count down. */
  nowMono: number;
  getContent: (level: HintLevel) => HintContent | null;
  onChange: (next: LadderState) => void;
}) {
  const [confirmSpoiler, setConfirmSpoiler] = useState(false);
  const check = checkReveal(ladder, policy, nowMono, { confirmSpoiler });
  const level = nextLevel(ladder);

  const revealNext = () => {
    const t = performance.now();
    if (level === null || !checkReveal(ladder, policy, t, { confirmSpoiler }).ok) return;
    onChange(reveal(ladder, policy, getContent(level), t, new Date(), { confirmSpoiler }));
    setConfirmSpoiler(false);
  };

  return (
    <div className="hints">
      <h3>Hints</h3>
      {ladder.revealed.length === 0 && <p className="muted">No hints used yet. Hints come one level at a time.</p>}
      <ol className="hint-list">
        {ladder.revealed.map((h) => (
          <li key={h.level}>
            <strong>{levelNames[h.level]}</strong>
            <MathText className="hint-text" text={h.text} />
            {h.url && (
              <a href={h.url} target="_blank" rel="noreferrer noopener">
                {h.url} ↗
              </a>
            )}
            <p className="provenance">{provenanceLabel(h.provenance)}</p>
          </li>
        ))}
      </ol>
      {level === null ? (
        <p className="muted">All hint levels used.</p>
      ) : (
        <>
          {!check.ok && check.reason === "spoiler-locked" && (
            <label className="check">
              <input type="checkbox" checked={confirmSpoiler} onChange={(e) => setConfirmSpoiler(e.target.checked)} />I want the full solution
            </label>
          )}
          <button onClick={revealNext} disabled={!check.ok}>
            Reveal hint {level}: {levelNames[level]}
            {!check.ok && check.reason === "cooldown" && ` (in ${Math.ceil(check.waitMs / 1000)} s)`}
          </button>
        </>
      )}
    </div>
  );
}
