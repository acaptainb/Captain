import { type DragEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusTarget } from "../../core/focus";
import { useServices } from "../../core/services";
import { BarChart } from "../../shared/BarChart";
import { newSeed } from "../../shared/random";
import type { Experiment } from "./quantum-store";
import {
  applyDepolarizingNoise,
  type BlochVector,
  type Circuit,
  type Complex,
  type GateName,
  MAX_QUBITS,
  type Op,
  PRESETS,
  abs2,
  basisLabel,
  blochVector,
  evolve,
  isRotation,
  opLabel,
  parseAngle,
  probabilities,
  resizeCircuit,
  sample,
} from "./simulator";

const newId = () => crypto.randomUUID();
const PALETTE: { gate: GateName; label: string; hint: string }[] = [
  { gate: "H", label: "H", hint: "Hadamard: creates superposition" },
  { gate: "X", label: "X", hint: "Pauli-X: bit flip" },
  { gate: "Y", label: "Y", hint: "Pauli-Y" },
  { gate: "Z", label: "Z", hint: "Pauli-Z: phase flip" },
  { gate: "S", label: "S", hint: "Phase π/2" },
  { gate: "Sdg", label: "S†", hint: "Phase −π/2" },
  { gate: "T", label: "T", hint: "Phase π/4" },
  { gate: "Tdg", label: "T†", hint: "Phase −π/4" },
  { gate: "Rx", label: "Rx", hint: "Rotation about x" },
  { gate: "Ry", label: "Ry", hint: "Rotation about y" },
  { gate: "Rz", label: "Rz", hint: "Rotation about z" },
  { gate: "CX", label: "CX", hint: "Controlled-NOT" },
  { gate: "CZ", label: "CZ", hint: "Controlled-Z" },
  { gate: "SWAP", label: "SWAP", hint: "Swap two qubits" },
];
const DRAG_TYPE = "application/x-captain-gate";
const twoQubit = (g: GateName) => g === "CX" || g === "CZ" || g === "SWAP";

/** Builds an op from palette choices; `other` is the control (CX/CZ) or second qubit (SWAP). */
export function makeOp(gate: GateName, target: number, other: number, theta: number): Op {
  if (gate === "SWAP") return { gate, a: target, b: other };
  if (gate === "CX" || gate === "CZ") return { gate, control: other, target };
  if (isRotation(gate)) return { gate, target, theta };
  return { gate, target } as Op;
}

const fmt = (v: number, d = 3) => {
  const r = Math.abs(v) < 5e-13 ? 0 : v;
  return r.toFixed(d);
};
function fmtAmp(a: Complex): string {
  const re = Math.abs(a.re) < 5e-13 ? 0 : a.re;
  const im = Math.abs(a.im) < 5e-13 ? 0 : a.im;
  if (im === 0) return fmt(re);
  if (re === 0) return `${fmt(im)}i`;
  return `${fmt(re)} ${im < 0 ? "−" : "+"} ${fmt(Math.abs(im))}i`;
}
const pct = (p: number) => `${(Math.abs(p) < 5e-13 ? 0 : p * 100).toFixed(1)}%`;

const makeCircuitKey = (circuit: Circuit, noise: number) => JSON.stringify({ circuit, noise });

