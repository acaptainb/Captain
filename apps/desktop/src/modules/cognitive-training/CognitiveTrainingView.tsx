import { useCallback, useEffect, useRef, useState } from "react";
import { useServices } from "../../core/services";
import { LineChart } from "../../shared/LineChart";
import { newSeed } from "../../shared/random";
import type { CognitiveSession } from "./cognitive-store";
import { DEFAULT_NBACK, GRID_CELLS, type NBackResponses, type NBackScore, type NBackSettings, generateNBack, respond, scoreNBack, trialAt, validateNBack } from "./nback";
import { DEFAULT_STROOP, INKS, type InkId, type StroopAnswer, type StroopScore, type StroopSettings, type StroopTrial, generateStroop, scoreStroop, validateStroop } from "./stroop";

const newId = () => crypto.randomUUID();
const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const ms = (v: number | null) => (v === null ? "—" : `${Math.round(v)} ms`);

type Tab = "nback" | "stroop" | "history";

export function CognitiveTrainingView() {
  const [tab, setTab] = useState<Tab>("nback");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <p className="notice training-note" role="note">
        Training games for practice and fun. They are not a clinical, diagnostic or intelligence test, and each game's measures are tracked separately.
      </p>
      <div className="tabs" role="tablist">
        {(
          [
            ["nback", "N-back (memory)"],
            ["stroop", "Stroop (attention)"],
            ["history", "History"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} disabled={busy && tab !== id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === "nback" && <NBackGame onBusy={setBusy} />}
      {tab === "stroop" && <StroopGame onBusy={setBusy} />}
      {tab === "history" && <History />}
    </>
  );
}

// ---------------------------------------------------------------------------
// N-back
// ---------------------------------------------------------------------------

type NBackPhase =
  | { kind: "setup" }
  | { kind: "running"; id: string; seed: number; settings: NBackSettings; pos: number[]; start: number; startedAt: string }
  | { kind: "done"; settings: NBackSettings; score: NBackScore };

function NBackGame({ onBusy }: { onBusy: (b: boolean) => void }) {
  const { cognitive } = useServices();
  const [settings, setSettings] = useState<NBackSettings>(DEFAULT_NBACK);
  const [phase, setPhase] = useState<NBackPhase>({ kind: "setup" });
  const [now, setNow] = useState(0);
  const responses = useRef<NBackResponses>({});
  const errors = validateNBack(settings);

  const start = (s: NBackSettings) => {
    if (validateNBack(s).length) return;
    const seed = newSeed();
    responses.current = {};
    setSettings(s);
    setPhase({ kind: "running", id: newId(), seed, settings: s, pos: generateNBack(seed, s), start: performance.now(), startedAt: new Date().toISOString() });
    onBusy(true);
  };

  const running = phase.kind === "running" ? phase : null;
  const trial = running ? trialAt(now - running.start, running.settings.trialMs, running.pos.length) : null;

  // Clock: advance the display, and finish when the last trial has elapsed.
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const t = performance.now();
      setNow(t);
      if (trialAt(t - running.start, running.settings.trialMs, running.pos.length) === null) {
        window.clearInterval(id);
        const score = scoreNBack(running.pos, running.settings.n, responses.current);
        void cognitive.saveSession({ id: running.id, game: "nback", settings: running.settings, seed: running.seed, startedAt: running.startedAt, score });
        setPhase({ kind: "done", settings: running.settings, score });
        onBusy(false);
      }
    }, 30);
    return () => window.clearInterval(id);
  }, [running, cognitive, onBusy]);

  const press = useCallback(() => {
    if (!running) return;
    const t = performance.now();
    const k = trialAt(t - running.start, running.settings.trialMs, running.pos.length);
    if (k === null) return;
    responses.current = respond(responses.current, k, t - (running.start + k * running.settings.trialMs));
    setNow(t);
  }, [running]);

  useEffect(() => {
    if (!running) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.key === "m" || e.key === "M") {
        e.preventDefault();
        press();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [running, press]);

  if (running) {
    const k = trial ?? running.pos.length - 1;
    const elapsedInTrial = now - running.start - k * running.settings.trialMs;
    // Stimulus shows for half the trial (at most 1 s), then a blank gap.
    const lit = elapsedInTrial < Math.min(1000, running.settings.trialMs / 2) ? running.pos[k] : null;
    const pressed = k in responses.current;
    return (
      <section className="panel nback-running">
        <div className="game-bar">
          <span>
            Trial {k + 1} of {running.pos.length}
          </span>
          <span className="muted">
            {running.settings.n}-back: press Match (or Space) when the square is where it was {running.settings.n} {running.settings.n === 1 ? "step" : "steps"} ago.
          </span>
        </div>
        <div className="nback-grid" data-trial={k}>
          {Array.from({ length: GRID_CELLS }, (_, c) => (
            <div key={c} className={`nback-cell${lit === c ? " lit" : ""}`} />
          ))}
        </div>
        <button className={`primary match-button${pressed ? " pressed" : ""}`} onClick={press}>
          Match
        </button>
      </section>
    );
  }

  if (phase.kind === "done") {
    const s = phase.score;
    return (
      <section className="panel nback-results">
        <h2>{phase.settings.n}-back results</h2>
        <table className="table results-table">
          <tbody>
            <tr><th scope="row">Accuracy (scorable trials)</th><td>{pct(s.accuracy)}</td></tr>
            <tr><th scope="row">Matches caught (hits)</th><td>{s.hits} of {s.hits + s.misses}</td></tr>
            <tr><th scope="row">False alarms</th><td>{s.falseAlarms}</td></tr>
            <tr><th scope="row">Sensitivity d′</th><td>{s.dPrime.toFixed(2)}</td></tr>
            <tr><th scope="row">Mean time to catch a match</th><td>{ms(s.meanHitRtMs)}</td></tr>
          </tbody>
        </table>
        <p className="muted">d′ separates real detection from guessing: 0 means chance, higher is better. It uses the standard log-linear correction.</p>
        <p className="next-level">
          Suggested next level: <strong>{s.nextN}-back</strong> {s.nextN > phase.settings.n ? "(accuracy ≥ 90%)" : s.nextN < phase.settings.n ? "(accuracy below 70%)" : "(keep practising this level)"}
        </p>
        <div className="actions">
          <button className="primary" onClick={() => start({ ...phase.settings, n: s.nextN })}>
            Play {s.nextN}-back
          </button>
          <button onClick={() => setPhase({ kind: "setup" })}>Change settings</button>
        </div>
      </section>
    );
  }

  return (
    <section className="panel nback-setup">
      <h2>N-back</h2>
      <p className="muted">A square lights up in a 3×3 grid, one position per step. Respond when its position matches the one n steps back.</p>
      <div className="form-grid three">
        <label>
          n (steps back)
          <select name="n" value={settings.n} onChange={(e) => setSettings({ ...settings, n: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Trials
          <input name="trials" inputMode="numeric" value={settings.trials} onChange={(e) => setSettings({ ...settings, trials: Number(e.target.value) })} />
        </label>
        <label>
          Pace
          <select name="trialMs" value={settings.trialMs} onChange={(e) => setSettings({ ...settings, trialMs: Number(e.target.value) })}>
            <option value={1000}>Fast (1 s per step)</option>
            <option value={1500}>Brisk (1.5 s)</option>
            <option value={2500}>Standard (2.5 s)</option>
            <option value={3500}>Relaxed (3.5 s)</option>
          </select>
        </label>
      </div>
      {errors.length > 0 && (
        <ul className="errors" role="alert">
          {errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
      <button className="primary" disabled={errors.length > 0} onClick={() => start(settings)}>
        Start N-back
      </button>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Stroop
// ---------------------------------------------------------------------------

type StroopPhase =
  | { kind: "setup" }
  | { kind: "running"; id: string; seed: number; settings: StroopSettings; trials: StroopTrial[]; startedAt: string }
  | { kind: "done"; score: StroopScore; settings: StroopSettings };

function StroopGame({ onBusy }: { onBusy: (b: boolean) => void }) {
  const { cognitive } = useServices();
  const [settings, setSettings] = useState<StroopSettings>(DEFAULT_STROOP);
  const [phase, setPhase] = useState<StroopPhase>({ kind: "setup" });
  const [index, setIndex] = useState(0);
  const [blank, setBlank] = useState(false);
  const answers = useRef<StroopAnswer[]>([]);
  const onset = useRef(0);
  const errors = validateStroop(settings);

  const start = () => {
    if (errors.length) return;
    const seed = newSeed();
    answers.current = [];
    setIndex(0);
    setBlank(false);
    setPhase({ kind: "running", id: newId(), seed, settings, trials: generateStroop(seed, settings), startedAt: new Date().toISOString() });
    onBusy(true);
  };

  const running = phase.kind === "running" ? phase : null;

  // Stimulus onset is when the word is shown (after the short blank).
  useEffect(() => {
    if (running && !blank) onset.current = performance.now();
  }, [running, index, blank]);

  const answer = useCallback(
    (ink: InkId) => {
      if (!running || blank || answers.current.length > index) return;
      answers.current = [...answers.current, { answer: ink, rtMs: performance.now() - onset.current }];
      if (index + 1 >= running.trials.length) {
        const score = scoreStroop(running.trials, answers.current);
        void cognitive.saveSession({ id: running.id, game: "stroop", settings: running.settings, seed: running.seed, startedAt: running.startedAt, score });
        setPhase({ kind: "done", score, settings: running.settings });
        onBusy(false);
        return;
      }
      setBlank(true);
      window.setTimeout(() => {
        setIndex(index + 1);
        setBlank(false);
      }, 250);
    },
    [running, blank, index, cognitive, onBusy],
  );

  useEffect(() => {
    if (!running) return;
    const onKey = (e: KeyboardEvent) => {
      const ink = INKS.find((i) => i.key === e.key);
      if (ink) {
        e.preventDefault();
        answer(ink.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [running, answer]);

  if (running) {
    const t = running.trials[index]!;
    const ink = INKS.find((i) => i.id === t.ink)!;
    const word = INKS.find((i) => i.id === t.word)!.word;
    return (
      <section className="panel stroop-running">
        <div className="game-bar">
          <span>
            Trial {index + 1} of {running.trials.length}
          </span>
          <span className="muted">Name the INK colour, not the word. Keys 1–4 or click.</span>
        </div>
        <div className="stroop-stage" data-trial={index}>
          {!blank && (
            <span className="stroop-word" style={{ color: ink.hex }} data-ink={t.ink}>
              {word}
            </span>
          )}
        </div>
        <div className="stroop-buttons">
          {INKS.map((i) => (
            <button key={i.id} onClick={() => answer(i.id)} data-answer={i.id}>
              <span className="swatch" style={{ background: i.hex }} />
              {i.key} · {i.id}
            </button>
          ))}
        </div>
      </section>
    );
  }

  if (phase.kind === "done") {
    const s = phase.score;
    return (
      <section className="panel stroop-results">
        <h2>Stroop results</h2>
        <table className="table results-table">
          <thead>
            <tr><th /><th>Word matches ink</th><th>Word clashes with ink</th></tr>
          </thead>
          <tbody>
            <tr><th scope="row">Accuracy</th><td>{pct(s.congruentAccuracy)}</td><td>{pct(s.incongruentAccuracy)}</td></tr>
            <tr><th scope="row">Mean response time (correct)</th><td>{ms(s.congruentRtMs)}</td><td>{ms(s.incongruentRtMs)}</td></tr>
          </tbody>
        </table>
        <p className="interference">
          Interference (extra time on clashing words): <strong>{ms(s.interferenceMs)}</strong> · overall accuracy {pct(s.accuracy)} · response-time spread (SD) {ms(s.rtSdMs)}
        </p>
        <p className="muted">Lower interference with high accuracy means better focus on the ink. Results depend on telling the four colours apart.</p>
        <div className="actions">
          <button className="primary" onClick={start}>Play again</button>
          <button onClick={() => setPhase({ kind: "setup" })}>Change settings</button>
        </div>
      </section>
    );
  }

  return (
    <section className="panel stroop-setup">
      <h2>Stroop</h2>
      <p className="muted">
        A colour word appears in a coloured ink. Answer with the ink colour as fast as you can while staying accurate. Inks were chosen to stay distinct for common
        colour-vision differences, but colour perception still affects this game.
      </p>
      <label>
        Trials <input name="stroopTrials" inputMode="numeric" value={settings.trials} onChange={(e) => setSettings({ ...settings, trials: Number(e.target.value) })} />
      </label>
      {errors.length > 0 && (
        <ul className="errors" role="alert">
          {errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
      <div className="actions">
        <button className="primary" disabled={errors.length > 0} onClick={start}>
          Start Stroop
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// History: per game, per measure. No combined score.
// ---------------------------------------------------------------------------

function History() {
  const { cognitive } = useServices();
  const [sessions, setSessions] = useState<CognitiveSession[] | null>(null);
  useEffect(() => {
    void cognitive.listSessions().then(setSessions);
  }, [cognitive]);
  if (!sessions) return <p className="muted">Loading…</p>;
  const nback = sessions.filter((s): s is Extract<CognitiveSession, { game: "nback" }> => s.game === "nback");
  const stroop = sessions.filter((s): s is Extract<CognitiveSession, { game: "stroop" }> => s.game === "stroop");
  const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <>
      <section className="panel history-nback">
        <h2>N-back history</h2>
        {nback.length === 0 ? (
          <p className="muted">No sessions yet.</p>
        ) : (
          <>
            {nback.length >= 2 && (
              <LineChart
                title="N-back accuracy by session"
                dates={nback.map((s) => when(s.startedAt))}
                series={[{ id: "acc", label: "Accuracy", values: nback.map((s) => s.score.accuracy), slot: 1 }]}
                formatValue={pct}
                formatTick={(v) => `${Math.round(v * 100)}%`}
                height={200}
              />
            )}
            <table className="table history-table">
              <thead>
                <tr><th>When</th><th>Level</th><th>Accuracy</th><th>d′</th><th>Hits</th><th>False alarms</th><th>Mean hit time</th></tr>
              </thead>
              <tbody>
                {nback.map((s) => (
                  <tr key={s.id}>
                    <td>{when(s.startedAt)}</td>
                    <td>{s.settings.n}-back</td>
                    <td>{pct(s.score.accuracy)}</td>
                    <td>{s.score.dPrime.toFixed(2)}</td>
                    <td>{s.score.hits}/{s.score.hits + s.score.misses}</td>
                    <td>{s.score.falseAlarms}</td>
                    <td>{ms(s.score.meanHitRtMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
      <section className="panel history-stroop">
        <h2>Stroop history</h2>
        {stroop.length === 0 ? (
          <p className="muted">No sessions yet.</p>
        ) : (
          <>
            {stroop.length >= 2 && (
              <LineChart
                title="Stroop interference by session (ms, lower is better)"
                dates={stroop.map((s) => when(s.startedAt))}
                series={[{ id: "int", label: "Interference", values: stroop.map((s) => s.score.interferenceMs), slot: 1 }]}
                formatValue={(v) => `${Math.round(v)} ms`}
                height={200}
              />
            )}
            <table className="table history-table">
              <thead>
                <tr><th>When</th><th>Trials</th><th>Accuracy</th><th>Matching RT</th><th>Clashing RT</th><th>Interference</th></tr>
              </thead>
              <tbody>
                {stroop.map((s) => (
                  <tr key={s.id}>
                    <td>{when(s.startedAt)}</td>
                    <td>{s.settings.trials}</td>
                    <td>{pct(s.score.accuracy)}</td>
                    <td>{ms(s.score.congruentRtMs)}</td>
                    <td>{ms(s.score.incongruentRtMs)}</td>
                    <td>{ms(s.score.interferenceMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
    </>
  );
}
