import { describe, expect, it } from "vitest";
import { DEFAULT_RLC, type RlcParams, characteristics, checkNumber, exactAt, frequencyResponse, questionsFor, simulate, substepsPerStep, suggestedDuration, validateRlc, waveSuperposition } from "./rlc";
import { formatEng, parseEng } from "./units";

const P = (over: Partial<RlcParams> = {}): RlcParams => ({ ...DEFAULT_RLC, ...over });
// R that makes ζ = 1 exactly for the default L and C.
const R_CRIT = 2 * Math.sqrt(DEFAULT_RLC.L / DEFAULT_RLC.C);

describe("characteristics", () => {
  it("computes α, ω0, f0, ζ, Q for the default circuit (underdamped)", () => {
    const c = characteristics(DEFAULT_RLC);
    expect(c.alpha).toBeCloseTo(500, 9);
    expect(c.omega0).toBeCloseTo(1 / Math.sqrt(1e-7), 6);
    expect(c.f0).toBeCloseTo(503.29, 2);
    expect(c.zeta).toBeCloseTo(0.1581, 4);
    expect(c.Q).toBeCloseTo(3.162, 3);
    expect(c.regime).toBe("underdamped");
    expect(c.omegaD).toBeCloseTo(Math.sqrt(1e7 - 500 ** 2), 6);
  });

  it("classifies critical and overdamped circuits", () => {
    expect(characteristics(P({ R: R_CRIT })).regime).toBe("critically damped");
    expect(characteristics(P({ R: 1000 })).regime).toBe("overdamped");
    expect(characteristics(P({ R: 0 })).Q).toBe(Infinity);
  });
});

describe("exact solution", () => {
  for (const [name, over] of [
    ["underdamped", { V0: 1, I0: 0.02 }],
    ["critically damped", { R: R_CRIT, V0: -2, I0: 0.01 }],
    ["overdamped", { R: 1000, V0: 3, I0: -0.005 }],
  ] as const) {
    it(`meets initial conditions and the circuit equations (${name})`, () => {
      const p = P(over);
      expect(exactAt(p, 0).v).toBeCloseTo(p.V0, 12);
      expect(exactAt(p, 0).i).toBeCloseTo(p.I0, 12);
      // Residuals of L di/dt + R i + v = Vs and C dv/dt = i by central differences.
      for (const t of [1e-4, 7e-4, 3e-3]) {
        const h = 1e-8;
        const a = exactAt(p, t - h);
        const b = exactAt(p, t + h);
        const m = exactAt(p, t);
        const didt = (b.i - a.i) / (2 * h);
        const dvdt = (b.v - a.v) / (2 * h);
        expect(Math.abs(p.L * didt + p.R * m.i + m.v - p.Vs)).toBeLessThan(1e-4);
        expect(Math.abs(p.C * dvdt - m.i)).toBeLessThan(1e-8);
      }
    });
  }
});

