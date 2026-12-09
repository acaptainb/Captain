/**
 * Paper trading on historical data (doc 03 §05, D-050). ALL MONEY IS VIRTUAL.
 *
 * A portfolio stores only its inputs: settings, the orders the user placed
 * (with the simulated date they were placed and, if cancelled, the date they
 * were cancelled), and the current simulated date. Everything else (fills,
 * cash, positions, P&L, equity) is recomputed by replaying the historical bars,
 * so a portfolio is always reproducible from its datasets.
 *
 * Time rules (no look-ahead):
 * - The user acts after the close of the current simulated day.
 * - An order placed on day D can fill from the next bar of its symbol after D.
 * - A cancel on day C takes effect after C's close (the order could still have filled on C).
 * - A "day" order lives for one bar of its symbol; "good till cancelled" stays open.
 *
 * Prices: bar prices are treated as mid prices. Buys pay the ask (mid plus half
 * the spread), sells receive the bid. Market and stop orders also suffer adverse
 * slippage; a limit order fills at its limit price or better. Commission is a
 * fixed amount per order plus basis points of the traded value. No margin and no
 * short selling: a buy needs the cash, a sell needs the shares, at fill time.
 */
import { computeMetrics, type Fill, type Metrics } from "./backtest";
import type { Bar } from "./csv";

export const PAPER_ENGINE_VERSION = 1;

export interface PaperCosts {
  commissionPerOrder: number;
  commissionBps: number;
  spreadBps: number;
  slippageBps: number;
}

export const DEFAULT_PAPER_COSTS: PaperCosts = { commissionPerOrder: 1, commissionBps: 0, spreadBps: 5, slippageBps: 5 };

export interface PaperSettings {
  startingCash: number;
  currency: string;
  /** Datasets (by SHA-256 id) the portfolio can trade, with their symbols for display. */
  instruments: { datasetId: string; symbol: string }[];
  /** First simulated day; the portfolio starts in cash at its close. */
  startDate: string;
  costs: PaperCosts;
}

export type OrderSide = "buy" | "sell";
export type OrderType = "market" | "limit" | "stop";
export type TimeInForce = "day" | "gtc";

export interface PaperOrder {
  id: string;
  datasetId: string;
  side: OrderSide;
  quantity: number;
  type: OrderType;
  limitPrice: number | null;
  stopPrice: number | null;
  timeInForce: TimeInForce;
  placedOn: string;
  cancelledOn: string | null;
}

export interface PaperPortfolio {
  id: string;
  name: string;
  createdAt: string;
  engineVersion: number;
  settings: PaperSettings;
  /** In the order they were placed. */
  orders: PaperOrder[];
  /** The simulated "today": the user has seen bars up to and including this date. */
  currentDate: string;
}

export interface PaperFill extends Fill {
  orderId: string;
  datasetId: string;
  symbol: string;
  /** Spread and slippage paid versus the mid price, in currency. */
  slippageCost: number;
  /** Realised profit or loss of a sell (after costs); 0 for buys. */
  realizedPnl: number;
}

export type OrderStatus =
  | { kind: "open" }
  | { kind: "filled"; on: string; price: number }
  | { kind: "cancelled"; on: string }
  | { kind: "expired"; on: string }
  | { kind: "rejected"; on: string; reason: string };

export interface PositionView {
  datasetId: string;
  symbol: string;
  quantity: number;
  /** Includes buy commissions and spread. */
  averageCost: number;
  lastPrice: number;
  marketValue: number;
  unrealizedPnl: number;
}

export interface PaperState {
  dates: string[];
  equity: number[];
  cash: number;
  positions: PositionView[];
  fills: PaperFill[];
  status: Map<string, OrderStatus>;
  realizedPnl: number;
  metrics: Metrics;
}

export interface Instrument {
  datasetId: string;
  symbol: string;
  bars: readonly Bar[];
}

export class PaperError extends Error {}

const day = (d: string) => d.slice(0, 10);

