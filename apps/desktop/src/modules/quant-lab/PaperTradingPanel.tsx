import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusTarget } from "../../core/focus";
import { useServices } from "../../core/services";
import { LineChart } from "../../shared/LineChart";
import {
  advance,
  cancelOrder,
  createPortfolio,
  DEFAULT_PAPER_COSTS,
  type Instrument,
  type OrderDraft,
  type OrderStatus,
  type PaperCosts,
  type PaperOrder,
  type PaperPortfolio,
  type PaperSettings,
  PAPER_ENGINE_VERSION,
  placeOrder,
  remainingDays,
  replay,
  tradingCalendar,
  validateOrder,
  validateSettings,
} from "./paper";
import type { Dataset } from "./quant-store";

const newId = () => crypto.randomUUID();
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(2)}%`);
const num = (v: number | null) => (v === null ? "—" : v.toFixed(2));

function money(v: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(v);
  } catch {
    return `${v.toFixed(2)} ${currency}`;
  }
}

const toInstrument = (d: Dataset): Instrument => ({ datasetId: d.id, symbol: d.symbol, bars: d.bars });

/**
 * Paper trading on historical data (doc 03 §05, D-050): virtual cash, orders
 * that fill against the imported bars as simulated time moves forward,
 * positions, a ledger and P&L. ALL MONEY IS VIRTUAL.
 */
export function PaperTradingPanel({ datasets }: { datasets: Dataset[] }) {
  const { quant } = useServices();
  const [portfolios, setPortfolios] = useState<PaperPortfolio[] | null>(null);
  const focusId = useFocusTarget("quant-portfolios");
  const [selectedId, setSelectedId] = useState<string | null>(focusId);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement>(null);

  const refresh = useCallback(async () => setPortfolios(await quant.listPortfolios()), [quant]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (focusId && portfolios?.some((p) => p.id === focusId)) sectionRef.current?.scrollIntoView({ block: "start" });
  }, [focusId, portfolios]);

  const save = async (p: PaperPortfolio) => {
    try {
      await quant.savePortfolio(p);
      setError(null);
      await refresh();
    } catch (e) {
      setError(`Could not save the portfolio: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  if (!portfolios) return null;
  const selected = portfolios.find((p) => p.id === selectedId) ?? portfolios[0];

  return (
    <section className="panel paper-trading" ref={sectionRef}>
      <h2>Paper trading (virtual money, historical replay)</h2>
      <p className="muted">
        Trade a virtual portfolio against your imported prices one simulated day at a time. You only see prices up to the simulated date; orders fill on later bars
        with spread, slippage and commission. Nothing here touches a real broker or real money.
      </p>
      {error && (
        <p className="errors" role="alert">
          {error}
        </p>
      )}
      {portfolios.length > 0 && (
        <div className="measure-bar paper-picker">
          <label>
            Portfolio{" "}
            <select aria-label="Paper portfolio" value={selected?.id} onChange={(e) => setSelectedId(e.target.value)}>
              {portfolios.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {!creating && (
            <button className="link" onClick={() => setCreating(true)}>
              New paper portfolio
            </button>
          )}
        </div>
      )}
      {(creating || portfolios.length === 0) && (
        <CreatePortfolio
          datasets={datasets}
          defaultName={`Paper portfolio ${portfolios.length + 1}`}
          onCancel={portfolios.length > 0 ? () => setCreating(false) : undefined}
          onCreate={async (p) => {
            await save(p);
            setSelectedId(p.id);
            setCreating(false);
          }}
        />
      )}
      {selected && !creating && (
        <PortfolioView
          key={selected.id}
          portfolio={selected}
          datasets={datasets}
          onChange={save}
          onDelete={async () => {
            await quant.deletePortfolio(selected.id);
            setSelectedId(null);
            await refresh();
          }}
        />
      )}
    </section>
  );
}

