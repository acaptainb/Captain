import { describe, expect, it } from "vitest";
import { DEFAULT_NBACK, type NBackSettings, generateNBack, isTarget, probit, respond, scoreNBack, trialAt, validateNBack } from "./nback";
import { DEFAULT_STROOP, INKS, generateStroop, scoreStroop, validateStroop } from "./stroop";

const S = (over: Partial<NBackSettings> = {}): NBackSettings => ({ ...DEFAULT_NBACK, ...over });

describe("N-back generation", () => {
  it("is seeded, has exactly the planned number of matches and no accidental ones", () => {
    for (const n of [1, 2, 3]) {
      const s = S({ n, trials: 40 });
      const pos = generateNBack(123, s);
      expect(pos).toEqual(generateNBack(123, s));
      expect(pos).toHaveLength(n + 40);
      const targets = pos.filter((_, t) => isTarget(pos, n, t)).length;
      expect(targets).toBe(Math.round(40 * 0.3));
      for (const p of pos) expect(p >= 0 && p < 9).toBe(true);
    }
    expect(generateNBack(1, S())).not.toEqual(generateNBack(2, S()));
  });

  it("maps elapsed time to trials and ends", () => {
    expect(trialAt(0, 2500, 22)).toBe(0);
    expect(trialAt(2499, 2500, 22)).toBe(0);
    expect(trialAt(2500, 2500, 22)).toBe(1);
    expect(trialAt(22 * 2500, 2500, 22)).toBeNull();
  });

  it("accepts one response per trial", () => {
    let r = respond({}, 3, 400);
    r = respond(r, 3, 900);
    expect(r).toEqual({ 3: 400 });
  });

  it("validates settings", () => {
    expect(validateNBack(DEFAULT_NBACK)).toEqual([]);
    expect(validateNBack(S({ n: 0, trials: 5, trialMs: 100, targetRate: 0.9 }))).toHaveLength(4);
  });
});

describe("N-back scoring", () => {
  // n = 1: positions 0 0 1 1 2 → targets at t = 1 and t = 3.
  const pos = [0, 0, 1, 1, 2];

  it("counts hits, misses, false alarms and correct rejections", () => {
    const s = scoreNBack(pos, 1, { 1: 500, 2: 700 });
    expect(s).toMatchObject({ hits: 1, misses: 1, falseAlarms: 1, correctRejections: 1, accuracy: 0.5, hitRate: 0.5, falseAlarmRate: 0.5, meanHitRtMs: 500 });
    // Equal hit and false-alarm rates: no sensitivity.
    expect(s.dPrime).toBeCloseTo(0, 12);
  });

  it("gives finite d′ for perfect play and suggests a harder level", () => {
    const s = scoreNBack(pos, 1, { 1: 400, 3: 450 });
    expect(s.accuracy).toBe(1);
    // Log-linear: hit 2.5/3, FA 0.5/3.
    expect(s.dPrime).toBeCloseTo(probit(2.5 / 3) - probit(0.5 / 3), 12);
    expect(s.nextN).toBe(2);
  });

  it("counts presses before any target is possible as false alarms and suggests easier", () => {
    const p = [0, 1, 2, 3, 4, 5]; // n = 2, no targets
    const s = scoreNBack(p, 2, { 0: 100, 1: 100, 2: 100 });
    expect(s.falseAlarms).toBe(3);
    // Accuracy covers scorable trials (t ≥ n): 3 of 4 correct → stay at n = 2.
    expect(s.accuracy).toBe(0.75);
    expect(s.nextN).toBe(2);
    // Half wrong → step down.
    expect(scoreNBack(p, 2, { 2: 100, 3: 100 }).nextN).toBe(1);
  });

  it("probit matches known quantiles", () => {
    expect(probit(0.5)).toBeCloseTo(0, 9);
    expect(probit(0.975)).toBeCloseTo(1.959964, 5);
    expect(probit(0.01)).toBeCloseTo(-2.326348, 5);
    expect(() => probit(0)).toThrow(RangeError);
  });
});

describe("Stroop", () => {
  it("generates the planned share of matching trials, seeded, with clashing inks never equal to the word", () => {
    const t = generateStroop(5, { trials: 40, congruentRate: 0.5 });
    expect(t).toEqual(generateStroop(5, { trials: 40, congruentRate: 0.5 }));
    expect(t.filter((x) => x.congruent)).toHaveLength(20);
    for (const x of t) expect(x.congruent ? x.ink === x.word : x.ink !== x.word).toBe(true);
    expect(validateStroop(DEFAULT_STROOP)).toEqual([]);
    expect(validateStroop({ trials: 3, congruentRate: 1 })).toHaveLength(2);
  });

  it("scores accuracy, per-condition RT and interference from correct answers only", () => {
    const trials = [
      { word: "red", ink: "red", congruent: true },
      { word: "red", ink: "blue", congruent: false },
      { word: "purple", ink: "purple", congruent: true },
      { word: "blue", ink: "yellow", congruent: false },
    ] as const;
    const s = scoreStroop(trials, [
      { answer: "red", rtMs: 500 },
      { answer: "blue", rtMs: 700 },
      { answer: "purple", rtMs: 600 },
      { answer: "blue", rtMs: 300 }, // wrong (ink was yellow): excluded from RT
    ]);
    expect(s.accuracy).toBe(0.75);
    expect(s.congruentAccuracy).toBe(1);
    expect(s.incongruentAccuracy).toBe(0.5);
    expect(s.congruentRtMs).toBe(550);
    expect(s.incongruentRtMs).toBe(700);
    expect(s.interferenceMs).toBe(150);
    expect(s.rtSdMs).toBeCloseTo(100, 9);
  });

  it("has four distinct inks with distinct keys", () => {
    expect(new Set(INKS.map((i) => i.key)).size).toBe(4);
    expect(new Set(INKS.map((i) => i.hex)).size).toBe(4);
  });
});