describe("RK4 simulation", () => {
  it("agrees with the exact solution in every regime", () => {
    for (const over of [{}, { R: R_CRIT }, { R: 1000, duration: 0.05 }]) {
      const s = simulate(P(over));
      expect(s.t).toHaveLength(DEFAULT_RLC.steps + 1);
      expect(s.maxErrorV).toBeLessThan(1e-6);
      expect(s.maxErrorI).toBeLessThan(1e-8);
    }
  });

  it("settles to the source voltage, substepping a stiff overdamped circuit instead of blowing up", () => {
    // R = 1 kΩ: fast mode ≈ 1e5 /s. A single RK4 step of 100 µs would be unstable (|λ|·dt ≈ 10).
    const p = P({ R: 1000, duration: 0.2 });
    expect(substepsPerStep(p)).toBe(100);
    const s = simulate(p);
    expect(s.v.every(Number.isFinite)).toBe(true);
    expect(s.v.at(-1)).toBeCloseTo(DEFAULT_RLC.Vs, 6);
    expect(s.maxErrorV).toBeLessThan(1e-6);
  });

  it("refuses runs that would need too many substeps", () => {
    expect(() => simulate(P({ R: 1e6, L: 1e-9, duration: 1000, steps: 20_000 }))).toThrow(/changes too fast/);
  });

  it("conserves energy with R = 0 and no source", () => {
    const s = simulate(P({ R: 0, Vs: 0, V0: 5, duration: 5e-3 }));
    expect(s.energyEnd).toBeCloseTo(s.energyStart, 9);
    expect(s.energyStart).toBeCloseTo(0.5 * 10e-6 * 25, 12);
  });

  it("is deterministic and validates its inputs", () => {
    expect(simulate(P())).toEqual(simulate(P()));
    expect(validateRlc(P())).toEqual([]);
    expect(validateRlc(P({ L: 0, C: -1, steps: 50, duration: 0 }))).toHaveLength(4);
    expect(() => simulate(P({ R: -1 }))).toThrow(/R must be/);
  });

  it("suggests a duration that shows the transient", () => {
    const under = suggestedDuration(DEFAULT_RLC);
    expect(under).toBeCloseTo(6 / 500, 9);
    expect(suggestedDuration(P({ R: 0 }))).toBeCloseTo((10 * 2 * Math.PI) / characteristics(DEFAULT_RLC).omega0, 9);
    expect(suggestedDuration(P({ R: 1000 }))).toBeGreaterThan(0);
  });
});

describe("questions", () => {
  it("derives answers from the parameters and checks numbers within tolerance", () => {
    const qs = questionsFor(DEFAULT_RLC);
    expect(qs[0]).toMatchObject({ kind: "choice", answer: "underdamped" });
    const f0 = qs[1]!;
    const final = qs[2]!;
    if (f0.kind !== "number" || final.kind !== "number") throw new Error("expected numeric questions");
    expect(checkNumber(f0, 500)).toBe(true);
    expect(checkNumber(f0, 480)).toBe(false);
    expect(checkNumber(final, 5)).toBe(true);
    expect(checkNumber({ answer: 0, tolerance: 0.01 }, 0)).toBe(true);
    expect(checkNumber({ answer: 5, tolerance: 0.01 }, NaN)).toBe(false);
  });
});

describe("engineering units", () => {
  it("parses SI prefixes and optional units", () => {
    expect(parseEng("10m")).toBeCloseTo(0.01, 15);
    expect(parseEng("4.7µF", "F")).toBeCloseTo(4.7e-6, 15);
    expect(parseEng("4.7uF", "F")).toBeCloseTo(4.7e-6, 15);
    expect(parseEng("2.2k")).toBe(2200);
    expect(parseEng("10 mH", "H")).toBeCloseTo(0.01, 15);
    expect(parseEng("100 ohm", "Ω")).toBe(100);
    expect(parseEng("1e-6")).toBe(1e-6);
    expect(parseEng("-5")).toBe(-5);
    expect(parseEng("abc")).toBeNull();
    expect(parseEng("")).toBeNull();
  });

  it("formats with prefixes", () => {
    expect(formatEng(0.0047, "F")).toBe("4.7 mF");
    expect(formatEng(10e-6, "F")).toBe("10 µF");
    expect(formatEng(2200, "Ω")).toBe("2.2 kΩ");
    expect(formatEng(0, "V")).toBe("0 V");
    expect(formatEng(-0.0123, "A")).toBe("-12.3 mA");
  });
});

describe("AC frequency sweep and wave superposition", () => {
  it("finds resonance peak near Q and exact 180-deg wave cancellation", () => {
    const ac = frequencyResponse(DEFAULT_RLC);
    expect(ac.frequencies).toHaveLength(121);
    expect(ac.peakVc).toBeGreaterThanOrEqual(3);
    expect(ac.bandwidthHz).toBeCloseTo(ac.f0 / characteristics(DEFAULT_RLC).Q, 6);

    const cancel = waveSuperposition(1, 2, 1, 2, 180);
    expect(cancel.sum.every((v) => Math.abs(v) < 1e-12)).toBe(true);
  });
});
