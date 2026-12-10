import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import {
  type DrillMode,
  type DrillSettings,
  type Operator,
  OPERATORS,
  type RoundState,
  ZETAMAC_DEFAULTS,
  handleInput,
  isFinished,
  newSeed,
  remainingMs,
  startRound,
  submitAnswer,
  toSessionRecord,
  validateSettings,
  compareToHistory,
  settingsKey,
  type DrillSessionRecord,
  type HistoryComparison,
} from "./engine";
import { useAppSettings } from "../../core/app-settings";
import { useServices } from "../../core/services";
import { createRecallItem } from "../../shared/recall/recall";
import { BitsDrill } from "./BitsDrill";
import { QuantDrill } from "./QuantDrill";

/** wallStart is captured separately: RoundState holds only monotonic time. */
type Phase =
  | { kind: "setup" }
  | { kind: "running"; round: RoundState; wallStart: Date }
  | { kind: "done"; round: RoundState; record: DrillSessionRecord };

const OP_LABEL: Record<Operator, string> = { "+": "Addition", "-": "Subtraction", "×": "Multiplication", "÷": "Division" };

function fmtMs(ms: number | null): string {
  return ms === null ? "—" : `${(ms / 1000).toFixed(2)} s`;
}

/** Math Gym tabs: arithmetic (Zetamac), hex/bitwise, and probability/quant. */
export function MathGymView() {
  const [tab, setTab] = useState<"arithmetic" | "bits" | "quant">("arithmetic");
  return (
    <>
      <div className="tabs" role="tablist" aria-label="Drill type">
        <button role="tab" aria-selected={tab === "arithmetic"} className={tab === "arithmetic" ? "active" : ""} onClick={() => setTab("arithmetic")}>
          Arithmetic
        </button>
        <button role="tab" aria-selected={tab === "bits"} className={tab === "bits" ? "active" : ""} onClick={() => setTab("bits")}>
          Hex &amp; bitwise
        </button>
        <button role="tab" aria-selected={tab === "quant"} className={tab === "quant" ? "active" : ""} onClick={() => setTab("quant")}>
          Probability &amp; quant
        </button>
      </div>
      {tab === "arithmetic" ? <ArithmeticDrill /> : tab === "bits" ? <BitsDrill /> : <QuantDrill />}
    </>
  );
}

