import { describe, expect, it } from "vitest";
import { createFakeInvoke } from "../../core/records";
import { SqliteSearchService } from "../../core/search";
import { SqliteQuantStore } from "../../core/sqlite-stores";
import { MemoryQuantStore } from "./quant-store";
import type { Bar } from "./csv";
import {
  advance,
  cancelOrder,
  createPortfolio,
  executionPrice,
  type Instrument,
  type OrderDraft,
  type PaperCosts,
  type PaperPortfolio,
  placeOrder,
  remainingDays,
  replay,
  tradingCalendar,
  validateOrder,
  validateSettings,
} from "./paper";

const bar = (date: string, o: number | null, h: number | null, l: number | null, c: number): Bar => ({ date, open: o, high: h, low: l, close: c, adjClose: null, volume: null });
// Hand-made bars for symbol A. d5 has a close only.
const A: Instrument = {
  datasetId: "A",
  symbol: "AAA",
  bars: [bar("2024-01-01", 10, 10, 10, 10), bar("2024-01-02", 11, 12, 9, 11), bar("2024-01-03", 12, 13, 11, 12.5), bar("2024-01-04", 12, 12, 8, 9), bar("2024-01-05", null, null, null, 10)],
};
// Symbol B trades only on 01-02 and 01-04.
const B: Instrument = { datasetId: "B", symbol: "BBB", bars: [bar("2024-01-02", 50, 50, 50, 50), bar("2024-01-04", 52, 52, 52, 52)] };
const FREE: PaperCosts = { commissionPerOrder: 0, commissionBps: 0, spreadBps: 0, slippageBps: 0 };

function portfolio(costs: PaperCosts = FREE, cash = 1000): PaperPortfolio {
  return createPortfolio("p", "Test", { startingCash: cash, currency: "USD", instruments: [{ datasetId: "A", symbol: "AAA" }, { datasetId: "B", symbol: "BBB" }], startDate: "2024-01-01", costs }, new Date("2026-12-08T00:00:00Z"));
}
const order = (o: Partial<OrderDraft>): OrderDraft => ({ datasetId: "A", side: "buy", quantity: 10, type: "market", limitPrice: null, stopPrice: null, timeInForce: "gtc", ...o });
let n = 0;
const place = (p: PaperPortfolio, o: Partial<OrderDraft>) => placeOrder(p, `o${++n}`, order(o));
const go = (p: PaperPortfolio, days: number) => advance(p, days, [A, B]);
const run = (p: PaperPortfolio) => replay(p, [A, B]);

