/**
 * Deterministic baseline backtest: long-only moving-average crossover
 * (doc 03 §05, doc 08 Hour 19–21). ALL MONEY IS SIMULATED.
 *
 * Rules, chosen to avoid look-ahead bias:
 *  - The signal for day t uses closes up to and including day t only.
 *  - Position changes decided at day t's close are filled on day t+1: at its
 *    open when opens are available ("next-open"), otherwise at its close.
 *  - Slippage moves every fill against the trader (buy higher, sell lower);
 *    the fee is a percentage of the filled notional, charged on every fill.
 *  - Equity is marked to market at each day's close.
 *  - If adjusted closes are used, opens are adjusted by the same day's
 *    adjClose/close factor so the execution and valuation bases never mix.
 *
 * Not modelled (stated in the UI): dividends paid as cash, borrow, taxes,
 * partial fills, market impact beyond fixed slippage, survivorship bias.
 */
import type { Bar } from "./csv";

export const ENGINE_VERSION = 1;
export const TRADING_DAYS_PER_YEAR = 252;

export type PriceBasis = "adjusted" | "close";
export type Execution = "next-open" | "next-close";

export interface BacktestParams {
  fast: number;
  slow: number;
  initialCapital: number;
  /** Fee per fill, basis points of notional. */
  feeBps: number;
  /** Adverse price slippage per fill, basis points. */
  slippageBps: number;
  wholeShares: boolean;
  basis: PriceBasis;
  execution: Execution;
}

export const DEFAULT_PARAMS: BacktestParams = {
  fast: 20,
  slow: 50,
  initialCapital: 10_000,
  feeBps: 5,
  slippageBps: 5,
  wholeShares: true,
  basis: "adjusted",
  execution: "next-open",
};

export class BacktestError extends Error {}

export function validateParams(p: BacktestParams, bars: readonly Bar[]): string[] {
  const errs: string[] = [];
  if (!Number.isInteger(p.fast) || p.fast < 1) errs.push("Fast window must be a whole number ≥ 1");
  if (!Number.isInteger(p.slow) || p.slow <= p.fast) errs.push("Slow window must be a whole number larger than the fast window");
  if (p.slow > 500) errs.push("Slow window must be at most 500");
  if (!(p.initialCapital > 0) || p.initialCapital > 1e12) errs.push("Starting capital must be between 0 and 1,000,000,000,000");
  if (!(p.feeBps >= 0 && p.feeBps <= 1000)) errs.push("Fee must be 0–1000 bps");
  if (!(p.slippageBps >= 0 && p.slippageBps <= 1000)) errs.push("Slippage must be 0–1000 bps");
  if (bars.length < p.slow + 2) errs.push(`Need at least ${p.slow + 2} bars for a ${p.slow}-day window; the dataset has ${bars.length}`);
  if (p.basis === "adjusted" && bars.some((b) => b.adjClose === null)) errs.push("Adjusted prices were chosen, but some rows have no adjusted close");
  if (p.execution === "next-open" && bars.some((b) => b.open === null)) errs.push("Next-open execution needs an open price on every row");
  return errs;
}

/** Valuation and execution price series in one consistent basis. */
export function priceSeries(bars: readonly Bar[], basis: PriceBasis): { close: number[]; open: (number | null)[] } {
  const close = bars.map((b) => (basis === "adjusted" ? b.adjClose! : b.close));
  const open = bars.map((b) => {
    if (b.open === null) return null;
    return basis === "adjusted" ? b.open * (b.adjClose! / b.close) : b.open;
  });
  return { close, open };
}

/** Simple moving average; null until `window` values exist. */
export function sma(values: readonly number[], window: number): (number | null)[] {
  const out: (number | null)[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= window) sum -= values[i - window]!;
    out.push(i >= window - 1 ? sum / window : null);
  }
  return out;
}

export interface Fill {
  date: string;
  side: "buy" | "sell";
  quantity: number;
  /** Reference price before slippage. */
  price: number;
  /** Price actually paid/received after slippage. */
  fillPrice: number;
  fee: number;
  slippageCost: number;
  /** Cash after the fill. */
  cashAfter: number;
}

