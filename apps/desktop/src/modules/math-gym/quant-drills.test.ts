import { describe, expect, it } from "vitest";
import { isQuantAnswerCorrect, parseQuantAnswer, quantProblemAt } from "./quant-drills";

describe("Math Gym probability & quant drills", () => {
  it("parses fractions, percentages, decimals, and rejects invalid inputs", () => {
    expect(parseQuantAnswer("3/8")).toBeCloseTo(0.375, 6);
    expect(parseQuantAnswer("25%")).toBeCloseTo(0.25, 6);
    expect(parseQuantAnswer("10.5")).toBeCloseTo(10.5, 6);
    expect(parseQuantAnswer("1/0")).toBeNull();
    expect(parseQuantAnswer("abc")).toBeNull();
  });

  it("generates deterministic solvable problems across all 4 categories", () => {
    for (const cat of ["ev", "bayes", "combinatorics", "kelly"] as const) {
      const a = quantProblemAt(12345, 0, [cat]);
      const b = quantProblemAt(12345, 0, [cat]);
      expect(a).toEqual(b);
      expect(isQuantAnswerCorrect(a.answerText, a.numericValue)).toBe(true);
    }
  });
});
