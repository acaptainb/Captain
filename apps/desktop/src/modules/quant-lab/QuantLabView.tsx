import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusTarget } from "../../core/focus";
import { PaperTradingPanel } from "./PaperTradingPanel";
import { useServices } from "../../core/services";
import { contentHash } from "../../shared/hash";
import { LineChart } from "../../shared/LineChart";
import { ENGINE_VERSION, type BacktestParams, type BacktestResult, DEFAULT_PARAMS, type Metrics, runBacktest, validateParams } from "./backtest";
import { CSV_LIMITS, CsvError, type OhlcvParseResult, parseDate, parseOhlcv } from "./csv";
import { type BacktestRun, type Dataset, datasetLabel, type WalkForwardRun } from "./quant-store";
import { WalkForwardPanel } from "./WalkForwardPanel";

const newId = () => crypto.randomUUID();
const PAGE = 50;

function money(v: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(v);
  } catch {
    return `${v.toFixed(2)} ${currency}`;
  }
}
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(2)}%`);
const num = (v: number | null, d = 2) => (v === null ? "—" : v.toFixed(d));

export function QuantLabView() {
  const { quant } = useServices();
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [runs, setRuns] = useState<BacktestRun[]>([]);
  const [walkForwards, setWalkForwards] = useState<WalkForwardRun[]>([]);
  const refresh = useCallback(async () => {
    setDatasets(await quant.listDatasets());
    setRuns(await quant.listRuns());
    setWalkForwards(await quant.listWalkForwards());
  }, [quant]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <>
      <p className="simulated-banner" role="note">
        <strong>Simulated money only.</strong> Every amount on this page is a simulation on historical data. Nothing here places real orders, and past results do not
        predict future returns.
      </p>
      <ImportDataset onSaved={refresh} />
      <BacktestPanel datasets={datasets} runs={runs} onSaved={refresh} />
      {datasets.length > 0 && <WalkForwardPanel datasets={datasets} saved={walkForwards} onSaved={refresh} />}
      {datasets.length > 0 && <PaperTradingPanel datasets={datasets} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

interface Meta {
  symbol: string;
  currency: string;
  provider: string;
  priceBasis: Dataset["priceBasis"];
  retrievedOn: string;
}

export function validateMeta(m: Meta, today: string): string[] {
  const errs: string[] = [];
  if (!/^[A-Za-z0-9.^=:-]{1,20}$/.test(m.symbol.trim())) errs.push("Symbol: 1–20 letters, digits or . ^ = : -");
  if (!/^[A-Za-z]{3}$/.test(m.currency.trim())) errs.push("Currency: a 3-letter code such as USD");
  if (!m.provider.trim() || m.provider.trim().length > 80) errs.push("Source: say where the data came from (up to 80 characters)");
  const d = parseDate(m.retrievedOn);
  if (!d || d.length !== 10 || d > today) errs.push("Retrieved on: a date (YYYY-MM-DD) not in the future");
  return errs;
}

function ImportDataset({ onSaved }: { onSaved: () => Promise<void> }) {
  const { quant } = useServices();
  const [file, setFile] = useState<{ name: string; hash: string; parsed: OhlcvParseResult } | null>(null);
  const [meta, setMeta] = useState<Meta>({ symbol: "", currency: "USD", provider: "", priceBasis: "unknown", retrievedOn: "" });
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState<string | null>(null);

  const onFile = async (f: File | undefined) => {
    setErrors([]);
    setSaved(null);
    setFile(null);
    if (!f) return;
    if (f.size > CSV_LIMITS.maxFileBytes) return setErrors([`The file is larger than ${CSV_LIMITS.maxFileBytes / 1048576} MB.`]);
    try {
      const text = await f.text();
      const parsed = parseOhlcv(text);
      if (parsed.bars.length === 0) return setErrors(["No valid rows were found."]);
      setFile({ name: f.name, hash: await contentHash(text), parsed });
    } catch (e) {
      setErrors([e instanceof CsvError ? e.message : "The file could not be read."]);
    }
  };

  const save = async () => {
    if (!file) return;
    const errs = validateMeta(meta, new Date().toISOString().slice(0, 10));
    if (errs.length) return setErrors(errs);
    const d: Dataset = {
      id: file.hash,
      symbol: meta.symbol.trim().toUpperCase(),
      currency: meta.currency.trim().toUpperCase(),
      provider: meta.provider.trim(),
      priceBasis: meta.priceBasis,
      retrievedOn: meta.retrievedOn,
      fileName: file.name,
      columns: file.parsed.columns,
      bars: file.parsed.bars,
      skippedRows: file.parsed.skipped.length,
      warnings: file.parsed.warnings,
      importedAt: new Date().toISOString(),
    };
    await quant.saveDataset(d);
    setSaved(datasetLabel(d));
    setFile(null);
    await onSaved();
  };

  const p = file?.parsed;
  const skippedByReason = p ? Object.entries(p.skipped.reduce<Record<string, number[]>>((acc, s) => ({ ...acc, [s.reason]: [...(acc[s.reason] ?? []), s.line] }), {})) : [];

  return (
    <section className="panel quant-import">
      <h2>Price data</h2>
      <p className="muted">
        Choose a CSV of daily prices you are allowed to use (columns such as Date, Open, High, Low, Close, Adj Close, Volume; dates as YYYY-MM-DD). Captain does not
        download market data.
      </p>
      <input type="file" accept=".csv,text/csv" aria-label="Price CSV file" onChange={(e) => void onFile(e.target.files?.[0])} />
      {saved && <p className="ok-line dataset-saved">Saved dataset {saved}.</p>}
      {p && file && (
        <div className="import-preview">
          <p>
            <strong>{file.name}</strong>: <span className="row-count">{p.bars.length} rows</span> from {p.bars[0]!.date} to {p.bars.at(-1)!.date}. Columns: {p.columns.join(", ")}.
          </p>
          {skippedByReason.length > 0 && (
            <ul className="import-skipped muted">
              {skippedByReason.map(([reason, lines]) => (
                <li key={reason}>
                  Skipped {lines.length}: {reason} (line {lines.slice(0, 3).join(", ")}
                  {lines.length > 3 ? ", …" : ""})
                </li>
              ))}
            </ul>
          )}
          {p.warnings.map((w) => (
            <p key={w} className="notice">
              {w}
            </p>
          ))}
          <div className="form-grid three">
            <label>
              Symbol
              <input name="symbol" value={meta.symbol} onChange={(e) => setMeta({ ...meta, symbol: e.target.value })} />
            </label>
            <label>
              Currency
              <input name="currency" value={meta.currency} onChange={(e) => setMeta({ ...meta, currency: e.target.value })} />
            </label>
            <label>
              Retrieved on
              <input name="retrievedOn" placeholder="YYYY-MM-DD" value={meta.retrievedOn} onChange={(e) => setMeta({ ...meta, retrievedOn: e.target.value })} />
            </label>
            <label className="span-2">
              Source / provider
              <input name="provider" value={meta.provider} onChange={(e) => setMeta({ ...meta, provider: e.target.value })} />
            </label>
            <label>
              Prices are
              <select name="priceBasis" value={meta.priceBasis} onChange={(e) => setMeta({ ...meta, priceBasis: e.target.value as Meta["priceBasis"] })}>
                <option value="unknown">Not sure</option>
                <option value="raw">Raw (unadjusted)</option>
                <option value="split-adjusted">Split-adjusted</option>
                <option value="split-and-dividend-adjusted">Split- and dividend-adjusted</option>
              </select>
            </label>
          </div>
          <button className="primary" onClick={() => void save()}>
            Save dataset
          </button>
        </div>
      )}
      {errors.length > 0 && (
        <ul className="errors" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Backtest
// ---------------------------------------------------------------------------

function BacktestPanel({ datasets, runs, onSaved }: { datasets: Dataset[]; runs: BacktestRun[]; onSaved: () => Promise<void> }) {
  const { quant } = useServices();
  // Opened from search: preselect that dataset, or the dataset of that saved run.
  const focusRun = useFocusTarget("quant-runs");
  const focusDataset = useFocusTarget("quant-datasets");
  const [datasetId, setDatasetId] = useState(focusDataset ?? "");
  const focusApplied = useRef(false);
  const formRef = useRef<HTMLElement>(null);
  const focusRowRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (focusApplied.current) return;
    if (focusDataset && datasets.some((d) => d.id === focusDataset)) {
      focusApplied.current = true;
      formRef.current?.scrollIntoView({ block: "start" });
    }
    const r = focusRun ? runs.find((x) => x.id === focusRun) : undefined;
    if (r) {
      focusApplied.current = true;
      if (datasets.some((d) => d.id === r.datasetId)) setDatasetId(r.datasetId);
      focusRowRef.current?.scrollIntoView({ block: "center" });
    }
  }, [focusDataset, focusRun, datasets, runs]);
  const [params, setParams] = useState<BacktestParams>(DEFAULT_PARAMS);
  const [result, setResult] = useState<{ run: BacktestRun; data: BacktestResult; dataset: Dataset; reproduced?: boolean } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const dataset = datasets.find((d) => d.id === datasetId) ?? datasets[0];
  const hasAdj = !!dataset?.bars.every((b) => b.adjClose !== null);
  const hasOpen = !!dataset?.bars.every((b) => b.open !== null);
  // Offer only choices the data supports.
  const effective: BacktestParams = { ...params, basis: hasAdj ? params.basis : "close", execution: hasOpen ? params.execution : "next-close" };

  if (datasets.length === 0) {
    return (
      <section className="panel">
        <h2>Backtest</h2>
        <p className="muted empty-datasets">Save a price dataset above to run a backtest.</p>
      </section>
    );
  }

  const setNum = (k: keyof BacktestParams) => (e: { target: { value: string } }) => setParams({ ...params, [k]: Number(e.target.value) });

  const run = async (ds: Dataset, p: BacktestParams, previous?: BacktestRun) => {
    const errs = validateParams(p, ds.bars);
    if (errs.length) return setErrors(errs);
    setErrors([]);
    const data = runBacktest(ds.bars, p);
    if (previous) {
      const same = JSON.stringify(previous.metrics) === JSON.stringify(data.metrics) && JSON.stringify(previous.fills) === JSON.stringify(data.fills);
      return setResult({ run: previous, data, dataset: ds, reproduced: same });
    }
    const saved: BacktestRun = {
      id: newId(),
      datasetId: ds.id,
      datasetLabel: datasetLabel(ds),
      engineVersion: ENGINE_VERSION,
      params: p,
      createdAt: new Date().toISOString(),
      metrics: data.metrics,
      benchmark: data.benchmark,
      fills: data.fills,
    };
    await quant.saveRun(saved);
    setResult({ run: saved, data, dataset: ds });
    await onSaved();
  };

  return (
    <>
      <section className="panel backtest-form" ref={formRef}>
        <h2>Backtest: moving-average crossover (long only)</h2>
        <p className="muted">Holds the asset while the fast average is above the slow one. Signals use closing prices up to the signal day; trades fill on the next day.</p>
        <div className="form-grid three">
          <label className="span-3">
            Dataset
            <select aria-label="Dataset" value={dataset?.id} onChange={(e) => setDatasetId(e.target.value)}>
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {datasetLabel(d)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fast window (days)
            <input name="fast" inputMode="numeric" value={params.fast} onChange={setNum("fast")} />
          </label>
          <label>
            Slow window (days)
            <input name="slow" inputMode="numeric" value={params.slow} onChange={setNum("slow")} />
          </label>
          <label>
            Starting capital (simulated, {dataset?.currency})
            <input name="initialCapital" inputMode="decimal" value={params.initialCapital} onChange={setNum("initialCapital")} />
          </label>
          <label>
            Fee per trade (bps)
            <input name="feeBps" inputMode="decimal" value={params.feeBps} onChange={setNum("feeBps")} />
          </label>
          <label>
            Slippage per trade (bps)
            <input name="slippageBps" inputMode="decimal" value={params.slippageBps} onChange={setNum("slippageBps")} />
          </label>
          <label className="check">
            <input type="checkbox" checked={params.wholeShares} onChange={(e) => setParams({ ...params, wholeShares: e.target.checked })} />
            Whole shares only
          </label>
          <label>
            Prices
            <select name="basis" value={effective.basis} disabled={!hasAdj} onChange={(e) => setParams({ ...params, basis: e.target.value as BacktestParams["basis"] })}>
              <option value="adjusted">Adjusted close</option>
              <option value="close">Close</option>
            </select>
          </label>
          <label>
            Fill at
            <select name="execution" value={effective.execution} disabled={!hasOpen} onChange={(e) => setParams({ ...params, execution: e.target.value as BacktestParams["execution"] })}>
              <option value="next-open">Next day's open</option>
              <option value="next-close">Next day's close</option>
            </select>
          </label>
        </div>
        {errors.length > 0 && (
          <ul className="errors" role="alert">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        <button className="primary" onClick={() => dataset && void run(dataset, effective)}>
          Run backtest
        </button>
      </section>

      {result && <Results key={result.run.id + String(result.reproduced)} {...result} />}

      {runs.length > 0 && (
        <section className="panel">
          <h2>Saved runs</h2>
          <table className="table runs-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Dataset</th>
                <th>Parameters</th>
                <th>Simulated return</th>
                <th>Max drawdown</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} ref={r.id === focusRun ? focusRowRef : undefined} className={r.id === focusRun ? "focused" : undefined} aria-current={r.id === focusRun ? "true" : undefined}>
                  <td>{new Date(r.createdAt).toLocaleString()}</td>
                  <td>{r.datasetLabel}</td>
                  <td className="muted">
                    SMA {r.params.fast}/{r.params.slow}, fee {r.params.feeBps} bps, slip {r.params.slippageBps} bps
                  </td>
                  <td>{pct(r.metrics.totalReturn)}</td>
                  <td>{pct(r.metrics.maxDrawdown)}</td>
                  <td>
                    <button
                      className="link"
                      onClick={async () => {
                        const ds = await quant.getDataset(r.datasetId);
                        if (ds) await run(ds, r.params, r);
                        else setErrors(["The dataset for this run is no longer available."]);
                      }}
                    >
                      Reproduce
                    </button>{" "}
                    <button
                      className="link muted"
                      onClick={() => void quant.deleteRun(r.id).then(onSaved)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

function MetricsTable({ m, b, currency }: { m: Metrics; b: Metrics; currency: string }) {
  const rows: [string, (x: Metrics) => string][] = [
    ["Final equity", (x) => money(x.finalEquity, currency)],
    ["Total return", (x) => pct(x.totalReturn)],
    ["Annualised return (CAGR)", (x) => pct(x.cagr)],
    ["Annualised volatility", (x) => pct(x.annualVolatility)],
    ["Sharpe ratio (risk-free 0)", (x) => num(x.sharpe)],
    ["Max drawdown", (x) => pct(x.maxDrawdown)],
    ["Time in market", (x) => pct(x.exposure)],
    ["Trades (fills)", (x) => String(x.fills)],
    ["Fees paid", (x) => money(x.totalFees, currency)],
    ["Slippage cost", (x) => money(x.totalSlippage, currency)],
  ];
  return (
    <table className="table metrics-table">
      <thead>
        <tr>
          <th>Simulated result</th>
          <th>Strategy</th>
          <th>Buy and hold</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, f]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{f(m)}</td>
            <td>{f(b)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Results({ run, data, dataset, reproduced }: { run: BacktestRun; data: BacktestResult; dataset: Dataset; reproduced?: boolean }) {
  const [tradePage, setTradePage] = useState(0);
  const [rowPage, setRowPage] = useState(0);
  const cur = dataset.currency;
  const markers = useMemo(() => {
    const at = new Map(data.dates.map((d, i) => [d, i]));
    return data.fills.map((f) => ({ index: at.get(f.date)!, kind: f.side }));
  }, [data]);
  const p = run.params;
  const trades = data.fills.slice(tradePage * PAGE, tradePage * PAGE + PAGE);
  const rows = data.dates.slice(rowPage * PAGE, rowPage * PAGE + PAGE);

  return (
    <section className="panel backtest-results">
      <h2>Simulated results</h2>
      {reproduced !== undefined && (
        <p className={reproduced ? "ok-line reproduce-ok" : "errors reproduce-bad"} role="status">
          {reproduced ? "Reproduced: re-running this saved run gave identical results." : "Re-running gave different results than when the run was saved."}
        </p>
      )}
      <p className="muted provenance-line">
        {dataset.symbol} · {cur} · source: {dataset.provider} · declared basis: {dataset.priceBasis} · retrieved {dataset.retrievedOn} · snapshot {dataset.id.slice(0, 12)}… ·
        engine v{run.engineVersion} · SMA {p.fast}/{p.slow}, {p.basis === "adjusted" ? "adjusted closes" : "closes"}, fills at {p.execution === "next-open" ? "next open" : "next close"}, fee{" "}
        {p.feeBps} bps, slippage {p.slippageBps} bps{p.wholeShares ? ", whole shares" : ""}
      </p>
      {data.unaffordableBuys > 0 && (
        <p className="notice">
          On {data.unaffordableBuys} day(s) the signal said buy but the simulated cash could not cover one whole share.
        </p>
      )}
      <MetricsTable m={data.metrics} b={data.benchmark} currency={cur} />

      <LineChart
        title={`${dataset.symbol} price (${p.basis === "adjusted" ? "adjusted close" : "close"}, ${cur}) with moving averages`}
        dates={data.dates}
        series={[
          { id: "price", label: "Price", values: data.closes, slot: 1 },
          { id: "fast", label: `SMA ${p.fast}`, values: data.fastSma, slot: 2 },
          { id: "slow", label: `SMA ${p.slow}`, values: data.slowSma, slot: 3 },
        ]}
        markers={markers}
        formatValue={(v) => money(v, cur)}
        formatTick={(v) => v.toLocaleString(undefined, { maximumFractionDigits: 2 })}
      />
      <LineChart
        title={`Simulated equity (${cur})`}
        dates={data.dates}
        series={[
          { id: "strategy", label: "Strategy", values: data.equity, slot: 1 },
          { id: "bh", label: "Buy and hold", values: data.benchmarkEquity, slot: 2 },
        ]}
        formatValue={(v) => money(v, cur)}
        formatTick={(v) => (Math.abs(v) >= 10_000 ? `${(v / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}K` : v.toLocaleString())}
      />

      <h3>Simulated trades</h3>
      {data.fills.length === 0 ? (
        <p className="muted">No trades: the signal never changed.</p>
      ) : (
        <>
          <table className="table trades-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Side</th>
                <th>Quantity</th>
                <th>Reference price</th>
                <th>Fill price</th>
                <th>Fee</th>
                <th>Cash after</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((f, i) => (
                <tr key={tradePage * PAGE + i}>
                  <td>{f.date}</td>
                  <td>{f.side === "buy" ? "▲ Buy" : "▼ Sell"}</td>
                  <td>{Number.isInteger(f.quantity) ? f.quantity : f.quantity.toFixed(4)}</td>
                  <td>{money(f.price, cur)}</td>
                  <td>{money(f.fillPrice, cur)}</td>
                  <td>{money(f.fee, cur)}</td>
                  <td>{money(f.cashAfter, cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={tradePage} total={data.fills.length} onPage={setTradePage} />
        </>
      )}

      <details className="data-table">
        <summary>Data table (daily values behind the charts)</summary>
        <table className="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Price</th>
              <th>SMA {p.fast}</th>
              <th>SMA {p.slow}</th>
              <th>Strategy equity</th>
              <th>Buy-and-hold equity</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d, k) => {
              const i = rowPage * PAGE + k;
              return (
                <tr key={d}>
                  <td>{d}</td>
                  <td>{num(data.closes[i]!)}</td>
                  <td>{num(data.fastSma[i] ?? null)}</td>
                  <td>{num(data.slowSma[i] ?? null)}</td>
                  <td>{money(data.equity[i]!, cur)}</td>
                  <td>{money(data.benchmarkEquity[i]!, cur)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Pager page={rowPage} total={data.dates.length} onPage={setRowPage} />
      </details>

      <h3>Assumptions and limits</h3>
      <ul className="assumptions muted">
        <li>Signals use closing prices up to and including the signal day; trades fill the next trading day (no look-ahead).</li>
        <li>Slippage moves every fill against the trade; the fee is charged on each fill's notional.</li>
        <li>Not modelled: dividends paid as cash, taxes, borrowing, partial fills, market impact, survivorship bias.</li>
        <li>One in-sample run on one parameter set. No out-of-sample or walk-forward test yet, so treat results as illustrative.</li>
      </ul>
    </section>
  );
}

function Pager({ page, total, onPage }: { page: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / PAGE));
  if (pages <= 1) return null;
  return (
    <div className="pager">
      <span className="muted page-info">
        {page * PAGE + 1}–{Math.min(total, (page + 1) * PAGE)} of {total}
      </span>
      <button disabled={page === 0} onClick={() => onPage(page - 1)}>
        ← Previous
      </button>
      <button disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>
        Next →
      </button>
    </div>
  );
}
