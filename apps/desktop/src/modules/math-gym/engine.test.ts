import { describe, expect, it } from "vitest";
import {
  type DrillSettings,
  InvalidSettingsError,
  OPERATORS,
  ZETAMAC_DEFAULTS,
  handleInput,
  isFinished,
  parseAnswer,
  problemAt,
  remainingMs,
  startRound,
  submitAnswer,
  summarize,
  toSessionRecord,
  validateSettings,
  settingsKey,
  compareToHistory,
  type DrillSessionRecord,
} from "./engine";

const T0 = 1_000_000;
const settings = (over: Partial<DrillSettings> = {}): DrillSettings => ({
  ...structuredClone(ZETAMAC_DEFAULTS),
  ...over,
});

describe("problem generation", () => {
  it("is deterministic for a given seed and settings", () => {
    const s = settings();
    const a = Array.from({ length: 200 }, (_, i) => problemAt(42, s, i));
    const b = Array.from({ length: 200 }, (_, i) => problemAt(42, s, i));
    expect(a).toEqual(b);
  });

  it("produces different sequences for different seeds", () => {
    const s = settings();
    const a = Array.from({ length: 20 }, (_, i) => problemAt(1, s, i).text);
    const b = Array.from({ length: 20 }, (_, i) => problemAt(2, s, i).text);
    expect(a).not.toEqual(b);
  });

  it("respects Zetamac ranges and always has a correct integer answer", () => {
    const s = settings();
    const seen = new Set<string>();
    for (let i = 0; i < 5000; i++) {
      const p = problemAt(7, s, i);
      seen.add(p.operator);
      expect(Number.isInteger(p.answer)).toBe(true);
      switch (p.operator) {
        case "+":
          expect(p.left).toBeGreaterThanOrEqual(2);
          expect(p.left).toBeLessThanOrEqual(100);
          expect(p.right).toBeGreaterThanOrEqual(2);
          expect(p.right).toBeLessThanOrEqual(100);
          expect(p.answer).toBe(p.left + p.right);
          break;
        case "-":
          expect(p.answer).toBe(p.left - p.right);
          expect(p.answer).toBeGreaterThanOrEqual(2);
          expect(p.answer).toBeLessThanOrEqual(100);
          break;
        case "×":
          expect(p.left).toBeGreaterThanOrEqual(2);
          expect(p.left).toBeLessThanOrEqual(12);
          expect(p.answer).toBe(p.left * p.right);
          break;
        case "÷":
          expect(p.right).toBeGreaterThanOrEqual(2);
          expect(p.right).toBeLessThanOrEqual(12);
          expect(p.answer * p.right).toBe(p.left);
          break;
      }
    }
    expect(seen).toEqual(new Set(OPERATORS));
  });

  it("only uses selected operators", () => {
    const s = settings({ operators: ["×"] });
    for (let i = 0; i < 500; i++) expect(problemAt(3, s, i).operator).toBe("×");
  });

  it("hits both ends of a range", () => {
    const s = settings({ operators: ["+"], addLeft: { min: 5, max: 7 } });
    const lefts = new Set(Array.from({ length: 500 }, (_, i) => problemAt(9, s, i).left));
    expect(lefts).toEqual(new Set([5, 6, 7]));
  });
});

describe("settings validation", () => {
  it("accepts the Zetamac defaults", () => {
    expect(validateSettings(ZETAMAC_DEFAULTS)).toEqual([]);
  });

  it("rejects bad durations, empty/duplicate operators and inverted ranges", () => {
    expect(validateSettings(settings({ durationSeconds: 5 }))).toHaveLength(1);
    expect(validateSettings(settings({ durationSeconds: 30.5 }))).toHaveLength(1);
    expect(validateSettings(settings({ operators: [] }))).toHaveLength(1);
    expect(validateSettings(settings({ operators: ["+", "+"] }))).toHaveLength(1);
    expect(validateSettings(settings({ addLeft: { min: 10, max: 1 } }))).toHaveLength(1);
  });

  it("forbids a zero divisor only when division is enabled", () => {
    const zero = { min: 0, max: 12 };
    expect(validateSettings(settings({ mulLeft: zero }))).not.toEqual([]);
    expect(validateSettings(settings({ mulLeft: zero, operators: ["×"] }))).toEqual([]);
  });

  it("ignores ranges for disabled operator families", () => {
    expect(validateSettings(settings({ operators: ["×"], addLeft: { min: 9, max: 1 } }))).toEqual([]);
  });

  it("startRound throws on invalid settings", () => {
    expect(() => startRound(settings({ operators: [] }), 1, T0)).toThrow(InvalidSettingsError);
  });
});

describe("parseAnswer", () => {
  it.each([
    ["12", 12],
    [" 12 ", 12],
    ["-3", -3],
    ["0", 0],
    ["", null],
    ["1.0", null],
    ["+5", null],
    ["1e3", null],
    ["12a", null],
    ["1234567890", null],
  ])("%j -> %j", (raw, expected) => {
    expect(parseAnswer(raw)).toBe(expected);
  });
});