describe("paper trading engine (hand-checked)", () => {
  it("fills a market order at the next bar's open, never on the day it was placed", () => {
    let p = place(portfolio(), {});
    expect(run(p).fills).toEqual([]); // still 01-01: nothing can fill yet
    p = go(p, 2);
    const s = run(p);
    expect(s.fills.map((f) => [f.date, f.fillPrice, f.quantity])).toEqual([["2024-01-02", 11, 10]]);
    expect(s.cash).toBe(890);
    expect(s.equity).toEqual([1000, 1000, 1015]);
    expect(s.positions).toEqual([{ datasetId: "A", symbol: "AAA", quantity: 10, averageCost: 11, lastPrice: 12.5, marketValue: 125, unrealizedPnl: 15 }]);
  });

  it("limit orders fill at the open when it is better, otherwise at the limit; day orders expire", () => {
    let p = go(portfolio(), 1); // 01-02
    p = place(p, { type: "limit", limitPrice: 9.5 }); // GTC: 01-03 low 11 no, 01-04 low 8 → 9.5
    p = place(p, { type: "limit", limitPrice: 9.5, timeInForce: "day" }); // expires on 01-03
    p = place(p, { type: "limit", limitPrice: 13, quantity: 1 }); // 01-03 opens at 12 ≤ 13 → 12
    const s = run(go(p, 3));
    expect(s.fills.map((f) => [f.date, f.fillPrice])).toEqual([
      ["2024-01-03", 12],
      ["2024-01-04", 9.5],
    ]);
    expect(s.status.get(p.orders[1]!.id)).toEqual({ kind: "expired", on: "2024-01-03" });
  });

  it("stop orders trigger on the range, and fill at the open on a gap through the stop", () => {
    let p = place(portfolio(), { quantity: 20 }); // buys 20 at 11 on 01-02
    p = go(p, 2); // 01-03
    p = place(p, { side: "sell", type: "stop", stopPrice: 10, quantity: 10 }); // 01-04: low 8 → 10
    p = place(p, { side: "sell", type: "stop", stopPrice: 12.5, quantity: 10 }); // 01-04 opens 12 ≤ 12.5 → 12
    const s = run(go(p, 1));
    expect(s.fills.slice(1).map((f) => f.fillPrice)).toEqual([10, 12]);
    expect(s.realizedPnl).toBeCloseTo(10 * (10 - 11) + 10 * (12 - 11), 10);
    expect(s.positions).toEqual([]);
  });

  it("uses the close for a bar without an open, and each symbol's own next bar", () => {
    let p = go(portfolio(), 3); // 01-04
    p = place(p, {}); // A: 01-05 has a close only → 10
    const q = place(go(portfolio(), 1), { datasetId: "B", quantity: 1 }); // placed 01-02; B's next bar is 01-04
    expect(run(go(p, 1)).fills[0]!.fillPrice).toBe(10);
    expect(run(go(q, 2)).fills.map((f) => [f.symbol, f.date, f.fillPrice])).toEqual([["BBB", "2024-01-04", 52]]);
  });

  it("applies spread, slippage and commission exactly", () => {
    const costs: PaperCosts = { commissionPerOrder: 1, commissionBps: 10, spreadBps: 20, slippageBps: 10 };
    const s = run(go(place(portfolio(costs), {}), 1));
    const price = 11 * 1.001 * 1.001;
    const f = s.fills[0]!;
    expect(f.fillPrice).toBeCloseTo(price, 12);
    expect(f.fee).toBeCloseTo(1 + 10 * price * 0.001, 12);
    expect(f.slippageCost).toBeCloseTo(10 * (price - 11), 12);
    expect(s.cash).toBeCloseTo(1000 - 10 * price - f.fee, 9);
    // A limit order never pays more than its limit, even with spread.
    expect(executionPrice({ side: "buy", type: "limit", limitPrice: 11, stopPrice: null }, A.bars[1]!, costs)).toEqual({ price: 11, mid: 11 / 1.001 });
    expect(executionPrice({ side: "buy", type: "limit", limitPrice: 8.99, stopPrice: null }, A.bars[1]!, costs)).toBeNull();
  });

  it("rejects buys without the cash and sells without the shares (no margin, no shorting)", () => {
    let p = place(portfolio(), { quantity: 1000 });
    p = place(p, { side: "sell", quantity: 5 });
    const s = run(go(p, 1));
    expect(s.fills).toEqual([]);
    expect(s.status.get(p.orders[0]!.id)).toMatchObject({ kind: "rejected", reason: expect.stringMatching(/Not enough cash/) });
    expect(s.status.get(p.orders[1]!.id)).toMatchObject({ kind: "rejected", reason: expect.stringMatching(/no short selling/) });
    expect(s.cash).toBe(1000);
  });

  it("keeps cash + positions = starting cash + realised + unrealised P&L", () => {
    let p = place(portfolio(), {}); // buy 10 at 11
    p = go(p, 1);
    p = place(p, { side: "sell", quantity: 4 }); // sells 4 at 12 on 01-03
    const s = run(go(p, 1));
    expect(s.realizedPnl).toBe(4);
    expect(s.positions[0]).toMatchObject({ quantity: 6, averageCost: 11, unrealizedPnl: 9 });
    expect(s.equity.at(-1)).toBe(1000 + 4 + 9);
    expect(s.metrics.totalReturn).toBeCloseTo(0.013, 12);
  });

  it("a cancel takes effect after that day's close", () => {
    let p = go(portfolio(), 1);
    p = place(p, { type: "limit", limitPrice: 9.5 }); // would fill on 01-04
    p = place(p, { type: "limit", limitPrice: 13, quantity: 1 }); // fills on 01-03 at 12
    p = go(p, 1); // 01-03
    p = cancelOrder(p, p.orders[0]!.id);
    p = cancelOrder(p, p.orders[1]!.id); // already filled: the cancel has no effect
    const s = run(go(p, 2));
    expect(s.status.get(p.orders[0]!.id)).toEqual({ kind: "cancelled", on: "2024-01-03" });
    expect(s.status.get(p.orders[1]!.id)).toEqual({ kind: "filled", on: "2024-01-03", price: 12 });
    // Cancelled on the day it was placed: never eligible.
    const q = go(cancelOrder(place(portfolio(), {}), `o${n}`), 2);
    expect(run(q).fills).toEqual([]);
  });

  it("never looks ahead: changing prices after the current date changes nothing", () => {
    let p = place(portfolio(), {});
    p = go(p, 2); // 01-03
    p = place(p, { side: "sell", type: "stop", stopPrice: 10 });
    const before = run(p);
    const changed: Instrument = { ...A, bars: A.bars.map((b, i) => (i >= 3 ? { ...b, open: 1, low: 1, close: 1 } : b)) };
    const after = replay(p, [changed, B]);
    expect(after).toEqual(before);
    expect(replay(p, [A, B])).toEqual(before); // deterministic
  });

  it("moves time forward only, within the data", () => {
    const p = portfolio();
    expect(tradingCalendar([A, B])).toHaveLength(5);
    expect(go(p, 2).currentDate).toBe("2024-01-03");
    expect(go(p, 99).currentDate).toBe("2024-01-05");
    expect(go(p, -3).currentDate).toBe("2024-01-01");
    expect(remainingDays(p, [A, B])).toBe(4);
    expect(validateOrder(go(p, 4), order({}), [A, B])).toEqual(["There are no later prices for AAA, so the order could never fill"]);
  });

  it("validates settings and orders", () => {
    const s = portfolio().settings;
    expect(validateSettings(s, [A, B])).toEqual([]);
    expect(validateSettings({ ...s, startingCash: 5, currency: "usd", instruments: [], startDate: "2023-01-01", costs: { ...FREE, spreadBps: -1 } }, [A, B])).toEqual([
      "Starting cash must be between 100 and 1,000,000,000,000",
      "Currency must be a 3-letter code",
      "Choose at least one dataset to trade",
      "Spread (bps) must be between 0 and 1000",
      "The start date must be a trading day in the chosen data",
    ]);
    expect(validateSettings({ ...s, startDate: "2024-01-05" }, [A, B])).toEqual(["The start date must leave at least one later trading day"]);
    expect(validateOrder(portfolio(), order({ quantity: 1.5, type: "limit", limitPrice: null, datasetId: "Z" }), [A, B])).toEqual([
      "Choose a symbol in this portfolio",
      "Quantity must be a whole number of shares from 1 to 1,000,000,000",
      "A limit order needs a positive limit price",
    ]);
  });
});

describe("paper portfolios in the stores", () => {
  it("save, list in creation order, delete, and are searchable on the desktop", async () => {
    const invoke = createFakeInvoke(["quant-portfolios"]);
    const sql = new SqliteQuantStore(invoke);
    const mem = new MemoryQuantStore();
    const first = { ...portfolio(), id: "p1", name: "Momentum practice", createdAt: "2026-12-08T10:00:00.000Z" };
    const second = { ...place(portfolio(), {}), id: "p2", name: "Dividend ideas", createdAt: "2026-12-08T11:00:00.000Z" };
    for (const st of [sql, mem]) {
      await st.savePortfolio(second);
      await st.savePortfolio(first);
      expect((await st.listPortfolios()).map((x) => x.id)).toEqual(["p1", "p2"]);
      expect((await st.listPortfolios())[1]).toEqual(second);
    }
    const search = new SqliteSearchService(invoke);
    expect((await search.search("momentum aaa")).map((h) => [h.id, h.kind, h.moduleId])).toEqual([["p1", "Paper portfolio", "quant-lab"]]);
    await sql.deletePortfolio("p1");
    expect(await search.search("momentum")).toEqual([]);
    expect((await sql.listPortfolios()).map((x) => x.id)).toEqual(["p2"]);
  });
});
