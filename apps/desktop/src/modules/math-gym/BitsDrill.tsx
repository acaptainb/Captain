import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useServices } from "../../core/services";
import { createRecallItem } from "../../shared/recall/recall";
import { newSeed } from "../../shared/random";
import { BITS_DEFAULTS, bitsProblemAt, type BitsProblem, type BitsSettings, explain, parseBitsAnswer } from "./bits";
import { BitsSetup } from "./BitsSetup";

export interface BitsAnswered {
  problem: BitsProblem;
  given: string;
  correct: boolean;
  ms: number;
}

type Run = { seed: number; wallStart: Date; endsAt: number };

/**
 * Hex / binary / bitwise drill. Enter submits; every answer is recorded, and
 * missed problems are added to the Recall queue with an explanation.
 */
export function BitsDrill() {
  const { recall } = useServices();
  const [settings, setSettings] = useState<BitsSettings>(BITS_DEFAULTS);
  const [duration, setDuration] = useState(120);
  const [run, setRun] = useState<Run | null>(null);
  const [index, setIndex] = useState(0);
  const [shownAt, setShownAt] = useState(0);
  const [input, setInput] = useState("");
  const [answered, setAnswered] = useState<BitsAnswered[]>([]);
  const [now, setNow] = useState(() => performance.now());
  const [result, setResult] = useState<{ addedToRecall: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const finishing = useRef(false);

  const start = () => {
    const t = performance.now();
    finishing.current = false;
    setRun({ seed: newSeed(), wallStart: new Date(), endsAt: t + duration * 1000 });
    setIndex(0);
    setShownAt(t);
    setAnswered([]);
    setInput("");
    setResult(null);
    setNow(t);
  };

  useEffect(() => {
    if (!run || result) return;
    inputRef.current?.focus();
    const id = window.setInterval(() => setNow(performance.now()), 200);
    return () => window.clearInterval(id);
  }, [run, result]);

  // Round end: add misses to Recall once.
  useEffect(() => {
    if (!run || result || now < run.endsAt || finishing.current) return;
    finishing.current = true;
    const date = new Date();
    const items = answered
      .filter((a) => !a.correct)
      .map((a) =>
        createRecallItem(
          {
            id: `math-gym:bits:${a.problem.text}`,
            source: { moduleId: "math-gym", ref: a.problem.text },
            front: `${a.problem.text} = ?`,
            back: a.problem.answerText,
            note: explain(a.problem, settings.width),
            tags: ["bits", a.problem.category],
          },
          date,
        ),
      );
    void recall.addIfMissing(items).then(
      (addedToRecall) => setResult({ addedToRecall }),
      () => setResult({ addedToRecall: 0 }),
    );
  }, [now, run, result, answered, recall, settings.width]);

  const problem = run ? bitsProblemAt(run.seed, settings, index) : null;

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || !problem || !run || performance.now() >= run.endsAt) return;
    const value = parseBitsAnswer(input, problem.format);
    if (value === null) return;
    const t = performance.now();
    setAnswered((a) => [...a, { problem, given: input.trim(), correct: value === problem.answer, ms: t - shownAt }]);
    setIndex((i) => i + 1);
    setShownAt(t);
    setInput("");
  };

  if (run && result) return <BitsResults answered={answered} width={settings.width} addedToRecall={result.addedToRecall} onAgain={start} onSetup={() => setRun(null)} />;

  if (run && problem) {
    const format = problem.format === "hex" ? "hex (0x25 or 25)" : problem.format === "bin" ? "binary (0b1010 or 1010)" : "decimal";
    return (
      <section className="panel drill">
        <div className="drill-bar">
          <span>Time left: {Math.max(0, Math.ceil((run.endsAt - now) / 1000))}s</span>
          <span>Score: {answered.filter((a) => a.correct).length}</span>
        </div>
        <div className="drill-problem bits-problem" aria-live="polite">
          {problem.text} = ?
        </div>
        <input ref={inputRef} className="drill-input bits-input" aria-label="Answer" autoComplete="off" spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKeyDown} />
        <p className="muted">Answer in {format}. Enter submits.</p>
      </section>
    );
  }

  return <BitsSetup settings={settings} onSettings={setSettings} duration={duration} onDuration={setDuration} onStart={start} />;
}

function BitsResults({ answered, width, addedToRecall, onAgain, onSetup }: { answered: BitsAnswered[]; width: number; addedToRecall: number; onAgain: () => void; onSetup: () => void }) {
  const correct = answered.filter((a) => a.correct).length;
  const missed = answered.filter((a) => !a.correct);
  return (
    <section className="panel">
      <h2>Bitwise round complete</h2>
      <p>
        <strong className="stat-value">{correct}</strong> correct of {answered.length}.
        {addedToRecall > 0 && ` ${addedToRecall} missed ${addedToRecall === 1 ? "problem was" : "problems were"} added to Recall.`}
      </p>
      {missed.length > 0 && (
        <ul className="mistakes">
          {missed.map((a, i) => (
            <li key={i}>
              {a.problem.text} = <strong>{a.problem.answerText}</strong> (you: {a.given}) <span className="muted">· {explain(a.problem, width)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="actions">
        <button className="primary" onClick={onAgain}>
          Play again
        </button>
        <button onClick={onSetup}>Change settings</button>
      </div>
    </section>
  );
}
