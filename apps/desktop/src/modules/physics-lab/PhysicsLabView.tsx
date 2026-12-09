import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useFocusTarget } from "../../core/focus";
import { useServices } from "../../core/services";
import { LineChart } from "../../shared/LineChart";
import { MathText } from "../../shared/MathText";
import type { PhysicsExperiment } from "./physics-store";
import { DEFAULT_RLC, type Question, type RlcParams, type RlcSimulation, checkNumber, questionsFor, simulate, suggestedDuration, validateRlc } from "./rlc";
import { formatEng, parseEng } from "./units";

const newId = () => crypto.randomUUID();

/** Form fields are kept as text so the user can type "4.7µ" freely; they are parsed on every change. */
type Fields = Record<"R" | "L" | "C" | "Vs" | "V0" | "I0" | "duration" | "steps", string>;

const FIELD_DEFS: { key: keyof Fields; label: string; unit: string; hint: string }[] = [
  { key: "R", label: "Resistance R", unit: "Ω", hint: "e.g. 10, 2.2k" },
  { key: "L", label: "Inductance L", unit: "H", hint: "e.g. 10m" },
  { key: "C", label: "Capacitance C", unit: "F", hint: "e.g. 10µ, 4.7u" },
  { key: "Vs", label: "Source voltage", unit: "V", hint: "after the switch closes" },
  { key: "V0", label: "Initial capacitor voltage", unit: "V", hint: "at t = 0" },
  { key: "I0", label: "Initial current", unit: "A", hint: "at t = 0" },
  { key: "duration", label: "Duration", unit: "s", hint: "e.g. 10m" },
  { key: "steps", label: "Output points", unit: "", hint: "100–20,000" },
];

/** Exact enough to round-trip saved values (a tuned critical R must stay critical). */
const exact = (v: number) => formatEng(v, "", 12).replace(/\s+/g, "");
const toFields = (p: RlcParams): Fields => ({
  R: exact(p.R),
  L: exact(p.L),
  C: exact(p.C),
  Vs: String(p.Vs),
  V0: String(p.V0),
  I0: String(p.I0),
  duration: exact(p.duration),
  steps: String(p.steps),
});

export function parseFields(f: Fields): { params: RlcParams | null; errors: string[] } {
  const errors: string[] = [];
  const out: Partial<RlcParams> = {};
  for (const d of FIELD_DEFS) {
    const v = d.key === "steps" ? (/^\d+$/.test(f.steps.trim()) ? Number(f.steps) : null) : parseEng(f[d.key], d.unit);
    if (v === null) errors.push(`${d.label}: not a number (SI prefixes like m, µ, k are allowed)`);
    else out[d.key] = v;
  }
  if (errors.length) return { params: null, errors };
  const params = out as RlcParams;
  const invalid = validateRlc(params);
  return invalid.length ? { params: null, errors: invalid } : { params, errors: [] };
}

function equationsFor(sim: RlcSimulation): string {
  const c = sim.characteristics;
  const general = String.raw`$$L\frac{di}{dt} + R\,i + v_C = V_s,\qquad C\frac{dv_C}{dt} = i$$
$$\alpha = \frac{R}{2L},\qquad \omega_0 = \frac{1}{\sqrt{LC}},\qquad \zeta = \frac{\alpha}{\omega_0}$$`;
  const solution =
    c.regime === "underdamped"
      ? String.raw`Underdamped ($\zeta < 1$): $v_C(t) = V_s + e^{-\alpha t}\left(A\cos\omega_d t + B\sin\omega_d t\right)$ with $\omega_d = \sqrt{\omega_0^2 - \alpha^2}$.`
      : c.regime === "critically damped"
        ? String.raw`Critically damped ($\zeta = 1$): $v_C(t) = V_s + (A + Bt)\,e^{-\alpha t}$.`
        : String.raw`Overdamped ($\zeta > 1$): $v_C(t) = V_s + A e^{s_1 t} + B e^{s_2 t}$ with $s_{1,2} = -\alpha \pm \sqrt{\alpha^2 - \omega_0^2}$.`;
  return `${general}\n\n${solution} The constants A and B come from the initial voltage and current.`;
}

