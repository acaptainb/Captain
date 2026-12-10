import { describe, expect, it } from "vitest";
import { buildDailyMix, MIX_CANDIDATES, seedForDay } from "./daily-mix";

const ALL = new Set(MIX_CANDIDATES.map((c) => c.target));

describe("daily mix", () => {
  it("is deterministic for a seed and stays within the time budget", () => {
    const a = buildDailyMix(7, ALL, 0);
    expect(buildDailyMix(7, ALL, 0)).toEqual(a);
    expect(a.totalMinutes).toBeLessThanOrEqual(25);
    expect(a.blocks.length).toBeGreaterThanOrEqual(3);
  });

  it("interleaves: never two blocks from the same environment", () => {
    for (let seed = 0; seed < 50; seed++) {
      const targets = buildDailyMix(seed, ALL, 10).blocks.map((b) => b.target);
      expect(new Set(targets).size).toBe(targets.length);
    }
  });

  it("puts reviews first when cards are due, and only uses available environments", () => {
    const mix = buildDailyMix(1, new Set(["math-gym", "reader"]), 30);
    expect(mix.blocks[0]!.target).toBe("recall");
    expect(mix.blocks.every((b) => ["recall", "math-gym", "reader"].includes(b.target))).toBe(true);
    expect(buildDailyMix(1, ALL, 0).blocks.some((b) => b.target === "recall")).toBe(false);
  });

  it("gives one seed per day", () => {
    expect(seedForDay("2026-12-08")).toBe(seedForDay("2026-12-08"));
    expect(seedForDay("2026-12-08")).not.toBe(seedForDay("2026-12-09"));
  });
});