/** Every date on which at least one instrument has a bar, ascending. */
export function tradingCalendar(instruments: readonly Instrument[]): string[] {
  return [...new Set(instruments.flatMap((i) => i.bars.map((b) => day(b.date))))].sort();
}

function barIndex(instruments: readonly Instrument[]): Map<string, Map<string, Bar>> {
  const m = new Map<string, Map<string, Bar>>();
  for (const i of instruments) {
    const byDay = new Map<string, Bar>();
    for (const b of i.bars) if (!byDay.has(day(b.date))) byDay.set(day(b.date), b);
    m.set(i.datasetId, byDay);
  }
  return m;
}

/** Fill price for an order on a bar, or null if it does not execute. `mid` is the reference price used. */
export function executionPrice(o: Pick<PaperOrder, "side" | "type" | "limitPrice" | "stopPrice">, bar: Bar, costs: PaperCosts): { price: number; mid: number } | null {
  const h = costs.spreadBps / 20_000;
  const slip = costs.slippageBps / 10_000;
  const ask = (p: number) => p * (1 + h);
  const bid = (p: number) => p * (1 - h);
  const open = bar.open;
  const lo = bar.low ?? Math.min(open ?? bar.close, bar.close);
  const hi = bar.high ?? Math.max(open ?? bar.close, bar.close);
  const first = open ?? bar.close;
  if (o.type === "market") {
    return o.side === "buy" ? { price: ask(first) * (1 + slip), mid: first } : { price: bid(first) * (1 - slip), mid: first };
  }
  if (o.type === "limit") {
    const L = o.limitPrice!;
    if (o.side === "buy") {
      if (open !== null && ask(open) <= L) return { price: ask(open), mid: open };
      return ask(lo) <= L ? { price: L, mid: L / (1 + h) } : null;
    }
    if (open !== null && bid(open) >= L) return { price: bid(open), mid: open };
    return bid(hi) >= L ? { price: L, mid: L / (1 - h) } : null;
  }
  // Stop: triggers on the mid price, then executes like a market order at the trigger (or a worse opening gap).
  const S = o.stopPrice!;
  if (o.side === "buy") {
    if (open !== null && open >= S) return { price: ask(open) * (1 + slip), mid: open };
    return hi >= S ? { price: ask(S) * (1 + slip), mid: S } : null;
  }
  if (open !== null && open <= S) return { price: bid(open) * (1 - slip), mid: open };
  return lo <= S ? { price: bid(S) * (1 - slip), mid: S } : null;
}