function ArithmeticDrill() {
  const { drillDefaults } = useAppSettings().settings;
  const [settings, setSettings] = useState<DrillSettings>(() => ({ ...structuredClone(ZETAMAC_DEFAULTS), ...drillDefaults }));
  const [phase, setPhase] = useState<Phase>({ kind: "setup" });

  const errors = validateSettings(settings);

  const start = () => {
    if (errors.length === 0) {
      setPhase({ kind: "running", round: startRound(settings, newSeed(), performance.now()), wallStart: new Date() });
    }
  };

  if (phase.kind === "running") {
    const { wallStart } = phase;
    return <RunningRound initial={phase.round} onFinish={(round) => setPhase({ kind: "done", round, record: toSessionRecord(round, wallStart) })} />;
  }

  if (phase.kind === "done") {
    return (
      <Results
        record={phase.record}
        round={phase.round}
        onAgain={start}
        onSetup={() => setPhase({ kind: "setup" })}
      />
    );
  }

  const toggleOp = (op: Operator) =>
    setSettings((s) => ({
      ...s,
      operators: s.operators.includes(op) ? s.operators.filter((o) => o !== op) : OPERATORS.filter((o) => o === op || s.operators.includes(o)),
    }));

  return (
    <section className="panel">
      <h2>Arithmetic drill</h2>
      <p className="muted">
        Zetamac-style defaults: addition 2–100, multiplication 2–12 × 2–100; subtraction and division are their inverses.
      </p>
      <div className="form-grid">
        <label>
          Duration (seconds)
          <input
            type="number"
            min={10}
            max={3600}
            value={settings.durationSeconds}
            onChange={(e) => setSettings((s) => ({ ...s, durationSeconds: Number(e.target.value) }))}
          />
        </label>
        <label>
          Mode
          <select value={settings.mode} onChange={(e) => setSettings((s) => ({ ...s, mode: e.target.value as DrillMode }))}>
            <option value="speed">Speed: answer accepted as soon as it is correct</option>
            <option value="accuracy">Accuracy: press Enter to submit, mistakes count</option>
          </select>
        </label>
      </div>
      <fieldset className="ops">
        <legend>Operations</legend>
        {OPERATORS.map((op) => (
          <label key={op} className="check">
            <input type="checkbox" checked={settings.operators.includes(op)} onChange={() => toggleOp(op)} />
            {OP_LABEL[op]} ({op})
          </label>
        ))}
      </fieldset>
      {errors.length > 0 && (
        <ul className="errors" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <button className="primary" disabled={errors.length > 0} onClick={start}>
        Start round
      </button>
    </section>
  );
}

function RunningRound({ initial, onFinish }: { initial: RoundState; onFinish: (r: RoundState) => void }) {
  const [round, setRound] = useState(initial);
  const [input, setInput] = useState("");
  const [now, setNow] = useState(() => performance.now());
  const inputRef = useRef<HTMLInputElement>(null);
  const roundRef = useRef(round);
  roundRef.current = round;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => inputRef.current?.focus(), []);

  useEffect(() => {
    const id = window.setInterval(() => {
      const t = performance.now();
      setNow(t);
      if (isFinished(roundRef.current, t)) {
        window.clearInterval(id);
        onFinishRef.current(roundRef.current);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  const speed = round.settings.mode === "speed";

  const onChange = (value: string) => {
    if (!speed) return setInput(value);
    const next = handleInput(round, value, performance.now());
    if (next !== round) {
      setRound(next);
      setInput("");
    } else {
      setInput(value);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (speed || e.key !== "Enter") return;
    const next = submitAnswer(round, input, performance.now());
    if (next !== round) {
      setRound(next);
      setInput("");
    }
  };

  const secs = Math.ceil(remainingMs(round, now) / 1000);
  const score = round.attempts.filter((a) => a.correct).length;

  return (
    <section className="panel drill">
      <div className="drill-bar">
        <span>Time left: {secs}s</span>
        <span>Score: {score}</span>
      </div>
      <div className="drill-problem" aria-live="polite">
        {round.current.text} =
      </div>
      <input
        ref={inputRef}
        className="drill-input"
        inputMode="numeric"
        autoComplete="off"
        aria-label="Answer"
        value={input}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {!speed && <p className="muted">Press Enter to submit.</p>}
    </section>
  );
}

type SaveState =
  | { kind: "saving" }
  | { kind: "saved"; comparison: HistoryComparison; recent: DrillSessionRecord[] }
  | { kind: "error"; message: string };

function Results({
  record,
  round,
  onAgain,
  onSetup,
}: {
  record: DrillSessionRecord;
  round: RoundState;
  onAgain: () => void;
  onSetup: () => void;
}) {
  const { drillHistory, recall } = useServices();
  const [save, setSave] = useState<SaveState>({ kind: "saving" });

  // Saving is idempotent (keyed by record.id), so a StrictMode double effect is harmless.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await drillHistory.save(record);
        const now = new Date(record.startedAt);
        await recall.addIfMissing(
          record.attempts
            .filter((a) => !a.correct)
            .map((a) => createRecallItem({ id: `math-gym:arith:${a.text}`, source: { moduleId: "math-gym", ref: a.text }, front: `${a.text} = ?`, back: String(a.answer), tags: ["arithmetic"] }, now)),
        );
        const history = await drillHistory.list();
        const key = settingsKey(record.settings);
        if (!cancelled) {
          setSave({
            kind: "saved",
            comparison: compareToHistory(record, history),
            recent: history.filter((h) => settingsKey(h.settings) === key).slice(0, 10),
          });
        }
      } catch (e) {
        if (!cancelled) setSave({ kind: "error", message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [drillHistory, record]);

  const s = record.summary;
  const missed = round.attempts.filter((a) => !a.correct);
  return (
    <section className="panel">
      <h2>Round complete</h2>
      <div className="stats">
        <div>
          <span className="stat-value">{s.score}</span>
          <span className="stat-label">correct</span>
        </div>
        {round.settings.mode === "accuracy" && (
          <div>
            <span className="stat-value">{s.accuracy === null ? "—" : `${Math.round(s.accuracy * 100)}%`}</span>
            <span className="stat-label">accuracy</span>
          </div>
        )}
        <div>
          <span className="stat-value">{fmtMs(s.meanCorrectMs)}</span>
          <span className="stat-label">mean time per correct answer</span>
        </div>
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>Operation</th>
            <th>Correct</th>
            <th>Attempted</th>
            <th>Mean time</th>
          </tr>
        </thead>
        <tbody>
          {round.settings.operators.map((op) => (
            <tr key={op}>
              <td>{OP_LABEL[op]}</td>
              <td>{s.perOperator[op].correct}</td>
              <td>{s.perOperator[op].attempted}</td>
              <td>{fmtMs(s.perOperator[op].meanCorrectMs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {missed.length > 0 && (
        <>
          <h3>Mistakes to review</h3>
          <ul className="mistakes">
            {missed.map((a) => (
              <li key={a.problemIndex}>
                {a.text} = <strong>{a.answer}</strong> (you answered {a.given})
              </li>
            ))}
          </ul>
        </>
      )}
      <HistoryPanel save={save} currentId={record.id} persistent={drillHistory.backend.persistent} />
      <p className="muted">Seed {round.seed}. The same seed and settings replay the same problems.</p>
      <div className="actions">
        <button className="primary" onClick={onAgain}>
          Play again
        </button>
        <button onClick={onSetup}>Change settings</button>
      </div>
    </section>
  );
}

function HistoryPanel({ save, currentId, persistent }: { save: SaveState; currentId: string; persistent: boolean }) {
  if (save.kind === "saving") return <p className="muted">Saving…</p>;
  if (save.kind === "error") return <p className="errors" role="alert">Could not record this round: {save.message}</p>;
  const { comparison: c, recent } = save;
  return (
    <>
      <p className="best">
        {c.previousBest === null
          ? "First round with these settings."
          : c.isNewBest
            ? `New best for these settings! Previous best: ${c.previousBest}.`
            : `Best so far with these settings: ${c.previousBest} (${c.comparableRounds} earlier ${c.comparableRounds === 1 ? "round" : "rounds"}).`}
      </p>
      {recent.length > 1 && (
        <>
          <h3>Recent rounds with these settings</h3>
          <ol className="history">
            {recent.map((h) => (
              <li key={h.id} className={h.id === currentId ? "current" : undefined}>
                {new Date(h.startedAt).toLocaleTimeString()}: {h.summary.score}
              </li>
            ))}
          </ol>
        </>
      )}
      {!persistent && (
        <p className="notice">History lasts only until the window closes. Permanent saving arrives with the SQLite storage core.</p>
      )}
    </>
  );
}