export function PhysicsLabView() {
  const { physics } = useServices();
  const [fields, setFields] = useState<Fields>(() => toFields(DEFAULT_RLC));
  const [name, setName] = useState("");
  const [saved, setSaved] = useState<PhysicsExperiment[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => setSaved(await physics.listExperiments()), [physics]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const loadExperiment = (e: PhysicsExperiment) => {
    setFields(toFields(e.params));
    setName(e.name);
  };

  // Opened from search: load that experiment once the saved list arrives.
  const focusId = useFocusTarget("physics-experiments");
  const focusApplied = useRef(false);
  useEffect(() => {
    const e = focusId && !focusApplied.current ? saved.find((x) => x.id === focusId) : undefined;
    if (!e) return;
    focusApplied.current = true;
    loadExperiment(e);
    setMessage(`Opened "${e.name}" from search.`);
  }, [focusId, saved]);

  // Typing stays responsive: the simulation follows a deferred copy of the inputs.
  const deferred = useDeferredValue(fields);
  const { params, errors } = useMemo(() => parseFields(deferred), [deferred]);
  const result = useMemo(() => {
    if (!params) return { sim: null, error: null };
    try {
      return { sim: simulate(params), error: null };
    } catch (e) {
      return { sim: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [params]);
  const sim = result.sim;

  const setField = (k: keyof Fields) => (e: { target: { value: string } }) => {
    setFields((f) => ({ ...f, [k]: e.target.value }));
    setMessage(null);
  };

  const save = async () => {
    // Parse the current fields, not the deferred copy the plots follow: it can lag right after an edit.
    const current = parseFields(fields).params;
    if (!current) return setMessage("Fix the inputs before saving.");
    if (!name.trim()) return setMessage("Give the experiment a name to save it.");
    await physics.saveExperiment({ id: newId(), name: name.trim().slice(0, 80), kind: "series-rlc-step", engineVersion: 1, params: current, savedAt: new Date().toISOString() });
    setMessage(`Saved "${name.trim()}".`);
    await refresh();
  };

  const timeLabels = useMemo(() => sim?.t.map((t) => formatEng(t, "s")) ?? [], [sim]);

  return (
    <>
      <section className="panel physics-setup">
        <h2>Series RLC circuit: step response</h2>
        <p className="muted">
          A DC source switches on at t = 0 in series with a resistor, an inductor and a capacitor. Change the components and the response updates. Values accept SI
          prefixes (m, µ or u, n, k, M).
        </p>
        <div className="form-grid three">
          {FIELD_DEFS.map((d) => (
            <label key={d.key}>
              {d.label}
              {d.unit && ` (${d.unit})`}
              <input name={d.key} aria-label={d.label} value={fields[d.key]} placeholder={d.hint} onChange={setField(d.key)} spellCheck={false} />
            </label>
          ))}
        </div>
        <div className="actions">
          <button
            disabled={!params}
            onClick={() => params && setFields((f) => ({ ...f, duration: exact(Number(suggestedDuration(params).toPrecision(3))) }))}
          >
            Suggest duration
          </button>
          <button onClick={() => setFields(toFields(DEFAULT_RLC))}>Reset to defaults</button>
        </div>
        {(errors.length > 0 || result.error) && (
          <ul className="errors" role="alert">
            {[...errors, ...(result.error ? [result.error] : [])].map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
      </section>

      {sim && params && (
        <>
          <section className="panel">
            <div className="kpi-row">
              <Stat label="Regime" value={sim.characteristics.regime} />
              <Stat label="Damping ratio ζ" value={sim.characteristics.zeta.toPrecision(3)} />
              <Stat label="Natural frequency f₀" value={formatEng(sim.characteristics.f0, "Hz")} />
              <Stat label="Decay rate α" value={`${formatEng(sim.characteristics.alpha, "").trim()} s⁻¹`} />
              <Stat label="Quality factor Q" value={Number.isFinite(sim.characteristics.Q) ? sim.characteristics.Q.toPrecision(3) : "∞"} />
            </div>
            <LineChart
              title="Capacitor voltage v_C(t), volts"
              dates={timeLabels}
              series={[{ id: "v", label: "v_C", values: sim.v, slot: 1 }]}
              formatValue={(v) => formatEng(v, "V")}
              formatTick={(v) => formatEng(v, "V")}
              height={240}
            />
            <LineChart
              title="Current i(t), amperes"
              dates={timeLabels}
              series={[{ id: "i", label: "i", values: sim.i, slot: 1 }]}
              formatValue={(v) => formatEng(v, "A")}
              formatTick={(v) => formatEng(v, "A")}
              height={240}
            />
            <p className="muted check-line">
              Self-check: the numerical solution (RK4, {sim.substeps > 1 ? `${sim.substeps} substeps per point` : "one step per point"}) differs from the exact
              solution by at most {formatEng(sim.maxErrorV, "V")} and {formatEng(sim.maxErrorI, "A")}. Stored energy: {formatEng(sim.energyStart, "J")} at the start,{" "}
              {formatEng(sim.energyEnd, "J")} at the end.
            </p>
            <details className="data-table">
              <summary>Data table (every 20th point)</summary>
              <table className="table">
                <thead>
                  <tr>
                    <th>t</th>
                    <th>v_C (RK4)</th>
                    <th>v_C (exact)</th>
                    <th>i (RK4)</th>
                    <th>i (exact)</th>
                  </tr>
                </thead>
                <tbody>
                  {sim.t
                    .map((t, k) => ({ t, k }))
                    .filter(({ k }) => k % 20 === 0)
                    .map(({ t, k }) => (
                      <tr key={k}>
                        <td>{formatEng(t, "s")}</td>
                        <td>{sim.v[k]!.toPrecision(6)}</td>
                        <td>{sim.vExact[k]!.toPrecision(6)}</td>
                        <td>{sim.i[k]!.toPrecision(6)}</td>
                        <td>{sim.iExact[k]!.toPrecision(6)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </details>
          </section>

          <section className="panel">
            <h3>Equations</h3>
            <MathText className="equations" text={equationsFor(sim)} />
            <h3>Assumptions</h3>
            <ul className="assumptions muted">
              <li>Ideal components and an ideal source; no parasitic resistance, capacitance or inductance.</li>
              <li>Lumped-element model: the circuit is small compared with the signal's wavelength.</li>
              <li>The switch closes instantly at t = 0.</li>
            </ul>
          </section>

          <Questions key={JSON.stringify(params)} params={params} />
        </>
      )}

      <section className="panel save-panel">
        <h3>Experiments</h3>
        <div className="measure-bar">
          <input aria-label="Experiment name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <button onClick={() => void save()}>Save experiment</button>
        </div>
        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}
        {saved.length === 0 ? (
          <p className="muted">No saved experiments.</p>
        ) : (
          <ul className="experiment-list">
            {saved.map((e) => (
              <li key={e.id}>
                <button
                  className="link"
                  onClick={() => {
                    loadExperiment(e);
                    setMessage(null);
                  }}
                >
                  {e.name}
                </button>{" "}
                <span className="muted">
                  R {formatEng(e.params.R, "Ω")}, L {formatEng(e.params.L, "H")}, C {formatEng(e.params.C, "F")} · {new Date(e.savedAt).toLocaleString()}
                </span>{" "}
                <button
                  className="link danger"
                  aria-label={`Delete ${e.name}`}
                  onClick={async () => {
                    await physics.deleteExperiment(e.id);
                    await refresh();
                  }}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-tile">
      <span className="stat-label">{label}</span>
      <span className="stat-tile-value">{value}</span>
    </div>
  );
}

function Questions({ params }: { params: RlcParams }) {
  const questions = useMemo(() => questionsFor(params), [params]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  const isCorrect = (q: Question): boolean => {
    const a = answers[q.id] ?? "";
    return q.kind === "choice" ? a === q.answer : checkNumber(q, parseEng(a, q.unit) ?? NaN);
  };

  return (
    <section className="panel questions">
      <h3>Check your understanding</h3>
      <p className="muted">Answers are checked against the exact values for the current circuit.</p>
      <ol>
        {questions.map((q) => (
          <li key={q.id} className="question" data-question={q.id}>
            <p>{q.prompt}</p>
            {q.kind === "choice" ? (
              <div className="choice-row">
                {q.choices.map((c) => (
                  <label key={c} className="check">
                    <input type="radio" name={`q-${q.id}`} value={c} checked={answers[q.id] === c} onChange={() => setAnswers({ ...answers, [q.id]: c })} />
                    {c}
                  </label>
                ))}
              </div>
            ) : (
              <input aria-label={q.prompt} placeholder={q.unit} value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
            )}{" "}
            <button onClick={() => setChecked({ ...checked, [q.id]: true })} disabled={!answers[q.id]}>
              Check
            </button>
            {checked[q.id] && (
              <p className={isCorrect(q) ? "ok-line answer-result" : "errors answer-result"} role="status">
                {isCorrect(q) ? "Correct." : "Not quite."} {q.explanation}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
