/**
 * Hex, binary and bitwise drills for the Math Gym (IDEA from research doc §4).
 * Same rules as the arithmetic engine: problem i is a pure function of
 * (seed, settings, i); answers are checked exactly; no clock is read here.
 */
import { mulberry32 } from "../../shared/random";

export type BitsCategory = "hex-to-dec" | "dec-to-hex" | "bin-to-dec" | "dec-to-bin" | "and" | "or" | "xor" | "shift" | "twos" | "pow2";

export const BITS_CATEGORIES: readonly { id: BitsCategory; label: string; example: string }[] = [
  { id: "hex-to-dec", label: "Hex → decimal", example: "0x3F = 63" },
  { id: "dec-to-hex", label: "Decimal → hex", example: "200 = 0xC8" },
  { id: "bin-to-dec", label: "Binary → decimal", example: "0b1011 = 11" },
  { id: "dec-to-bin", label: "Decimal → binary", example: "13 = 0b1101" },
  { id: "and", label: "AND (&)", example: "0x3F & 0xA5 = 0x25" },
  { id: "or", label: "OR (|)", example: "0x30 | 0x05 = 0x35" },
  { id: "xor", label: "XOR (^)", example: "0xFF ^ 0x0F = 0xF0" },
  { id: "shift", label: "Shifts (<< >>)", example: "0x01 << 4 = 0x10" },
  { id: "twos", label: "Two's complement (8-bit)", example: "0xFF as int8 = -1" },
  { id: "pow2", label: "Powers of two", example: "2^10 = 1024" },
];

/** Which number format the answer must be typed in. */
export type AnswerFormat = "dec" | "hex" | "bin";

export interface BitsProblem {
  index: number;
  category: BitsCategory;
  text: string;
  answer: number;
  format: AnswerFormat;
  /** Canonical answer string, e.g. "0x25". */
  answerText: string;
}

export interface BitsSettings {
  categories: BitsCategory[];
  /** 4 or 8 bit operands (8 = one byte, values 0–255). */
  width: 4 | 8;
}

export const BITS_DEFAULTS: BitsSettings = { categories: ["hex-to-dec", "dec-to-hex", "and", "or", "xor"], width: 8 };

const hex = (n: number, width: number) => `0x${n.toString(16).toUpperCase().padStart(Math.ceil(width / 4), "0")}`;
const bin = (n: number, width: number) => `0b${n.toString(2).padStart(width, "0")}`;

export function formatAnswer(n: number, f: AnswerFormat, width: number): string {
  return f === "hex" ? hex(n, width) : f === "bin" ? bin(n, width) : String(n);
}

function rngFor(seed: number, index: number) {
  return mulberry32((seed ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0);
}

export function validateBits(s: BitsSettings): string[] {
  const errs: string[] = [];
  if (s.categories.length === 0) errs.push("Select at least one category");
  for (const c of s.categories) if (!BITS_CATEGORIES.some((x) => x.id === c)) errs.push(`Unknown category "${c}"`);
  if (s.width !== 4 && s.width !== 8) errs.push("Width must be 4 or 8 bits");
  return errs;
}

export function bitsProblemAt(seed: number, s: BitsSettings, index: number): BitsProblem {
  const rng = rngFor(seed, index);
  const w = s.width;
  const max = (1 << w) - 1;
  const r = () => Math.floor(rng() * (max + 1));
  const category = s.categories[Math.floor(rng() * s.categories.length)]!;
  const make = (text: string, answer: number, format: AnswerFormat): BitsProblem => ({
    index,
    category,
    text,
    answer,
    format,
    answerText: formatAnswer(answer, format, category === "pow2" ? 0 : w),
  });
  switch (category) {
    case "hex-to-dec": {
      const n = r();
      return make(`${hex(n, w)} in decimal`, n, "dec");
    }
    case "dec-to-hex": {
      const n = r();
      return make(`${n} in hex`, n, "hex");
    }
    case "bin-to-dec": {
      const n = r();
      return make(`${bin(n, w)} in decimal`, n, "dec");
    }
    case "dec-to-bin": {
      const n = r();
      return make(`${n} in binary`, n, "bin");
    }
    case "and":
    case "or":
    case "xor": {
      const a = r();
      const b = r();
      const v = category === "and" ? a & b : category === "or" ? a | b : a ^ b;
      const sym = category === "and" ? "&" : category === "or" ? "|" : "^";
      return make(`${hex(a, w)} ${sym} ${hex(b, w)}`, v, "hex");
    }
    case "shift": {
      const left = rng() < 0.5;
      const k = 1 + Math.floor(rng() * (w - 1));
      const a = r();
      const v = left ? (a << k) & max : a >>> k;
      return make(`${hex(a, w)} ${left ? "<<" : ">>"} ${k}  (${w}-bit)`, v, "hex");
    }
    case "twos": {
      const n = r();
      const signed = n & (1 << (w - 1)) ? n - (1 << w) : n;
      return make(`${hex(n, w)} as signed int${w}`, signed, "dec");
    }
    case "pow2": {
      const k = Math.floor(rng() * 17);
      return make(`2^${k}`, 2 ** k, "dec");
    }
  }
}

/**
 * Parses what the user typed. Accepts decimal ("37", "-1"), hex ("0x25", "25h",
 * or bare hex digits when the answer format is hex) and binary ("0b100101", or
 * bare 0/1 digits when the format is binary). Case and spaces/underscores are ignored.
 */
export function parseBitsAnswer(raw: string, format: AnswerFormat): number | null {
  const t = raw.trim().toLowerCase().replace(/[\s_]/g, "");
  if (t === "" || t === "-") return null;
  let m: RegExpExecArray | null;
  if ((m = /^0x([0-9a-f]{1,8})$/.exec(t)) || (m = /^([0-9a-f]{1,8})h$/.exec(t))) return parseInt(m[1]!, 16);
  if ((m = /^0b([01]{1,32})$/.exec(t))) return parseInt(m[1]!, 2);
  if (format === "hex" && /^[0-9a-f]{1,8}$/.test(t)) return parseInt(t, 16);
  if (format === "bin" && /^[01]{1,32}$/.test(t)) return parseInt(t, 2);
  if (/^-?\d{1,10}$/.test(t)) return Number(t);
  return null;
}

/** Short explanation shown after a miss, so the review card teaches the method. */
export function explain(p: BitsProblem, width: number): string {
  switch (p.category) {
    case "hex-to-dec":
    case "dec-to-hex":
      return `Each hex digit is 4 bits: ${formatAnswer(p.answer, "hex", width)} = ${formatAnswer(p.answer, "bin", width)} = ${p.answer}.`;
    case "bin-to-dec":
    case "dec-to-bin":
      return `Add the place values of the 1 bits: ${formatAnswer(p.answer, "bin", width)} = ${p.answer}.`;
    case "and":
      return "AND keeps a bit only where both inputs have a 1. Work one hex digit (4 bits) at a time.";
    case "or":
      return "OR sets a bit where either input has a 1. Work one hex digit (4 bits) at a time.";
    case "xor":
      return "XOR sets a bit where the inputs differ. x ^ x = 0 and x ^ 0 = x.";
    case "shift":
      return "x << k multiplies by 2^k (bits pushed off the top are lost); x >> k divides by 2^k, rounding down.";
    case "twos":
      return `If the top bit is set, subtract 2^${width}: values ≥ ${1 << (width - 1)} become negative.`;
    case "pow2":
      return "Anchor points: 2^8 = 256, 2^10 = 1024, 2^16 = 65536.";
  }
}
