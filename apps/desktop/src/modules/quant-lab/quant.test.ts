import { describe, expect, it } from "vitest";
import { BacktestError, type BacktestParams, DEFAULT_PARAMS, computeMetrics, priceSeries, runBacktest, sma, validateParams } from "./backtest";
import { type Bar, CsvError, detectDelimiter, parseCsv, parseDate, parseOhlcv } from "./csv";

const day = (i: number) => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
const closesToBars = (closes: number[], extra: (i: number) => Partial<Bar> = () => ({})): Bar[] =>
  closes.map((c, i) => ({ date: day(i), open: null, high: null, low: null, close: c, adjClose: null, volume: null, ...extra(i) }));
const P = (over: Partial<BacktestParams> = {}): BacktestParams => ({
  ...DEFAULT_PARAMS,
  fast: 1,
  slow: 2,
  initialCapital: 1000,
  feeBps: 0,
  slippageBps: 0,
  wholeShares: false,
  basis: "close",
  execution: "next-close",
  ...over,
});

describe("CSV parsing", () => {
  it("handles quotes, doubled quotes, CRLF, BOM and blank lines", () => {
    expect(parseCsv('﻿a,"b,c","say ""hi"""\r\n\r\n1,2,3\n')).toEqual([
      ["a", "b,c", 'say "hi"'],
      ["1", "2", "3"],
    ]);
    expect(() => parseCsv('a,"unterminated')).toThrow(CsvError);
  });

  it("detects the delimiter", () => {
    expect(detectDelimiter("Date;Open;Close\n")).toBe(";");
    expect(detectDelimiter("Date\tClose\n")).toBe("\t");
    expect(detectDelimiter("Date,Close\n")).toBe(",");
  });

  it("accepts only unambiguous, valid dates", () => {
    expect(parseDate("2024-02-29")).toBe("2024-02-29");
    expect(parseDate("2024/03/04")).toBe("2024-03-04");
    expect(parseDate("2024-01-05 16:00:00")).toBe("2024-01-05 16:00:00");
    expect(parseDate("2023-02-29")).toBeNull();
    expect(parseDate("03/04/2024")).toBeNull();
    expect(parseDate("")).toBeNull();
  });

  it("maps columns, validates rows, skips bad ones with reasons, sorts and dedupes", () => {
    const csv = [
      "Date,Open,High,Low,Close,Adj Close,Volume",
      "2024-01-03,11,12,10,11.5,11,1000",
      "2024-01-02,10,11,9,10.5,10,900",
      "2024-01-04,null,12,10,11,10.5,",
      "03/01/2024,1,1,1,1,1,1",
      "2024-01-05,10,9,11,10,10,1",
      "2024-01-06,10,11,9,abc,10,1",
      "2024-01-07,10,11,9,-1,10,1",
      "2024-01-08,13,12,10,11,11,1",
      "2024-01-02,10,11,9,10.5,10,900",
      '2024-01-09,10,11,9,10,10,"1,200"',
    ].join("\n");
    const r = parseOhlcv(csv);
    expect(r.columns).toEqual(["date", "open", "high", "low", "close", "adjClose", "volume"]);
    expect(r.bars.map((b) => b.date)).toEqual(["2024-01-02", "2024-01-03", "2024-01-04", "2024-01-09"]);
    expect(r.bars[2]).toMatchObject({ open: null, volume: null, close: 11, adjClose: 10.5 });
    expect(r.bars[3]!.volume).toBe(1200);
    expect(r.skipped.map((s) => [s.line, s.reason])).toEqual([
      [5, "date missing or not in YYYY-MM-DD form"],
      [6, "high is below low"],
      [7, "close is not a number"],
      [8, "close must be positive"],
      [9, "open/close above high"],
      [10, "duplicate date"],
    ]);
    expect(r.warnings).toEqual(["Rows were not in date order; they have been sorted oldest first."]);
  });

  it("warns about missing adjusted/open columns and rejects unusable files", () => {
    const r = parseOhlcv("date;close\n2024-01-01;10\n2024-01-02;11");
    expect(r.bars).toHaveLength(2);
    expect(r.warnings.join(" ")).toMatch(/No adjusted close.*No open column/);
    expect(() => parseOhlcv("Date,Close")).toThrow(/at least one data row/);
    expect(() => parseOhlcv("When,Close\nx,1")).toThrow(/No date column/);
    expect(() => parseOhlcv("Date,Volume\n2024-01-01,5")).toThrow(/No close price column/);
  });
});