describe("speed mode round", () => {
  it("advances only on the exact answer and records response time", () => {
    let r = startRound(settings(), 99, T0);
    const first = r.current;
    const wrong = String(first.answer + 1);
    expect(handleInput(r, wrong, T0 + 500)).toBe(r);
    // Typing a prefix of the answer must not advance.
    expect(handleInput(r, String(first.answer).slice(0, -1) || "x", T0 + 600)).toBe(r);

    r = handleInput(r, String(first.answer), T0 + 1500);
    expect(r.attempts).toEqual([
      expect.objectContaining({ problemIndex: 0, correct: true, responseMs: 1500 }),
    ]);
    expect(r.current.index).toBe(1);

    const second = r.current;
    r = handleInput(r, String(second.answer), T0 + 2000);
    expect(r.attempts[1]).toMatchObject({ problemIndex: 1, responseMs: 500 });
  });

  it("ignores submitAnswer (that is accuracy mode)", () => {
    const r = startRound(settings(), 1, T0);
    expect(submitAnswer(r, "1", T0 + 10)).toBe(r);
  });

  it("stops accepting answers once time is up", () => {
    const r = startRound(settings({ durationSeconds: 10 }), 5, T0);
    expect(remainingMs(r, T0 + 4000)).toBe(6000);
    expect(isFinished(r, T0 + 9999)).toBe(false);
    expect(isFinished(r, T0 + 10_000)).toBe(true);
    expect(remainingMs(r, T0 + 20_000)).toBe(0);
    expect(handleInput(r, String(r.current.answer), T0 + 10_000)).toBe(r);
  });

  it("does not share settings with the caller", () => {
    const s = settings();
    const r = startRound(s, 1, T0);
    s.operators.length = 0;
    expect(r.settings.operators).toHaveLength(4);
  });
});

describe("accuracy mode round", () => {
  it("records wrong answers and moves on; ignores blank submissions", () => {
    let r = startRound(settings({ mode: "accuracy" }), 11, T0);
    expect(handleInput(r, String(r.current.answer), T0 + 1)).toBe(r);
    expect(submitAnswer(r, "   ", T0 + 1)).toBe(r);

    r = submitAnswer(r, String(r.current.answer + 1), T0 + 1000);
    r = submitAnswer(r, String(r.current.answer), T0 + 3000);
    expect(r.attempts.map((a) => a.correct)).toEqual([false, true]);

    const s = summarize(r);
    expect(s.score).toBe(1);
    expect(s.attempted).toBe(2);
    expect(s.accuracy).toBe(0.5);
    expect(s.meanCorrectMs).toBe(2000);
  });
});

describe("summaries and records", () => {
  it("summarises an empty round without dividing by zero", () => {
    const s = summarize(startRound(settings(), 1, T0));
    expect(s).toMatchObject({ score: 0, attempted: 0, accuracy: null, meanCorrectMs: null });
    for (const op of OPERATORS) expect(s.perOperator[op]).toEqual({ attempted: 0, correct: 0, meanCorrectMs: null });
  });

  it("breaks stats down per operator", () => {
    let r = startRound(settings(), 2024, T0);
    let t = T0;
    for (let i = 0; i < 40; i++) {
      t += 100 * (i + 1);
      r = handleInput(r, String(r.current.answer), t);
    }
    const s = summarize(r);
    expect(s.score).toBe(40);
    const total = OPERATORS.reduce((n, op) => n + s.perOperator[op].correct, 0);
    expect(total).toBe(40);
  });

  it("produces a replayable session record", () => {
    let r = startRound(settings({ durationSeconds: 60 }), 77, T0);
    r = handleInput(r, String(r.current.answer), T0 + 800);
    const rec = toSessionRecord(r, new Date("2026-12-08T15:00:00.000Z"));
    expect(rec).toMatchObject({
      id: "drill-2026-12-08T15:00:00.000Z-77",
      moduleId: "math-gym",
      seed: 77,
      durationMs: 60_000,
      engineVersion: 1,
      // Wall-clock time comes from the argument, never from the monotonic T0.
      startedAt: "2026-12-08T15:00:00.000Z",
    });
    // Replaying from the record regenerates the same problems.
    expect(problemAt(rec.seed, rec.settings, 0).text).toBe(rec.attempts[0]!.text);
    expect(JSON.parse(JSON.stringify(rec))).toEqual(rec);
  });
});

describe("history comparison", () => {
  const WALL = new Date("2026-12-08T12:00:00Z");
  /** A finished record with `score` correct answers. */
  const record = (score: number, minuteOffset: number, over: Partial<DrillSettings> = {}): DrillSessionRecord => {
    let r = startRound(settings({ durationSeconds: 30, ...over }), 1000 + minuteOffset, T0);
    for (let i = 0; i < score; i++) r = handleInput(r, String(r.current.answer), T0 + 100 * (i + 1));
    return toSessionRecord(r, new Date(WALL.getTime() + minuteOffset * 60_000));
  };

  it("keys settings canonically, ignoring operator order", () => {
    const a = settingsKey(settings({ operators: ["×", "+"] }));
    expect(a).toBe(settingsKey(settings({ operators: ["+", "×"] })));
    expect(a).not.toBe(settingsKey(settings({ operators: ["+"] })));
    expect(settingsKey(settings())).not.toBe(settingsKey(settings({ mode: "accuracy" })));
    expect(settingsKey(settings())).not.toBe(settingsKey(settings({ mulRight: { min: 2, max: 99 } })));
  });

  it("first round is not a 'new best'", () => {
    const cur = record(5, 0);
    expect(compareToHistory(cur, [cur])).toEqual({ comparableRounds: 0, previousBest: null, isNewBest: false });
  });

  it("only compares rounds with identical settings and excludes the current round", () => {
    const history = [record(9, 1), record(4, 2), record(50, 3, { operators: ["+"] })];
    const cur = record(10, 4);
    expect(compareToHistory(cur, [...history, cur])).toEqual({ comparableRounds: 2, previousBest: 9, isNewBest: true });
    const tie = record(9, 5);
    expect(compareToHistory(tie, history).isNewBest).toBe(false);
  });
});