function CreatePortfolio({ datasets, defaultName, onCreate, onCancel }: { datasets: Dataset[]; defaultName: string; onCreate: (p: PaperPortfolio) => void; onCancel?: () => void }) {
  const [name, setName] = useState(defaultName);
  const [cash, setCash] = useState("10000");
  const [chosen, setChosen] = useState<string[]>(() => (datasets[0] ? [datasets[0].id] : []));
  const picked = useMemo(() => datasets.filter((d) => chosen.includes(d.id)), [datasets, chosen]);
  const calendar = useMemo(() => tradingCalendar(picked.map(toInstrument)), [picked]);
  // Default: one trading year before the end of the data, so there is a year to trade.
  const [start, setStart] = useState("");
  const startDate = start ? calendar.find((d) => d >= start) ?? start : calendar[Math.max(0, calendar.length - 253)] ?? "";
  const [costs, setCosts] = useState<PaperCosts>(DEFAULT_PAPER_COSTS);
  const [errors, setErrors] = useState<string[]>([]);

  const create = () => {
    const currencies = [...new Set(picked.map((d) => d.currency))];
    const settings: PaperSettings = {
      startingCash: Number(cash),
      currency: currencies[0] ?? "",
      instruments: picked.map((d) => ({ datasetId: d.id, symbol: d.symbol })),
      startDate,
      costs,
    };
    const errs = [...(name.trim() && name.trim().length <= 80 ? [] : ["Name: 1–80 characters"]), ...(currencies.length > 1 ? ["All datasets must use the same currency (there is no currency conversion)"] : []), ...validateSettings(settings, picked.map(toInstrument))];
    if (errs.length) return setErrors(errs);
    onCreate(createPortfolio(newId(), name, settings, new Date()));
  };
  const setCost = (k: keyof PaperCosts) => (e: { target: { value: string } }) => setCosts({ ...costs, [k]: Number(e.target.value) });

  return (
    <div className="paper-create">
      <h3>New paper portfolio</h3>
      <div className="form-grid three">
        <label>
          Name
          <input name="paperName" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Starting cash (virtual)
          <input name="paperCash" inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} />
        </label>
        <label>
          Start date (first simulated day)
          <input name="paperStart" placeholder="YYYY-MM-DD" value={start || startDate} onChange={(e) => setStart(e.target.value)} />
        </label>
        <fieldset className="span-3 paper-datasets">
          <legend>Datasets to trade</legend>
          {datasets.map((d) => (
            <label key={d.id} className="check">
              <input type="checkbox" checked={chosen.includes(d.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, d.id] : chosen.filter((x) => x !== d.id))} />
              {d.symbol} ({d.currency}, {d.bars.length} bars)
            </label>
          ))}
        </fieldset>
        <label>
          Commission per order
          <input name="paperCommission" inputMode="decimal" value={costs.commissionPerOrder} onChange={setCost("commissionPerOrder")} />
        </label>
        <label>
          Commission (bps of value)
          <input name="paperCommissionBps" inputMode="decimal" value={costs.commissionBps} onChange={setCost("commissionBps")} />
        </label>
        <span />
        <label>
          Spread (bps, bid to ask)
          <input name="paperSpread" inputMode="decimal" value={costs.spreadBps} onChange={setCost("spreadBps")} />
        </label>
        <label>
          Slippage (bps, market and stop orders)
          <input name="paperSlippage" inputMode="decimal" value={costs.slippageBps} onChange={setCost("slippageBps")} />
        </label>
      </div>
      {errors.length > 0 && (
        <ul className="errors" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div className="measure-bar">
        <button className="primary" onClick={create}>
          Create portfolio
        </button>
        {onCancel && (
          <button className="link" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

function describeOrder(o: PaperOrder): string {
  const price = o.type === "limit" ? ` limit ${num(o.limitPrice)}` : o.type === "stop" ? ` stop ${num(o.stopPrice)}` : " market";
  return `${o.side === "buy" ? "Buy" : "Sell"} ${o.quantity}${price}, ${o.timeInForce === "day" ? "day" : "good till cancelled"}`;
}

function describeStatus(s: OrderStatus | undefined): string {
  if (!s) return "—";
  switch (s.kind) {
    case "open":
      return "Open";
    case "filled":
      return `Filled ${s.on} at ${num(s.price)}`;
    case "cancelled":
      return `Cancelled ${s.on}`;
    case "expired":
      return `Expired ${s.on}`;
    case "rejected":
      return `Rejected ${s.on}: ${s.reason}`;
  }
}

function PortfolioView({ portfolio: p, datasets, onChange, onDelete }: { portfolio: PaperPortfolio; datasets: Dataset[]; onChange: (p: PaperPortfolio) => Promise<void>; onDelete: () => Promise<void> }) {
  const instruments = useMemo(() => datasets.filter((d) => p.settings.instruments.some((i) => i.datasetId === d.id)).map(toInstrument), [datasets, p]);
  const missing = p.settings.instruments.filter((i) => !instruments.some((x) => x.datasetId === i.datasetId));
  const state = useMemo(() => (missing.length ? null : replay(p, instruments)), [p, instruments, missing.length]);
  const [draft, setDraft] = useState<OrderDraft>({ datasetId: p.settings.instruments[0]!.datasetId, side: "buy", quantity: 10, type: "market", limitPrice: null, stopPrice: null, timeInForce: "gtc" });
  const [qty, setQty] = useState("10");
  const [priceText, setPriceText] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const cur = p.settings.currency;

  if (missing.length || !state) {
    return (
      <p className="errors" role="alert">
        This portfolio needs datasets that are no longer available ({missing.map((m) => m.symbol).join(", ")}).
      </p>
    );
  }
  if (p.engineVersion !== PAPER_ENGINE_VERSION) {
    return (
      <p className="errors" role="alert">
        This portfolio was made with paper-trading engine version {p.engineVersion}; this is version {PAPER_ENGINE_VERSION}.
      </p>
    );
  }

  const left = remainingDays(p, instruments);
  const lastClose = (datasetId: string) => {
    const bars = instruments.find((i) => i.datasetId === datasetId)?.bars ?? [];
    for (let i = bars.length - 1; i >= 0; i--) if (bars[i]!.date.slice(0, 10) <= p.currentDate) return bars[i]!.close;
    return null;
  };
  const unrealized = state.positions.reduce((a, x) => a + x.unrealizedPnl, 0);
  const costsPaid = state.fills.reduce((a, f) => a + f.fee + f.slippageCost, 0);
  const symbolOf = (id: string) => p.settings.instruments.find((i) => i.datasetId === id)?.symbol ?? id;

  const submitOrder = () => {
    const price = priceText.trim() === "" ? null : Number(priceText);
    const d: OrderDraft = { ...draft, quantity: Number(qty), limitPrice: draft.type === "limit" ? price : null, stopPrice: draft.type === "stop" ? price : null };
    const errs = validateOrder(p, d, instruments);
    if (errs.length) return setErrors(errs);
    setErrors([]);
    void onChange(placeOrder(p, newId(), d));
  };

  return (
    <div className="paper-portfolio">
      <p className="simulated-banner paper-date" role="status">
        <strong>Simulated date: {p.currentDate}</strong> · historical replay with virtual money · {left} trading day{left === 1 ? "" : "s"} of data left
      </p>
      <div className="kpi-row paper-kpis">
        <Stat label="Equity" value={money(state.equity.at(-1)!, cur)} />
        <Stat label="Cash" value={money(state.cash, cur)} />
        <Stat label="Total return" value={pct(state.metrics.totalReturn)} />
        <Stat label="Realised P&L" value={money(state.realizedPnl, cur)} />
        <Stat label="Unrealised P&L" value={money(unrealized, cur)} />
        <Stat label="Max drawdown" value={pct(state.metrics.maxDrawdown)} />
        <Stat label="Sharpe (risk-free 0)" value={num(state.metrics.sharpe)} />
        <Stat label="Costs paid" value={money(costsPaid, cur)} />
      </div>
      <div className="measure-bar paper-advance">
        <span>Move time forward:</span>
        {[
          [1, "Next day"],
          [5, "+5 days"],
          [20, "+20 days"],
        ].map(([n, label]) => (
          <button key={label} disabled={left === 0} onClick={() => void onChange(advance(p, n as number, instruments))}>
            {label}
          </button>
        ))}
        {left === 0 && <span className="muted">End of the data: no later prices.</span>}
      </div>

      <h3>Place an order</h3>
      <p className="muted">Orders are placed after the close of {p.currentDate} and can fill from the next trading day.</p>
      <div className="form-grid three paper-ticket">
        <label>
          Symbol
          <select name="paperSymbol" value={draft.datasetId} onChange={(e) => setDraft({ ...draft, datasetId: e.target.value })}>
            {p.settings.instruments.map((i) => (
              <option key={i.datasetId} value={i.datasetId}>
                {i.symbol} (last close {num(lastClose(i.datasetId))})
              </option>
            ))}
          </select>
        </label>
        <label>
          Side
          <select name="paperSide" value={draft.side} onChange={(e) => setDraft({ ...draft, side: e.target.value as OrderDraft["side"] })}>
            <option value="buy">Buy</option>
            <option value="sell">Sell</option>
          </select>
        </label>
        <label>
          Quantity (shares)
          <input name="paperQty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
        <label>
          Order type
          <select name="paperType" value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as OrderDraft["type"] })}>
            <option value="market">Market (next open)</option>
            <option value="limit">Limit</option>
            <option value="stop">Stop</option>
          </select>
        </label>
        {draft.type !== "market" ? (
          <label>
            {draft.type === "limit" ? "Limit price" : "Stop price"}
            <input name="paperPrice" inputMode="decimal" value={priceText} onChange={(e) => setPriceText(e.target.value)} />
          </label>
        ) : (
          <span />
        )}
        <label>
          Time in force
          <select name="paperTif" value={draft.timeInForce} onChange={(e) => setDraft({ ...draft, timeInForce: e.target.value as OrderDraft["timeInForce"] })}>
            <option value="gtc">Good till cancelled</option>
            <option value="day">Day (next trading day only)</option>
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
      <button className="primary" onClick={submitOrder}>
        Place order
      </button>

      {p.orders.length > 0 && (
        <>
          <h3>Orders</h3>
          <table className="table paper-orders">
            <thead>
              <tr>
                <th>Placed</th>
                <th>Symbol</th>
                <th>Order</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {[...p.orders].reverse().map((o) => {
                const s = state.status.get(o.id);
                const open = s?.kind === "open" && o.cancelledOn === null;
                return (
                  <tr key={o.id} className={`order-${open ? "open" : s?.kind}`}>
                    <td>{o.placedOn}</td>
                    <td>{symbolOf(o.datasetId)}</td>
                    <td>{describeOrder(o)}</td>
                    <td>{describeStatus(s)}</td>
                    <td>
                      {open && (
                        <button className="link" onClick={() => void onChange(cancelOrder(p, o.id))}>
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}

      <h3>Positions</h3>
      {state.positions.length === 0 ? (
        <p className="muted paper-no-positions">No positions: all cash.</p>
      ) : (
        <table className="table paper-positions">
          <thead>
            <tr>
              <th>Symbol</th>
              <th>Shares</th>
              <th>Average cost</th>
              <th>Last close</th>
              <th>Market value</th>
              <th>Unrealised P&L</th>
            </tr>
          </thead>
          <tbody>
            {state.positions.map((x) => (
              <tr key={x.datasetId}>
                <td>{x.symbol}</td>
                <td>{x.quantity}</td>
                <td>{num(x.averageCost)}</td>
                <td>{num(x.lastPrice)}</td>
                <td>{money(x.marketValue, cur)}</td>
                <td>{money(x.unrealizedPnl, cur)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {state.fills.length > 0 && (
        <>
          <h3>Trade ledger</h3>
          <table className="table paper-ledger">
            <thead>
              <tr>
                <th>Date</th>
                <th>Symbol</th>
                <th>Side</th>
                <th>Shares</th>
                <th>Fill price</th>
                <th>Commission</th>
                <th>Spread and slippage</th>
                <th>Realised P&L</th>
                <th>Cash after</th>
              </tr>
            </thead>
            <tbody>
              {state.fills.map((f) => (
                <tr key={f.orderId}>
                  <td>{f.date}</td>
                  <td>{f.symbol}</td>
                  <td>{f.side}</td>
                  <td>{f.quantity}</td>
                  <td>{f.fillPrice.toFixed(4)}</td>
                  <td>{money(f.fee, cur)}</td>
                  <td>{money(f.slippageCost, cur)}</td>
                  <td>{f.side === "sell" ? money(f.realizedPnl, cur) : "—"}</td>
                  <td>{money(f.cashAfter, cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {state.dates.length > 1 && (
        <LineChart title={`Simulated portfolio value (${cur}, virtual)`} dates={state.dates} series={[{ id: "equity", label: "Portfolio value", values: state.equity, slot: 1 }]} formatValue={(v) => money(v, cur)} height={200} />
      )}

      <p className="muted provenance-line">
        Started {p.settings.startDate} with {money(p.settings.startingCash, cur)} · commission {p.settings.costs.commissionPerOrder} per order + {p.settings.costs.commissionBps} bps · spread{" "}
        {p.settings.costs.spreadBps} bps · slippage {p.settings.costs.slippageBps} bps · engine v{p.engineVersion} · fills and P&L are recomputed from the saved orders and
        prices every time
      </p>
      <div className="measure-bar">
        {!confirmDelete ? (
          <button className="link danger" onClick={() => setConfirmDelete(true)}>
            Delete portfolio
          </button>
        ) : (
          <>
            <span>Delete "{p.name}" and its order history?</span>
            <button className="danger" onClick={() => void onDelete()}>
              Delete
            </button>
            <button className="link" onClick={() => setConfirmDelete(false)}>
              Keep it
            </button>
          </>
        )}
      </div>
    </div>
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