export interface Metrics {
  finalEquity: number;
  totalReturn: number;
  /** null when the period is too short to annualise. */
  cagr: number | null;
  annualVolatility: number | null;
  /** Risk-free rate assumed 0. */
  sharpe: number | null;
  maxDrawdown: number;
  maxDrawdownPeak: string | null;
  maxDrawdownTrough: string | null;
  fills: number;
  /** Share of days holding a position at the close. */
  exposure: number;
  totalFees: number;
  totalSlippage: number;
}

export interface BacktestResult {
  dates: string[];
  closes: number[];
  fastSma: (number | null)[];
  slowSma: (number | null)[];
  equity: number[];
  benchmarkEquity: number[];
  fills: Fill[];
  metrics: Metrics;
  benchmark: Metrics;
  /** Days on which the signal said "buy" but not even one whole share was affordable. */
  unaffordableBuys: number;
}

interface Account {
  cash: number;
  shares: number;
  fills: Fill[];
}

function buy(acct: Account, date: string, price: number, p: BacktestParams): boolean {
  const fillPrice = price * (1 + p.slippageBps / 10_000);
  const feeRate = p.feeBps / 10_000;
  const raw = acct.cash / (fillPrice * (1 + feeRate));
  const quantity = p.wholeShares ? Math.floor(raw) : raw;
  if (quantity <= 0) return false;
  const notional = quantity * fillPrice;
  const fee = notional * feeRate;
  acct.cash -= notional + fee;
  acct.shares = quantity;
  acct.fills.push({ date, side: "buy", quantity, price, fillPrice, fee, slippageCost: quantity * (fillPrice - price), cashAfter: acct.cash });
  return true;
}

function sell(acct: Account, date: string, price: number, p: BacktestParams) {
  const fillPrice = price * (1 - p.slippageBps / 10_000);
  const quantity = acct.shares;
  const notional = quantity * fillPrice;
  const fee = notional * (p.feeBps / 10_000);
  acct.cash += notional - fee;
  acct.shares = 0;
  acct.fills.push({ date, side: "sell", quantity, price, fillPrice, fee, slippageCost: quantity * (price - fillPrice), cashAfter: acct.cash });
}

/**
 * @param startingEquity equity before the first bar's close. Omit when the first bar
 * cannot trade (a full backtest starts flat); pass it for spans that start mid-history,
 * where a fill on the first bar would otherwise leave its costs and price move uncounted.
 */
export function computeMetrics(dates: readonly string[], equity: readonly number[], fills: readonly Fill[], held: readonly boolean[], startingEquity?: number): Metrics {
  const e0 = startingEquity ?? equity[0]!;
  const finalEquity = equity.at(-1)!;
  const totalReturn = finalEquity / e0 - 1;
  const days = (Date.parse(dates.at(-1)!) - Date.parse(dates[0]!)) / 86_400_000;
  const years = days / 365.25;
  const cagr = years >= 0.25 && finalEquity > 0 ? Math.pow(finalEquity / e0, 1 / years) - 1 : null;

  const rets: number[] = startingEquity === undefined ? [] : [equity[0]! / startingEquity - 1];
  for (let i = 1; i < equity.length; i++) rets.push(equity[i]! / equity[i - 1]! - 1);
  let annualVolatility: number | null = null;
  let sharpe: number | null = null;
  if (rets.length >= 2) {
    const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
    const variance = rets.reduce((a, r) => a + (r - mean) ** 2, 0) / (rets.length - 1);
    const sd = Math.sqrt(variance);
    annualVolatility = sd * Math.sqrt(TRADING_DAYS_PER_YEAR);
    sharpe = sd > 1e-15 ? (mean / sd) * Math.sqrt(TRADING_DAYS_PER_YEAR) : null;
  }

  let peak = e0;
  let peakDate = dates[0]!;
  let maxDrawdown = 0;
  let mddPeak: string | null = null;
  let mddTrough: string | null = null;
  equity.forEach((v, i) => {
    if (v > peak) {
      peak = v;
      peakDate = dates[i]!;
    }
    const dd = 1 - v / peak;
    if (dd > maxDrawdown + 1e-15) {
      maxDrawdown = dd;
      mddPeak = peakDate;
      mddTrough = dates[i]!;
    }
  });

  return {
    finalEquity,
    totalReturn,
    cagr,
    annualVolatility,
    sharpe,
    maxDrawdown,
    maxDrawdownPeak: mddPeak,
    maxDrawdownTrough: mddTrough,
    fills: fills.length,
    exposure: held.filter(Boolean).length / held.length,
    totalFees: fills.reduce((a, f) => a + f.fee, 0),
    totalSlippage: fills.reduce((a, f) => a + f.slippageCost, 0),
  };
}