export function QuantumStudioView() {
  const { quantum } = useServices();
  const [circuit, setCircuit] = useState<Circuit>(PRESETS[1]!.circuit);
  const [step, setStep] = useState<number | null>(null); // null = follow the last step
  const [shots, setShots] = useState("1000");
  const [noise, setNoise] = useState(0);
  const [presetNote, setPresetNote] = useState<string | null>(null);
  const [measured, setMeasured] = useState<{ seed: number; shots: number; step: number; counts: number[]; circuitKey: string } | null>(null);
  const [name, setName] = useState("");
  const [saved, setSaved] = useState<Experiment[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => setSaved(await quantum.listExperiments()), [quantum]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const loadExperiment = (e: Experiment) => {
    const cloned = structuredClone(e.circuit);
    setNoise(0);
    update(cloned);
    setShots(String(e.shots));
    setName(e.name);
    setMeasured(e.seed === null ? null : { seed: e.seed, shots: e.shots, step: cloned.ops.length, counts: sample(probabilities(evolve(cloned).at(-1)!), e.shots, e.seed), circuitKey: makeCircuitKey(cloned, 0) });
  };

  // Opened from search: load that experiment once the saved list arrives.
  const focusId = useFocusTarget("quantum-experiments");
  const focusApplied = useRef(false);
  useEffect(() => {
    const e = focusId && !focusApplied.current ? saved.find((x) => x.id === focusId) : undefined;
    if (!e) return;
    focusApplied.current = true;
    loadExperiment(e);
    setMessage(`Opened "${e.name}" from search.`);
  }, [focusId, saved]);

  const states = useMemo(() => evolve(circuit), [circuit]);
  const current = step === null ? states.length - 1 : Math.min(step, states.length - 1);
  const state = states[current]!;
  const probs = applyDepolarizingNoise(probabilities(state), noise);
  const n = circuit.qubits;
  const labels = probs.map((_, i) => `|${basisLabel(i, n)}⟩`);
  const circuitKey = makeCircuitKey(circuit, noise);
  const measuredHere = measured && measured.circuitKey === circuitKey && measured.step === current ? measured : null;

  const update = (c: Circuit, note: string | null = null) => {
    setCircuit(c);
    setPresetNote(note);
    setStep(null);
    setMessage(null);
  };

  const measure = (seed: number) => {
    const s = Number(shots);
    if (!Number.isInteger(s) || s < 1 || s > 100_000) return setMessage("Shots must be a whole number from 1 to 100,000.");
    setMessage(null);
    setMeasured({ seed, shots: s, step: current, counts: sample(probs, s, seed), circuitKey });
  };

  const saveExperiment = async () => {
    if (!name.trim()) return setMessage("Give the experiment a name to save it.");
    const s = Number(shots);
    await quantum.saveExperiment({
      id: newId(),
      name: name.trim().slice(0, 80),
      circuit,
      shots: Number.isInteger(s) && s > 0 ? s : 1000,
      seed: measuredHere?.seed ?? null,
      savedAt: new Date().toISOString(),
    });
    setMessage(`Saved "${name.trim()}".`);
    await refresh();
  };

  return (
    <>
      <section className="panel quantum-top">
        <label>
          Example{" "}
          <select
            aria-label="Load example"
            value=""
            onChange={(e) => {
              const p = PRESETS.find((x) => x.id === e.target.value);
              if (p) update(structuredClone(p.circuit), p.note ?? null);
            }}
          >
            <option value="">Load an example…</option>
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Qubits{" "}
          <select aria-label="Qubits" value={n} onChange={(e) => update(resizeCircuit(circuit, Number(e.target.value)))}>
            {Array.from({ length: MAX_QUBITS }, (_, i) => i + 1).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <label>
          Readout noise{" "}
          <select aria-label="Readout noise" value={noise} onChange={(e) => setNoise(Number(e.target.value))}>
            <option value={0}>0% (ideal)</option>
            <option value={0.05}>5% depolarizing</option>
            <option value={0.15}>15% depolarizing</option>
          </select>
        </label>
        <button onClick={() => update({ qubits: n, ops: [] })}>Clear circuit</button>
        <span className="muted order-note">Basis states are written |q0 q1 …⟩ with q0 on the left.</span>
        {presetNote && <p className="muted" style={{ flexBasis: "100%", margin: "0.25rem 0 0" }}>{presetNote}</p>}
      </section>

      <GatePalette qubits={n} onAdd={(op) => update({ ...circuit, ops: [...circuit.ops, op] })} />
      <CircuitView circuit={circuit} current={current} onChange={update} onSelectStep={setStep} />

      <section className="panel">
        <div className="step-bar">
          <button aria-label="Previous step" disabled={current === 0} onClick={() => setStep(current - 1)}>
            ←
          </button>
          <input type="range" aria-label="Step" min={0} max={states.length - 1} value={current} onChange={(e) => setStep(Number(e.target.value))} />
          <button aria-label="Next step" disabled={current === states.length - 1} onClick={() => setStep(current + 1)}>
            →
          </button>
          <span className="step-label">
            {current === 0 ? "Initial state |0…0⟩" : `State after step ${current} of ${states.length - 1}`}
          </span>
        </div>
        <div className="quantum-results">
          <div>
            <BarChart
              title={measuredHere ? `Outcome probabilities: predicted vs measured (${measuredHere.shots.toLocaleString()} shots)` : "Outcome probabilities (predicted)"}
              categories={labels}
              series={[
                { id: "predicted", label: "Predicted", values: probs, slot: 1 },
                ...(measuredHere ? [{ id: "measured", label: "Measured", values: measuredHere.counts.map((c) => c / measuredHere.shots), slot: 2 as const }] : []),
              ]}
              max={1}
              ticks={[0, 0.25, 0.5, 0.75, 1]}
              formatValue={pct}
              formatTick={(v) => `${Math.round(v * 100)}%`}
            />
            <table className="table amp-table">
              <thead>
                <tr>
                  <th>Basis</th>
                  <th>Amplitude</th>
                  <th>Phase</th>
                  <th>Probability</th>
                  {measuredHere && <th>Measured</th>}
                </tr>
              </thead>
              <tbody>
                {state.map((a, i) => (
                  <tr key={i} className={abs2(a) < 5e-13 ? "zero-row" : undefined}>
                    <td>{labels[i]}</td>
                    <td>{fmtAmp(a)}</td>
                    <td>{abs2(a) < 5e-13 ? "—" : `${fmt((Math.atan2(a.im, a.re) * 180) / Math.PI, 1)}°`}</td>
                    <td>{pct(probs[i]!)}</td>
                    {measuredHere && <td>{measuredHere.counts[i]!.toLocaleString()}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bloch-list">
            {Array.from({ length: n }, (_, q) => (
              <Bloch key={q} q={q} v={blochVector(state, n, q)} />
            ))}
          </div>
        </div>
      </section>

      <section className="panel measure-panel">
        <h3>Measure</h3>
        <p className="muted">Samples the state after step {current} the chosen number of times. Each run records its random seed so the same counts can be reproduced.</p>
        <div className="measure-bar">
          <label>
            Shots <input aria-label="Shots" inputMode="numeric" value={shots} onChange={(e) => setShots(e.target.value)} />
          </label>
          <button className="primary" onClick={() => measure(newSeed())}>
            Measure
          </button>
          {measuredHere && <button onClick={() => measure(measuredHere.seed)}>Repeat with same seed</button>}
          {measuredHere && <span className="muted seed-label">Seed {measuredHere.seed}</span>}
        </div>
      </section>

      <section className="panel save-panel">
        <h3>Experiments</h3>
        <div className="measure-bar">
          <input aria-label="Experiment name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <button onClick={() => void saveExperiment()}>Save experiment</button>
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
                  onClick={() => loadExperiment(e)}
                >
                  {e.name}
                </button>{" "}
                <span className="muted">
                  {e.circuit.qubits} qubit{e.circuit.qubits === 1 ? "" : "s"}, {e.circuit.ops.length} steps · {new Date(e.savedAt).toLocaleString()}
                </span>{" "}
                <button
                  className="link danger"
                  aria-label={`Delete ${e.name}`}
                  onClick={async () => {
                    await quantum.deleteExperiment(e.id);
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

function GatePalette({ qubits, onAdd }: { qubits: number; onAdd: (op: Op) => void }) {
  const [gate, setGate] = useState<GateName>("H");
  const [target, setTarget] = useState(0);
  const [other, setOther] = useState(1);
  const [angle, setAngle] = useState("pi/2");
  const [error, setError] = useState<string | null>(null);
  const qs = Array.from({ length: qubits }, (_, i) => i);
  const needsTwo = twoQubit(gate);

  const add = () => {
    const theta = isRotation(gate) ? parseAngle(angle) : 0;
    if (theta === null) return setError('Angle: a number of radians or a multiple of π such as "pi/2".');
    const t = Math.min(target, qubits - 1);
    const o = Math.min(other, qubits - 1);
    if (needsTwo && (qubits < 2 || t === o)) return setError("Two-qubit gates need two different qubits.");
    setError(null);
    onAdd(makeOp(gate, t, o, theta));
  };

  return (
    <section className="panel gate-palette">
      <div className="palette-gates" role="toolbar" aria-label="Gates">
        {PALETTE.map((g) => (
          <button
            key={g.gate}
            className={`gate-chip${gate === g.gate ? " active" : ""}`}
            title={g.hint}
            draggable
            onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, g.gate)}
            onClick={() => setGate(g.gate)}
            disabled={twoQubit(g.gate) && qubits < 2}
          >
            {g.label}
          </button>
        ))}
      </div>
      <div className="palette-form">
        <label>
          {gate === "SWAP" ? "Qubit A" : "Target"}{" "}
          <select aria-label="Target qubit" value={Math.min(target, qubits - 1)} onChange={(e) => setTarget(Number(e.target.value))}>
            {qs.map((q) => (
              <option key={q} value={q}>
                q{q}
              </option>
            ))}
          </select>
        </label>
        {needsTwo && (
          <label>
            {gate === "SWAP" ? "Qubit B" : "Control"}{" "}
            <select aria-label="Control qubit" value={Math.min(other, qubits - 1)} onChange={(e) => setOther(Number(e.target.value))}>
              {qs.map((q) => (
                <option key={q} value={q}>
                  q{q}
                </option>
              ))}
            </select>
          </label>
        )}
        {isRotation(gate) && (
          <label>
            Angle <input aria-label="Angle" value={angle} onChange={(e) => setAngle(e.target.value)} />
          </label>
        )}
        <button className="primary" onClick={add}>
          Add {PALETTE.find((p) => p.gate === gate)!.label}
        </button>
        <span className="muted">or drag a gate onto a qubit wire.</span>
      </div>
      {error && (
        <p className="errors" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function CircuitView({
  circuit,
  current,
  onChange,
  onSelectStep,
}: {
  circuit: Circuit;
  current: number;
  onChange: (c: Circuit) => void;
  onSelectStep: (s: number) => void;
}) {
  const [dropRow, setDropRow] = useState<number | null>(null);
  const n = circuit.qubits;

  const onDrop = (q: number) => (e: DragEvent) => {
    e.preventDefault();
    setDropRow(null);
    const gate = e.dataTransfer.getData(DRAG_TYPE) as GateName;
    if (!PALETTE.some((p) => p.gate === gate)) return;
    if (twoQubit(gate) && n < 2) return;
    // Dropped two-qubit gates take the nearest other qubit as control / partner.
    const other = q === n - 1 ? q - 1 : q + 1;
    onChange({ ...circuit, ops: [...circuit.ops, makeOp(gate, q, other, Math.PI / 2)] });
  };

  const move = (i: number, d: -1 | 1) => {
    const ops = circuit.ops.slice();
    const [op] = ops.splice(i, 1);
    ops.splice(i + d, 0, op!);
    onChange({ ...circuit, ops });
  };

  const cell = (op: Op, q: number) => {
    if (op.gate === "SWAP") return op.a === q || op.b === q ? <span className="swap-mark">×</span> : null;
    if (op.gate === "CX" || op.gate === "CZ") {
      if (op.control === q) return <span className="ctrl-dot" aria-label="control" />;
      if (op.target === q) return op.gate === "CX" ? <span className="cx-target">⊕</span> : <span className="ctrl-dot" aria-label="target" />;
      return null;
    }
    return op.target === q ? <span className="gate-box">{opLabel(op)}</span> : null;
  };
  const spans = (op: Op): [number, number] | null => {
    if (op.gate === "SWAP") return [Math.min(op.a, op.b), Math.max(op.a, op.b)];
    if (op.gate === "CX" || op.gate === "CZ") return [Math.min(op.control, op.target), Math.max(op.control, op.target)];
    return null;
  };

  return (
    <section className="panel circuit">
      <div className="circuit-grid" style={{ gridTemplateColumns: `48px repeat(${circuit.ops.length}, 72px) 72px` }}>
        <div />
        {circuit.ops.map((_, i) => (
          <div key={i} className={`step-head${current === i + 1 ? " current" : ""}`}>
            <button className="link" onClick={() => onSelectStep(i + 1)} aria-label={`Show state after step ${i + 1}`}>
              {i + 1}
            </button>
            <span className="step-tools">
              <button className="link" aria-label={`Move step ${i + 1} left`} disabled={i === 0} onClick={() => move(i, -1)}>
                ‹
              </button>
              <button className="link" aria-label={`Move step ${i + 1} right`} disabled={i === circuit.ops.length - 1} onClick={() => move(i, 1)}>
                ›
              </button>
              <button className="link danger" aria-label={`Remove step ${i + 1}`} onClick={() => onChange({ ...circuit, ops: circuit.ops.filter((_, k) => k !== i) })}>
                ×
              </button>
            </span>
          </div>
        ))}
        <div />
        {Array.from({ length: n }, (_, q) => (
          <div key={q} className="circuit-row" style={{ display: "contents" }}>
            <div className="wire-label">q{q}</div>
            {circuit.ops.map((op, i) => {
              const s = spans(op);
              const inSpan = s && q >= s[0] && q <= s[1];
              return (
                <div key={i} className={`wire-cell${current === i + 1 ? " current" : ""}`}>
                  <span className="wire" />
                  {inSpan && <span className={`span-line${q === s![0] ? " top" : q === s![1] ? " bottom" : ""}`} />}
                  {cell(op, q)}
                </div>
              );
            })}
            <div
              className={`wire-cell drop-zone${dropRow === q ? " over" : ""}`}
              data-qubit={q}
              aria-label={`Drop a gate on q${q}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDropRow(q);
              }}
              onDragLeave={() => setDropRow(null)}
              onDrop={onDrop(q)}
            >
              <span className="wire" />
            </div>
          </div>
        ))}
      </div>
      {circuit.ops.length === 0 && <p className="muted">Empty circuit: every qubit stays |0⟩. Add a gate above.</p>}
    </section>
  );
}

/** Oblique projection of the Bloch sphere: z up, y to the right, x toward the viewer. */
function Bloch({ q, v }: { q: number; v: BlochVector }) {
  const R = 52;
  const cx = 70;
  const cy = 66;
  const proj = (x: number, y: number, z: number) => [cx + R * (y - 0.42 * x), cy + R * (-z + 0.32 * x)] as const;
  const [ex, ey] = proj(v.x, v.y, v.z);
  const mixed = v.r < 0.999;
  return (
    <figure className="bloch">
      <svg width={140} height={132} role="img" aria-label={`Bloch vector of q${q}: x ${fmt(v.x, 2)}, y ${fmt(v.y, 2)}, z ${fmt(v.z, 2)}`}>
        <circle className="bloch-sphere" cx={cx} cy={cy} r={R} />
        <ellipse className="bloch-equator" cx={cx} cy={cy} rx={R} ry={R * 0.32} />
        <line className="bloch-axis" x1={cx} y1={cy - R} x2={cx} y2={cy + R} />
        <text className="chart-tick" x={cx} y={cy - R - 4} textAnchor="middle">
          |0⟩
        </text>
        <text className="chart-tick" x={cx} y={cy + R + 12} textAnchor="middle">
          |1⟩
        </text>
        <line className="bloch-vector" x1={cx} y1={cy} x2={ex} y2={ey} />
        <circle className="bloch-tip" cx={ex} cy={ey} r={4} />
      </svg>
      <figcaption>
        <strong>q{q}</strong> <span className="muted bloch-coords">
          ({fmt(v.x, 2)}, {fmt(v.y, 2)}, {fmt(v.z, 2)}) · |r| = {fmt(v.r, 2)}
        </span>
        {mixed && <div className="muted bloch-note">Inside the sphere: entangled with other qubits.</div>}
      </figcaption>
    </figure>
  );
}