/** Recomputes the whole portfolio from its inputs and the historical bars. */
export function replay(p: PaperPortfolio, instruments: readonly Instrument[]): PaperState {
  const s = p.settings;
  const symbolOf = new Map(s.instruments.map((i) => [i.datasetId, i.symbol]));
  const bars = barIndex(instruments);
  const calendar = tradingCalendar(instruments).filter((d) => d >= s.startDate && d <= p.currentDate);
  if (calendar.length === 0) throw new PaperError("No price data between the start date and the current date.");

  let cash = s.startingCash;
  let realizedPnl = 0;
  const pos = new Map<string, { qty: number; cost: number }>();
  const lastClose = new Map<string, number>();
  const status = new Map<string, OrderStatus>(p.orders.map((o) => [o.id, { kind: "open" }]));
  const fills: PaperFill[] = [];
  const equity: number[] = [];
  const held: boolean[] = [];

  for (const d of calendar) {
    for (const o of p.orders) {
      if (status.get(o.id)!.kind !== "open" || o.placedOn >= d) continue;
      if (o.cancelledOn !== null && o.cancelledOn < d) continue;
      const bar = bars.get(o.datasetId)?.get(d);
      if (!bar) continue;
      const ex = executionPrice(o, bar, s.costs);
      if (!ex) {
        if (o.timeInForce === "day") status.set(o.id, { kind: "expired", on: d });
        continue;
      }
      const notional = o.quantity * ex.price;
      const commission = s.costs.commissionPerOrder + (notional * s.costs.commissionBps) / 10_000;
      const p0 = pos.get(o.datasetId) ?? { qty: 0, cost: 0 };
      let realized = 0;
      if (o.side === "buy") {
        if (notional + commission > cash + 1e-9) {
          status.set(o.id, { kind: "rejected", on: d, reason: "Not enough cash at the fill price (no margin)." });
          continue;
        }
        cash -= notional + commission;
        pos.set(o.datasetId, { qty: p0.qty + o.quantity, cost: p0.cost + notional + commission });
      } else {
        if (o.quantity > p0.qty) {
          status.set(o.id, { kind: "rejected", on: d, reason: "Cannot sell more shares than held (no short selling)." });
          continue;
        }
        const avg = p0.cost / p0.qty;
        realized = notional - commission - avg * o.quantity;
        realizedPnl += realized;
        cash += notional - commission;
        const qty = p0.qty - o.quantity;
        pos.set(o.datasetId, { qty, cost: qty === 0 ? 0 : p0.cost - avg * o.quantity });
      }
      status.set(o.id, { kind: "filled", on: d, price: ex.price });
      fills.push({
        orderId: o.id,
        datasetId: o.datasetId,
        symbol: symbolOf.get(o.datasetId) ?? o.datasetId,
        date: d,
        side: o.side,
        quantity: o.quantity,
        price: ex.mid,
        fillPrice: ex.price,
        fee: commission,
        slippageCost: Math.abs(ex.price - ex.mid) * o.quantity,
        cashAfter: cash,
        realizedPnl: realized,
      });
    }
    for (const [id, m] of bars) {
      const b = m.get(d);
      if (b) lastClose.set(id, b.close);
    }
    let value = cash;
    let holding = false;
    for (const [id, q] of pos) {
      if (q.qty > 0) {
        holding = true;
        value += q.qty * (lastClose.get(id) ?? 0);
      }
    }
    equity.push(value);
    held.push(holding);
  }

  for (const o of p.orders) {
    if (status.get(o.id)!.kind === "open" && o.cancelledOn !== null) status.set(o.id, { kind: "cancelled", on: o.cancelledOn });
  }

  const positions: PositionView[] = [...pos.entries()]
    .filter(([, q]) => q.qty > 0)
    .map(([datasetId, q]) => {
      const lastPrice = lastClose.get(datasetId) ?? 0;
      return {
        datasetId,
        symbol: symbolOf.get(datasetId) ?? datasetId,
        quantity: q.qty,
        averageCost: q.cost / q.qty,
        lastPrice,
        marketValue: q.qty * lastPrice,
        unrealizedPnl: q.qty * lastPrice - q.cost,
      };
    })
    .sort((a, b) => a.symbol.localeCompare(b.symbol));

  return { dates: calendar, equity, cash, positions, fills, status, realizedPnl, metrics: computeMetrics(calendar, equity, fills, held, s.startingCash) };
}

// ---------------------------------------------------------------------------
// Creating portfolios, placing and cancelling orders, moving time forward.
// All return new objects; the stored portfolio is never mutated.
// ---------------------------------------------------------------------------

export function validateSettings(s: PaperSettings, instruments: readonly Instrument[]): string[] {
  const errs: string[] = [];
  if (!(s.startingCash >= 100 && s.startingCash <= 1e12)) errs.push("Starting cash must be between 100 and 1,000,000,000,000");
  if (!/^[A-Z]{3}$/.test(s.currency)) errs.push("Currency must be a 3-letter code");
  if (s.instruments.length === 0) errs.push("Choose at least one dataset to trade");
  const c = s.costs;
  for (const [label, v, max] of [
    ["Commission per order", c.commissionPerOrder, 1000],
    ["Commission (bps)", c.commissionBps, 1000],
    ["Spread (bps)", c.spreadBps, 1000],
    ["Slippage (bps)", c.slippageBps, 1000],
  ] as const) {
    if (!(v >= 0 && v <= max)) errs.push(`${label} must be between 0 and ${max}`);
  }
  const cal = tradingCalendar(instruments.filter((i) => s.instruments.some((x) => x.datasetId === i.datasetId)));
  const idx = cal.indexOf(s.startDate);
  if (idx < 0) errs.push("The start date must be a trading day in the chosen data");
  else if (idx === cal.length - 1) errs.push("The start date must leave at least one later trading day");
  return errs;
}

