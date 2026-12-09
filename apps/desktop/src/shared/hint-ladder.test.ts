import { describe, expect, it } from "vitest";
import { EMPTY_LADDER, HintRevealError, type HintPolicy, type LadderState, checkReveal, nextLevel, provenanceLabel, reveal } from "./hint-ladder";

const WALL = new Date("2026-12-08T12:00:00Z");
const free: HintPolicy = { noSpoiler: false, cooldownMs: 0 };
const c = (text: string) => ({ text, provenance: { kind: "generic" as const } });

function revealN(n: number, policy: HintPolicy = free): LadderState {
  let s = EMPTY_LADDER;
  for (let i = 0; i < n; i++) s = reveal(s, policy, c(`h${i + 1}`), i * 1_000_000, WALL, { confirmSpoiler: true });
  return s;
}

describe("hint ladder", () => {
  it("reveals levels strictly in order 1..6 then is exhausted", () => {
    const s = revealN(6);
    expect(s.revealed.map((h) => h.level)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(nextLevel(s)).toBeNull();
    expect(checkReveal(s, free, 1e12)).toEqual({ ok: false, reason: "exhausted" });
    expect(() => reveal(s, free, c("x"), 1e12, WALL)).toThrow(HintRevealError);
  });

  it("enforces the cooldown between reveals, but not before the first", () => {
    const policy: HintPolicy = { noSpoiler: true, cooldownMs: 60_000 };
    expect(checkReveal(EMPTY_LADDER, policy, 0).ok).toBe(true);
    const s = reveal(EMPTY_LADDER, policy, c("a"), 1000, WALL);
    expect(checkReveal(s, policy, 31_000)).toEqual({ ok: false, reason: "cooldown", waitMs: 30_000, level: 2 });
    expect(checkReveal(s, policy, 61_000)).toEqual({ ok: true, level: 2 });
  });

  it("locks the full solution in no-spoiler mode unless confirmed", () => {
    const policy: HintPolicy = { noSpoiler: true, cooldownMs: 0 };
    const s = revealN(5, policy);
    expect(checkReveal(s, policy, 0)).toEqual({ ok: false, reason: "spoiler-locked", level: 6 });
    expect(() => reveal(s, policy, c("sol"), 0, WALL)).toThrow(HintRevealError);
    expect(reveal(s, policy, c("sol"), 0, WALL, { confirmSpoiler: true }).revealed).toHaveLength(6);
    expect(checkReveal(s, free, 0).ok).toBe(true);
  });

  it("records an honest placeholder when the source has nothing", () => {
    const s = reveal(EMPTY_LADDER, free, null, 0, WALL);
    expect(s.revealed[0]).toMatchObject({ level: 1, provenance: { kind: "generic" } });
    expect(s.revealed[0]!.text).toMatch(/No hint is available/);
    expect(s.revealed[0]!.revealedAt).toBe("2026-12-08T12:00:00.000Z");
  });

  it("labels provenance so generic and exploratory text never looks source-backed", () => {
    expect(provenanceLabel({ kind: "generic" })).toMatch(/not specific/);
    expect(provenanceLabel({ kind: "exploratory", generator: "llm" })).toMatch(/Exploratory/);
    expect(provenanceLabel({ kind: "editorial-link", url: "https://x" })).toMatch(/not read or verified/);
    expect(provenanceLabel({ kind: "editorial", sourceId: "cf-1700", passageRef: "§2" })).toBe("Grounded in editorial cf-1700, §2");
  });
});
