import { useEffect, useMemo, useRef, useState } from "react";
import { useFocusTarget } from "../../core/focus";
import { isActive } from "../../core/jobs";
import { useServices } from "../../core/services";
import { useJobs } from "../../core/use-jobs";
import { JobStatus } from "../../shell/JobsPanel";
import { LineChart } from "../../shared/LineChart";
import { type BacktestParams, DEFAULT_PARAMS, type Metrics } from "./backtest";
import type { Dataset, WalkForwardRun } from "./quant-store";
import { DEFAULT_WALK_FORWARD, type WalkForwardOptions, type WalkForwardResult, candidatePairs, describeOptimismGap, parseCandidates, validateWalkForward } from "./walkforward";
import { compareWithSaved, reproductionBlockers, toWalkForwardRun } from "./walkforward-run";

/**
 * Display context per walk-forward job, kept for the session so the panel can
 * reattach after navigating away. `reproduce` marks a re-run of a saved test.
 */
const jobContext = new Map<string, { datasetId: string; params: BacktestParams; reproduce?: WalkForwardRun }>();

const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(2)}%`);
const num = (v: number | null) => (v === null ? "—" : v.toFixed(2));

function money(v: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(v);
  } catch {
    return `${v.toFixed(2)} ${currency}`;
  }
}

/**
 * Walk-forward test (D-046): re-optimise on each training window, trade only the
 * next unseen window. The honest answer to "does this strategy work, or did I
 * just fit the past?". All amounts are simulated.
 */
export function WalkForwardPanel({ datasets, saved, onSaved }: { datasets: Dataset[]; saved: WalkForwardRun[]; onSaved: () => Promise<void> }) {
  const [datasetId, setDatasetId] = useState("");
  const [fast, setFast] = useState(DEFAULT_WALK_FORWARD.fastCandidates.join(", "));
  const [slow, setSlow] = useState(DEFAULT_WALK_FORWARD.slowCandidates.join(", "));
  const [trainBars, setTrainBars] = useState(String(DEFAULT_WALK_FORWARD.trainBars));
  const [testBars, setTestBars] = useState(String(DEFAULT_WALK_FORWARD.testBars));
  const [anchored, setAnchored] = useState(false);
  const [feeBps, setFeeBps] = useState(String(DEFAULT_PARAMS.feeBps));
  const [slippageBps, setSlippageBps] = useState(String(DEFAULT_PARAMS.slippageBps));
  const [errors, setErrors] = useState<string[]>([]);
  const { jobs, quant } = useServices();
  const jobList = useJobs();
  // Reattach to the most recent walk-forward job (it keeps running while this view is closed).
  const [jobId, setJobId] = useState<string | null>(() => jobs.latest("walk-forward")?.id ?? null);
  const job = jobId ? jobList.find((j) => j.id === jobId) : undefined;
  const context = jobId ? jobContext.get(jobId) : undefined;
  const result = job?.state === "succeeded" ? jobs.resultOf<WalkForwardResult>(job.id) : undefined;
  const resultDataset = context ? datasets.find((d) => d.id === context.datasetId) : undefined;
  const busy = !!job && isActive(job.state);

  const dataset = datasets.find((d) => d.id === datasetId) ?? datasets[0];
  if (!dataset) return null;

  const submit = (ds: Dataset, params: BacktestParams, options: WalkForwardOptions, reproduce?: WalkForwardRun) => {
    // Runs in a background worker: the interface stays responsive however large the test.
    const { id, result } = jobs.submit<WalkForwardResult>("walk-forward", `${reproduce ? "Walk-forward re-run" : "Walk-forward test"} · ${ds.symbol}`, { bars: ds.bars, params, options });
    jobContext.set(id, { datasetId: ds.id, params, reproduce });
    setJobId(id);
    setErrors([]);
    if (reproduce) return;
    // Saved when the job succeeds, even if this view has been closed meanwhile.
    result.then(
      async (r) => {
        try {
          await quant.saveWalkForward(await toWalkForwardRun(id, ds, params, options, r, new Date()));
          await onSaved();
        } catch (e) {
          setErrors([`The test finished but could not be saved: ${e instanceof Error ? e.message : String(e)}`]);
        }
      },
      () => undefined, // failed or cancelled: the job status says so
    );
  };

  const rerun = (r: WalkForwardRun) => {
    const ds = datasets.find((d) => d.id === r.datasetId);
    const blockers = reproductionBlockers(r, ds);
    if (blockers.length || !ds) return setErrors(blockers);
    setDatasetId(ds.id);
    setFast(r.options.fastCandidates.join(", "));
    setSlow(r.options.slowCandidates.join(", "));
    setTrainBars(String(r.options.trainBars));
    setTestBars(String(r.options.testBars));
    setAnchored(r.options.anchored);
    setFeeBps(String(r.params.feeBps));
    setSlippageBps(String(r.params.slippageBps));
    submit(ds, r.params, r.options, r);
  };

  const run = () => {
    const f = parseCandidates(fast);
    const s = parseCandidates(slow);
    const options = { fastCandidates: f ?? [], slowCandidates: s ?? [], trainBars: Number(trainBars), testBars: Number(testBars), anchored };
    const errs = [...(f ? [] : ["Fast candidates: whole numbers separated by commas"]), ...(s ? [] : ["Slow candidates: whole numbers separated by commas"])];
    const fee = Number(feeBps);
    const slip = Number(slippageBps);
    if (!(fee >= 0 && fee <= 1000)) errs.push("Fee must be 0–1000 bps");
    if (!(slip >= 0 && slip <= 1000)) errs.push("Slippage must be 0–1000 bps");
    if (!errs.length) errs.push(...validateWalkForward(options, dataset.bars.length));
    if (errs.length) return setErrors(errs);
    const hasAdj = dataset.bars.every((b) => b.adjClose !== null);
    const hasOpen = dataset.bars.every((b) => b.open !== null);
    const params: BacktestParams = { ...DEFAULT_PARAMS, feeBps: fee, slippageBps: slip, basis: hasAdj ? "adjusted" : "close", execution: hasOpen ? "next-open" : "next-close" };
    submit(dataset, params, options);
  };

  return (
    <section className="panel walk-forward">
      <h2>Walk-forward test (out of sample)</h2>
      <p className="muted">
        For each period, the best pair is chosen using only the training window, then traded on the next window it has never seen. Only those unseen windows count.
        This shows how much of a backtest's result was just fitting the past.
      </p>
      <div className="form-grid three">
        <label className="span-3">
          Dataset
          <select aria-label="Walk-forward dataset" value={dataset.id} onChange={(e) => setDatasetId(e.target.value)}>
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.symbol} · {d.bars.length} bars
              </option>
            ))}
          </select>
        </label>
        <label>
          Fast windows to try
          <input name="wfFast" value={fast} onChange={(e) => setFast(e.target.value)} />
        </label>
        <label>
          Slow windows to try
          <input name="wfSlow" value={slow} onChange={(e) => setSlow(e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={anchored} onChange={(e) => setAnchored(e.target.checked)} />
          Anchored (training always starts at the first bar)
        </label>
        <label>
          Training window (bars)
          <input name="wfTrain" inputMode="numeric" value={trainBars} onChange={(e) => setTrainBars(e.target.value)} />
        </label>
        <label>
          Test window (bars)
          <input name="wfTest" inputMode="numeric" value={testBars} onChange={(e) => setTestBars(e.target.value)} />
        </label>
        <span />
        <label>
          Fee per trade (bps)
          <input name="wfFee" inputMode="decimal" value={feeBps} onChange={(e) => setFeeBps(e.target.value)} />
        </label>
        <label>
          Slippage per trade (bps)
          <input name="wfSlip" inputMode="decimal" value={slippageBps} onChange={(e) => setSlippageBps(e.target.value)} />
        </label>
      </div>
      {errors.length > 0 && (
        <ul className="errors" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <button className="primary" onClick={run} disabled={busy}>
        {busy ? "Running…" : "Run walk-forward test"}
      </button>
      {job && job.state !== "succeeded" && <JobStatus job={job} />}
      {result && resultDataset && context && <WalkForwardResults key={job!.id} r={result} dataset={resultDataset} params={context.params} reproduce={context.reproduce} />}
      {saved.length > 0 && (
        <SavedWalkForwards
          saved={saved}
          busy={busy}
          onRerun={rerun}
          onDelete={(id) => void quant.deleteWalkForward(id).then(() => onSaved())}
        />
      )}
    </section>
  );
}

function SavedWalkForwards({
  saved,
  busy,
  onRerun,
  onDelete,
}: {
  saved: WalkForwardRun[];
  busy: boolean;
  onRerun: (r: WalkForwardRun) => void;
  onDelete: (id: string) => void;
}) {
  // Opened from search: highlight that saved test.
  const focusId = useFocusTarget("quant-walkforward");
  const focusRef = useRef<HTMLTableRowElement>(null);
  const scrolled = useRef(false);
  useEffect(() => {
    if (!scrolled.current && focusRef.current) {
      scrolled.current = true;
      focusRef.current.scrollIntoView({ block: "center" });
    }
  }, [saved]);
  return (
    <div className="wf-saved">
      <h3>Saved walk-forward tests</h3>
      <table className="table wf-saved-table">
        <thead>
          <tr>
            <th>When</th>
            <th>Dataset</th>
            <th>Windows</th>
            <th>Out-of-sample return</th>
            <th>Buy and hold</th>
            <th>Sharpe: in-sample → out-of-sample</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {saved.map((r) => (
            <tr key={r.id} ref={r.id === focusId ? focusRef : undefined} className={r.id === focusId ? "focused" : undefined} aria-current={r.id === focusId ? "true" : undefined}>
              <td>{new Date(r.createdAt).toLocaleString()}</td>
              <td>{r.datasetLabel}</td>
              <td className="muted">
                {r.options.anchored ? "anchored" : "rolling"}, train {r.options.trainBars}, test {r.options.testBars}, {r.folds.length} folds × {r.pairsPerFold} pairs
              </td>
              <td>{pct(r.oos.totalReturn)}</td>
              <td>{pct(r.benchmark.totalReturn)}</td>
              <td>
                {num(r.meanTrainSharpe)} → {num(r.oosSharpe)}
              </td>
              <td>
                <button className="link" disabled={busy} onClick={() => onRerun(r)}>
                  Re-run and check
                </button>{" "}
                <button className="link muted" disabled={busy} onClick={() => onDelete(r.id)}>
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReproduceCheck({ run, r }: { run: WalkForwardRun; r: WalkForwardResult }) {
  const [check, setCheck] = useState<{ identical: boolean; message: string } | null>(null);
  useEffect(() => {
    let live = true;
    void compareWithSaved(run, r).then((c) => live && setCheck(c));
    return () => {
      live = false;
    };
  }, [run, r]);
  if (!check) return <p className="muted">Checking against the saved fingerprint…</p>;
  return (
    <p className={check.identical ? "ok-line reproduce-ok" : "errors reproduce-bad"} role="status">
      {check.message}
    </p>
  );
}

function WalkForwardResults({ r, dataset, params, reproduce }: { r: WalkForwardResult; dataset: Dataset; params: BacktestParams; reproduce?: WalkForwardRun }) {
  const cur = dataset.currency;
  const d = (i: number) => dataset.bars[i]!.date.slice(0, 10);
  const rows: [string, (m: Metrics) => string][] = [
    ["Final equity", (m) => money(m.finalEquity, cur)],
    ["Total return", (m) => pct(m.totalReturn)],
    ["Annualised return (CAGR)", (m) => pct(m.cagr)],
    ["Sharpe ratio (risk-free 0)", (m) => num(m.sharpe)],
    ["Max drawdown", (m) => pct(m.maxDrawdown)],
    ["Trades (fills)", (m) => String(m.fills)],
  ];
  const fasts = [...new Set(r.sensitivity.map((c) => c.fast))];
  const slows = [...new Set(r.sensitivity.map((c) => c.slow))];
  const best = useMemo(() => r.sensitivity.reduce((a, b) => ((b.sharpe ?? -Infinity) > (a.sharpe ?? -Infinity) ? b : a)), [r]);

  return (
    <div className="walk-forward-results">
      {reproduce && <ReproduceCheck run={reproduce} r={r} />}
      <p className="muted provenance-line">
        {dataset.symbol} · out-of-sample {d(r.folds[0]!.testStart)} to {d(r.folds.at(-1)!.testEnd)} · {r.folds.length} folds · {candidatePairs({ fastCandidates: fasts, slowCandidates: slows }).length}{" "}
        pairs tried per fold · fee {params.feeBps} bps, slippage {params.slippageBps} bps · fills at {params.execution === "next-open" ? "next open" : "next close"}
      </p>
      <table className="table metrics-table wf-metrics">
        <thead>
          <tr>
            <th>Simulated out-of-sample result</th>
            <th>Walk-forward strategy</th>
            <th>Buy and hold (same period)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, f]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{f(r.oos.metrics)}</td>
              <td>{f(r.oos.benchmark)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="optimism-gap">
        Optimism gap: the chosen pairs averaged a Sharpe of <strong>{num(r.meanTrainSharpe)}</strong> on their training windows but achieved <strong>{num(r.oosSharpe)}</strong> out of
        sample. {describeOptimismGap(r.meanTrainSharpe, r.oosSharpe)}
      </p>

      <LineChart
        title={`Simulated out-of-sample equity (${cur})`}
        dates={r.oos.dates}
        series={[
          { id: "wf", label: "Walk-forward strategy", values: r.oos.equity, slot: 1 },
          { id: "bh", label: "Buy and hold", values: r.oos.benchmarkEquity, slot: 2 },
        ]}
        formatValue={(v) => money(v, cur)}
        height={220}
      />

      <h3>Folds</h3>
      <table className="table wf-folds">
        <thead>
          <tr>
            <th>#</th>
            <th>Trained on</th>
            <th>Tested on</th>
            <th>Chosen pair</th>
            <th>In-sample Sharpe</th>
            <th>Test-window return</th>
          </tr>
        </thead>
        <tbody>
          {r.folds.map((f) => (
            <tr key={f.index}>
              <td>{f.index + 1}</td>
              <td>
                {d(f.trainStart)} – {d(f.trainEnd)}
              </td>
              <td>
                {d(f.testStart)} – {d(f.testEnd)}
              </td>
              <td>
                SMA {f.chosen.fast}/{f.chosen.slow}
              </td>
              <td>{num(f.trainSharpe)}</td>
              <td>{pct(f.testReturn)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Parameter sensitivity (Sharpe over the whole dataset)</h3>
      <p className="muted">
        In-sample by construction, so use it to judge robustness, not to pick a winner. A good region is a broad plateau of similar values; a single bright cell is
        usually luck.
      </p>
      <table className="table wf-sensitivity">
        <thead>
          <tr>
            <th>Fast ↓ · Slow →</th>
            {slows.map((s) => (
              <th key={s}>{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {fasts.map((f) => (
            <tr key={f}>
              <th scope="row">{f}</th>
              {slows.map((s) => {
                const c = r.sensitivity.find((x) => x.fast === f && x.slow === s);
                const isBest = c && c === best;
                return <td key={s} className={isBest ? "best-cell" : undefined}>{c ? `${num(c.sharpe)}${isBest ? " (best)" : ""}` : "—"}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="assumptions muted">
        <li>Each fold starts the strategy from the previous fold's position: one continuous simulation, with parameters switching at fold boundaries.</li>
        <li>Choosing among many pairs still overfits within each training window; the out-of-sample numbers are the ones to trust.</li>
        <li>Each completed test is saved with its inputs and a SHA-256 fingerprint of the full result. Use "Re-run and check" to confirm it reproduces exactly.</li>
      </ul>
    </div>
  );
}