export interface SmaPair {
  fast: number;
  slow: number;
}

export interface SpanResult {
  dates: string[];
  equity: number[];
  benchmarkEquity: number[];
  fills: Fill[];
  metrics: Metrics;
  benchmark: Metrics;
  unaffordableBuys: number;
}

/** Prices in one basis plus cached SMAs, shared by every simulation over the same data. */
export class PriceContext {
  readonly close: number[];
  readonly open: (number | null)[];
  readonly dates: string[];
  private readonly smas = new Map<number, (number | null)[]>();
  constructor(
    readonly bars: readonly Bar[],
    readonly p: BacktestParams,
  ) {
    ({ close: this.close, open: this.open } = priceSeries(bars, p.basis));
    this.dates = bars.map((b) => b.date);
  }
  sma(window: number): (number | null)[] {
    if (!this.smas.has(window)) this.smas.set(window, sma(this.close, window));
    return this.smas.get(window)!;
  }
  execPrice(i: number): number {
    return this.p.execution === "next-open" ? this.open[i]! : this.close[i]!;
  }
}

/**
 * Trades the crossover only on bars `from..to` (inclusive), starting flat with
 * the initial capital at `from`. Each fill on day t is decided at day t−1's
 * close using `pairAt(t)`; indicators may use any data up to t−1 (including
 * bars before `from`), never later. The benchmark buys at the first fill
 * opportunity in the span with the same costs.
 */
export function simulateSpan(ctx: PriceContext, from: number, to: number, pairAt: (fillIndex: number) => SmaPair): SpanResult {
  const { p, close, dates } = ctx;
  const acct: Account = { cash: p.initialCapital, shares: 0, fills: [] };
  const bench: Account = { cash: p.initialCapital, shares: 0, fills: [] };
  const benchBuyAt = from > 0 ? from : from + 1;
  const equity: number[] = [];
  const held: boolean[] = [];
  const benchmarkEquity: number[] = [];
  const benchHeld: boolean[] = [];
  let unaffordableBuys = 0;
  for (let t = from; t <= to; t++) {
    if (t > 0) {
      const pair = pairAt(t);
      const f = ctx.sma(pair.fast)[t - 1];
      const s = ctx.sma(pair.slow)[t - 1];
      const wantLong = f != null && s != null && f > s;
      if (wantLong && acct.shares === 0) {
        if (!buy(acct, dates[t]!, ctx.execPrice(t), p)) unaffordableBuys++;
      } else if (!wantLong && acct.shares > 0) {
        sell(acct, dates[t]!, ctx.execPrice(t), p);
      }
    }
    if (t === benchBuyAt) buy(bench, dates[t]!, ctx.execPrice(t), p);
    equity.push(acct.cash + acct.shares * close[t]!);
    held.push(acct.shares > 0);
    benchmarkEquity.push(bench.cash + bench.shares * close[t]!);
    benchHeld.push(bench.shares > 0);
  }
  const spanDates = dates.slice(from, to + 1);
  return {
    dates: spanDates,
    equity,
    benchmarkEquity,
    fills: acct.fills,
    metrics: computeMetrics(spanDates, equity, acct.fills, held, from > 0 ? p.initialCapital : undefined),
    benchmark: computeMetrics(spanDates, benchmarkEquity, bench.fills, benchHeld, from > 0 ? p.initialCapital : undefined),
    unaffordableBuys,
  };
}

export function runBacktest(bars: readonly Bar[], p: BacktestParams): BacktestResult {
  const errs = validateParams(p, bars);
  if (errs.length) throw new BacktestError(errs.join("; "));
  const ctx = new PriceContext(bars, p);
  const span = simulateSpan(ctx, 0, bars.length - 1, () => ({ fast: p.fast, slow: p.slow }));
  return {
    dates: span.dates,
    closes: ctx.close,
    fastSma: ctx.sma(p.fast),
    slowSma: ctx.sma(p.slow),
    equity: span.equity,
    benchmarkEquity: span.benchmarkEquity,
    fills: span.fills,
    metrics: span.metrics,
    benchmark: span.benchmark,
    unaffordableBuys: span.unaffordableBuys,
  };
}