describe("moving averages and price basis", () => {
  it("computes SMAs with nulls during warm-up", () => {
    expect(sma([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
    expect(sma([5], 1)).toEqual([5]);
  });

  it("adjusts opens by the same factor as closes", () => {
    const bars = closesToBars([10, 20], (i) => ({ open: [9, 18][i]!, adjClose: [5, 10][i]! }));
    expect(priceSeries(bars, "adjusted")).toEqual({ close: [5, 10], open: [4.5, 9] });
    expect(priceSeries(bars, "close")).toEqual({ close: [10, 20], open: [9, 18] });
  });
});

describe("backtest (hand-checked example)", () => {
  // closes:            10   11   12   11   10    9   10   12
  // fast(1) > slow(2):  -    Y    Y    N    N    N    Y    Y   (decided at close)
  // fills next day:              buy@12    sell@10        buy@12
  const bars = closesToBars([10, 11, 12, 11, 10, 9, 10, 12]);

  it("fills the day after the signal and marks to market at the close", () => {
    const r = runBacktest(bars, P());
    expect(r.fills.map((f) => [f.date, f.side, f.price])).toEqual([
      [day(2), "buy", 12],
      [day(4), "sell", 10],
      [day(7), "buy", 12],
    ]);
    const expected = [1000, 1000, 1000, (1000 / 12) * 11, (1000 / 12) * 10, 833.3333, 833.3333, 833.3333];
    r.equity.forEach((v, i) => expect(v).toBeCloseTo(expected[i]!, 3));
    expect(r.metrics.totalReturn).toBeCloseTo(-1 / 6, 6);
    expect(r.metrics.maxDrawdown).toBeCloseTo(1 / 6, 6);
    expect([r.metrics.maxDrawdownPeak, r.metrics.maxDrawdownTrough]).toEqual([day(0), day(4)]);
    expect(r.metrics.exposure).toBeCloseTo(3 / 8, 6);
    expect(r.metrics.fills).toBe(3);
    // Buy and hold: bought at day 1's close (11), held to 12.
    expect(r.benchmark.finalEquity).toBeCloseTo((1000 / 11) * 12, 6);
  });

  it("applies adverse slippage and fees with whole shares, conserving cash", () => {
    const r = runBacktest(bars, P({ feeBps: 10, slippageBps: 20, wholeShares: true }));
    const [b, s] = r.fills;
    expect(b).toMatchObject({ side: "buy", quantity: 83 });
    expect(b!.fillPrice).toBeCloseTo(12.024, 9);
    expect(b!.fee).toBeCloseTo(83 * 12.024 * 0.001, 9);
    expect(b!.cashAfter).toBeCloseTo(1000 - 83 * 12.024 * 1.001, 9);
    expect(s!.fillPrice).toBeCloseTo(9.98, 9);
    expect(s!.cashAfter).toBeCloseTo(b!.cashAfter + 83 * 9.98 * 0.999, 9);
    expect(r.metrics.totalSlippage).toBeCloseTo(83 * 0.024 + 83 * 0.02 + r.fills[2]!.slippageCost, 9);
  });

  it("executes at the next open when requested", () => {
    const withOpens = closesToBars([10, 11, 12, 11, 10, 9, 10, 12], (i) => ({ open: 100 + i }));
    const r = runBacktest(withOpens, P({ execution: "next-open" }));
    expect(r.fills.map((f) => f.price)).toEqual([102, 104, 107]);
  });

  it("is deterministic", () => {
    expect(runBacktest(bars, P())).toEqual(runBacktest(bars, P()));
  });

  it("counts buys it cannot afford with whole shares", () => {
    const r = runBacktest(bars, P({ initialCapital: 5, wholeShares: true }));
    expect(r.fills).toEqual([]);
    // Days 2, 3 and 7 all signal "be long" while flat.
    expect(r.unaffordableBuys).toBe(3);
  });

  it("validates parameters against the data", () => {
    expect(validateParams(P({ fast: 3, slow: 3 }), bars)).toContain("Slow window must be a whole number larger than the fast window");
    expect(validateParams(P({ slow: 7 }), bars)[0]).toMatch(/Need at least 9 bars/);
    expect(validateParams(P({ basis: "adjusted" }), bars)).toContain("Adjusted prices were chosen, but some rows have no adjusted close");
    expect(validateParams(P({ execution: "next-open" }), bars)).toContain("Next-open execution needs an open price on every row");
    expect(() => runBacktest(bars, P({ feeBps: -1 }))).toThrow(BacktestError);
  });
});

describe("metrics", () => {
  it("annualises volatility and Sharpe, and leaves short periods un-annualised", () => {
    const dates = [day(0), day(1), day(2)];
    // Daily returns +10% then -10%: mean 0, sample SD sqrt(0.02).
    const m = computeMetrics(dates, [100, 110, 99], [], [false, false, false]);
    expect(m.annualVolatility).toBeCloseTo(Math.sqrt(0.02) * Math.sqrt(252), 9);
    expect(m.sharpe).toBeCloseTo(0, 9);
    expect(m.cagr).toBeNull();
    expect(m.maxDrawdown).toBeCloseTo(0.1, 9);
  });

  it("has no Sharpe for a flat curve and computes CAGR over a year", () => {
    const flat = computeMetrics([day(0), day(1), day(2)], [100, 100, 100], [], [false, false, false]);
    expect(flat.sharpe).toBeNull();
    const yearly = computeMetrics(["2023-01-01", "2024-01-01"], [100, 110], [], [true, true]);
    expect(yearly.cagr).toBeCloseTo(Math.pow(1.1, 365.25 / 365) - 1, 9);
  });
});
