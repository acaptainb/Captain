import { describe, expect, it } from "vitest";
import { BITS_CATEGORIES, bitsProblemAt, explain, formatAnswer, parseBitsAnswer, validateBits, type BitsCategory } from "./bits";

const ALL = BITS_CATEGORIES.map((c) => c.id);

describe("bits drill engine", () => {
  it("is deterministic per (seed, settings, index)", () => {
    const s = { categories: ALL, width: 8 as const };
    expect(bitsProblemAt(42, s, 7)).toEqual(bitsProblemAt(42, s, 7));
    expect(bitsProblemAt(42, s, 7)).not.toEqual(bitsProblemAt(43, s, 7));
  });

  it("computes correct answers for every category (checked independently)", () => {
    for (const width of [4, 8] as const) {
      for (const cat of ALL) {
        for (let i = 0; i < 200; i++) {
          const p = bitsProblemAt(1234, { categories: [cat], width }, i);
          expect(p.category).toBe(cat);
          const nums = [...p.text.matchAll(/0x([0-9A-F]+)|0b([01]+)|\b(\d+)\b/g)].map((m) => (m[1] ? parseInt(m[1], 16) : m[2] ? parseInt(m[2], 2) : Number(m[3])));
          const max = (1 << width) - 1;
          const expected: Record<BitsCategory, () => number> = {
            "hex-to-dec": () => nums[0]!,
            "dec-to-hex": () => nums[0]!,
            "bin-to-dec": () => nums[0]!,
            "dec-to-bin": () => nums[0]!,
            and: () => nums[0]! & nums[1]!,
            or: () => nums[0]! | nums[1]!,
            xor: () => nums[0]! ^ nums[1]!,
            shift: () => (p.text.includes("<<") ? (nums[0]! * 2 ** nums[1]!) % (max + 1) : Math.floor(nums[0]! / 2 ** nums[1]!)),
            twos: () => (nums[0]! >= 2 ** (width - 1) ? nums[0]! - 2 ** width : nums[0]!),
            pow2: () => 2 ** nums[1]!,
          };
          expect(p.answer, p.text).toBe(expected[cat]());
          expect(parseBitsAnswer(p.answerText, p.format)).toBe(p.answer);
          expect(explain(p, width).length).toBeGreaterThan(10);
        }
      }
    }
  });

  it("parses answers in every accepted notation", () => {
    expect(parseBitsAnswer("0x25", "hex")).toBe(37);
    expect(parseBitsAnswer("25h", "dec")).toBe(37);
    expect(parseBitsAnswer("25", "hex")).toBe(37);
    expect(parseBitsAnswer("25", "dec")).toBe(25);
    expect(parseBitsAnswer("0b1010_0101", "dec")).toBe(165);
    expect(parseBitsAnswer("1010 0101", "bin")).toBe(165);
    expect(parseBitsAnswer("-1", "dec")).toBe(-1);
    expect(parseBitsAnswer("", "dec")).toBeNull();
    expect(parseBitsAnswer("0xZZ", "hex")).toBeNull();
  });

  it("formats answers with width padding", () => {
    expect(formatAnswer(5, "hex", 8)).toBe("0x05");
    expect(formatAnswer(5, "bin", 8)).toBe("0b00000101");
    expect(formatAnswer(5, "bin", 4)).toBe("0b0101");
  });

  it("validates settings", () => {
    expect(validateBits({ categories: ["and"], width: 8 })).toEqual([]);
    expect(validateBits({ categories: [], width: 8 })).toHaveLength(1);
  });
});
