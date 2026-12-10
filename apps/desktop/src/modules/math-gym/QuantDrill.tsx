import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useServices } from "../../core/services";
import { newSeed } from "../../shared/random";
import { createRecallItem } from "../../shared/recall/recall";
import { isQuantAnswerCorrect, quantProblemAt, type QuantCategory, type QuantDrillProblem } from "./quant-drills";

interface Answered {
  problem: QuantDrillProblem;
  given: string;
  correct: boolean;
}

const CAT_LABELS: { id: QuantCategory; label: string }[] = [
  { id: "ev", label: "Expected value" },
  { id: "bayes", label: "Bayes & conditional" },
  { id: "combinatorics", label: "Combinatorics" },
  { id: "kelly", label: "Kelly & variance" },
];

export function QuantDrill() {
  const { recall } = useServices();
  const [cats, setCats] = useState<QuantCategory[]>(["ev", "bayes", "combinatorics", "kelly"]);
  const [count, setCount] = useState(8);
  const [seed, setSeed] = useState<number | null>(null);
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState("");
  const [answered, setAnswered] = useState<Answered[]>([]);
  const [done, setDone] = useState(false);
  const [recallAdded, setRecallAdded] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const problem = seed !== null && !done ? quantProblemAt(seed, index, cats) : null;

  useEffect(() => {
    if (problem) inputRef.current?.focus();
  }, [problem]);

  const toggleCat = (id: QuantCategory) => {
    setCats((prev) => (prev.includes(id) ? (prev.length > 1 ? prev.filter((c) => c !== id) : prev) : [...prev, id]));
  };

  const start = () => {
    setSeed(newSeed());
    setIndex(0);
    setInput("");
    setAnswered([]);
    setDone(false);
    setRecallAdded(null);
  };

  const finish = async (finalAnswered: Answered[]) => {
    setDone(true);
    const now = new Date();
    const misses = finalAnswered
      .filter((a) => !a.correct)
      .map((a) =>
        createRecallItem(
          {
            id: `math-gym:quant:${a.problem.id}`,
            source: { moduleId: "math-gym", ref: a.problem.id },
            front: a.problem.prompt,
            back: `${a.problem.answerText} — ${a.problem.explanation}`,
            tags: ["quant-probability", a.problem.category],
          },
          now,
        ),
      );
    if (misses.length > 0) {
      const added = await recall.addIfMissing(misses);
      setRecallAdded(added);
    } else {
      setRecallAdded(0);
    }
  };

  const submit = () => {
    if (!problem || !input.trim()) return;
    const correct = isQuantAnswerCorrect(input, problem.numericValue);
    const next = [...answered, { problem, given: input.trim(), correct }];
    setAnswered(next);
    setInput("");
    if (index + 1 >= count) {
      void finish(next);
    } else {
      setIndex((i) => i + 1);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  };

  if (seed === null) {
    return (
      <section className="panel quant-drill">
        <h2>Probability &amp; Quant Drills</h2>
        <p className="muted">Accepts integers, decimals, percentages (e.g. 25%), or exact fractions (e.g. 3/8). Missed problems are added to Recall.</p>
        <div className="chips" style={{ marginBottom: "0.75rem" }}>
          {CAT_LABELS.map((c) => (
            <button key={c.id} type="button" className={`chip ${cats.includes(c.id) ? "primary" : ""}`} onClick={() => toggleCat(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
        <div className="measure-bar">
          <label>
            Questions{" "}
            <select aria-label="Quant drill count" value={count} onChange={(e) => setCount(Number(e.target.value))}>
              <option value={5}>5</option>
              <option value={8}>8</option>
              <option value={12}>12</option>
            </select>
          </label>
          <button type="button" className="primary" onClick={start}>
            Start quant round
          </button>
        </div>
      </section>
    );
  }

  if (done) {
    const score = answered.filter((a) => a.correct).length;
    return (
      <section className="panel quant-drill">
        <h2>
          Round complete: {score} / {answered.length}
        </h2>
        {recallAdded !== null && recallAdded > 0 && (
          <p className="ok-line" role="status">
            Added {recallAdded} missed {recallAdded === 1 ? "card" : "cards"} to your Recall queue.
          </p>
        )}
        <table className="table">
          <thead>
            <tr>
              <th>Question</th>
              <th>Your answer</th>
              <th>Expected</th>
              <th>Explanation</th>
            </tr>
          </thead>
          <tbody>
            {answered.map((a, i) => (
              <tr key={i}>
                <td>{a.problem.prompt}</td>
                <td className={a.correct ? "ok-line" : "errors"}>{a.given}</td>
                <td>{a.problem.answerText}</td>
                <td className="muted">{a.problem.explanation}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="actions" style={{ marginTop: "0.75rem" }}>
          <button type="button" className="primary" onClick={start}>
            New round
          </button>
          <button type="button" onClick={() => setSeed(null)}>
            Change settings
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="panel quant-drill">
      <div className="measure-bar">
        <span className="muted">
          Question {index + 1} of {count}
        </span>
        <span className="muted">Score: {answered.filter((a) => a.correct).length}</span>
      </div>
      <p style={{ fontSize: "1.1rem", margin: "0.75rem 0" }}>{problem!.prompt}</p>
      <div className="measure-bar">
        <input
          ref={inputRef}
          aria-label="Quant answer"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="e.g. 3/8, 0.375, 25%"
        />
        <button type="button" className="primary" onClick={submit} disabled={!input.trim()}>
          Submit
        </button>
      </div>
    </section>
  );
}