export function createPortfolio(id: string, name: string, settings: PaperSettings, now: Date): PaperPortfolio {
  return { id, name: name.trim(), createdAt: now.toISOString(), engineVersion: PAPER_ENGINE_VERSION, settings, orders: [], currentDate: settings.startDate };
}

export interface OrderDraft {
  datasetId: string;
  side: OrderSide;
  quantity: number;
  type: OrderType;
  limitPrice: number | null;
  stopPrice: number | null;
  timeInForce: TimeInForce;
}

export function validateOrder(p: PaperPortfolio, d: OrderDraft, instruments: readonly Instrument[]): string[] {
  const errs: string[] = [];
  const inst = instruments.find((i) => i.datasetId === d.datasetId);
  if (!inst || !p.settings.instruments.some((i) => i.datasetId === d.datasetId)) errs.push("Choose a symbol in this portfolio");
  if (!Number.isInteger(d.quantity) || d.quantity < 1 || d.quantity > 1e9) errs.push("Quantity must be a whole number of shares from 1 to 1,000,000,000");
  if (d.type === "limit" && !(d.limitPrice !== null && d.limitPrice > 0)) errs.push("A limit order needs a positive limit price");
  if (d.type === "stop" && !(d.stopPrice !== null && d.stopPrice > 0)) errs.push("A stop order needs a positive stop price");
  if (inst && !inst.bars.some((b) => day(b.date) > p.currentDate)) errs.push(`There are no later prices for ${p.settings.instruments.find((i) => i.datasetId === d.datasetId)?.symbol ?? "this symbol"}, so the order could never fill`);
  return errs;
}

export function placeOrder(p: PaperPortfolio, id: string, d: OrderDraft): PaperPortfolio {
  const order: PaperOrder = {
    id,
    datasetId: d.datasetId,
    side: d.side,
    quantity: d.quantity,
    type: d.type,
    limitPrice: d.type === "limit" ? d.limitPrice : null,
    stopPrice: d.type === "stop" ? d.stopPrice : null,
    timeInForce: d.timeInForce,
    placedOn: p.currentDate,
    cancelledOn: null,
  };
  return { ...p, orders: [...p.orders, order] };
}

/** Cancels an open order as of the current simulated date. */
export function cancelOrder(p: PaperPortfolio, orderId: string): PaperPortfolio {
  return { ...p, orders: p.orders.map((o) => (o.id === orderId && o.cancelledOn === null ? { ...o, cancelledOn: p.currentDate } : o)) };
}

/** Moves the simulated date forward by `days` trading days (never backwards, never past the data). */
export function advance(p: PaperPortfolio, days: number, instruments: readonly Instrument[]): PaperPortfolio {
  const cal = tradingCalendar(instruments.filter((i) => p.settings.instruments.some((x) => x.datasetId === i.datasetId)));
  const idx = cal.indexOf(p.currentDate);
  if (idx < 0) throw new PaperError("The current date is not in the data any more.");
  const next = cal[Math.min(cal.length - 1, idx + Math.max(0, Math.floor(days)))]!;
  return { ...p, currentDate: next };
}

export function remainingDays(p: PaperPortfolio, instruments: readonly Instrument[]): number {
  const cal = tradingCalendar(instruments.filter((i) => p.settings.instruments.some((x) => x.datasetId === i.datasetId)));
  return cal.length - 1 - cal.indexOf(p.currentDate);
}
