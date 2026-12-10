/**
 * Deterministic offline Probability & Quant interview drills for Math Gym.
 * Categories: Expected Value, Bayes / Conditional, Combinatorics, Kelly & Variance.
 * Pure functions (seed & time supplied by caller, D-019).
 */
import { mulberry32 } from "../../shared/random";

export type QuantCategory = "ev" | "bayes" | "combinatorics" | "kelly";

export interface QuantDrillProblem {
  id: string;
  category: QuantCategory;
  prompt: string;
  /** Exact simplified answer or numeric decimal. */
  answerText: string;
  numericValue: number;
  explanation: string;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function frac(num: number, den: number): { text: string; val: number } {
  const g = gcd(num, den);
  const n = num / g;
  const d = den / g;
  return { text: d === 1 ? String(n) : `${n}/${d}`, val: n / d };
}

function nCk(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= Math.min(k, n - k); i++) {
    r = (r * (n - i + 1)) / i;
  }
  return Math.round(r);
}

/** Parses integer, decimal, percentage (e.g. 25%), or p/q fraction (e.g. 3/8). */
export function parseQuantAnswer(raw: string): number | null {
  const s = raw.trim().replace(/\s+/g, "");
  if (!s) return null;
  if (s.endsWith("%")) {
    const v = Number(s.slice(0, -1));
    return Number.isFinite(v) ? v / 100 : null;
  }
  const f = /^(-?\d+)\/(\d+)$/.exec(s);
  if (f) {
    const den = Number(f[2]);
    return den !== 0 ? Number(f[1]) / den : null;
  }
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

export function isQuantAnswerCorrect(raw: string, expected: number): boolean {
  const parsed = parseQuantAnswer(raw);
  if (parsed === null) return false;
  return Math.abs(parsed - expected) <= Math.max(1e-3, Math.abs(expected) * 1e-3);
}

export function quantProblemAt(seed: number, index: number, categories: readonly QuantCategory[]): QuantDrillProblem {
  const rng = mulberry32((seed ^ Math.imul(index + 1, 2654435761)) >>> 0);
  const pick = categories.length ? categories : (["ev", "bayes", "combinatorics", "kelly"] as const);
  const category = pick[Math.floor(rng() * pick.length)]!;
  const ri = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));

  if (category === "ev") {
    const variant = ri(0, 2);
    if (variant === 0) {
      const k = ri(2, 6);
      const ans = frac(7 * k, 2);
      return {
        id: `ev:dice-sum:${k}`,
        category,
        prompt: `What is the expected sum of ${k} fair 6-sided dice?`,
        answerText: ans.text,
        numericValue: ans.val,
        explanation: `By linearity of expectation, E[sum] = ${k} × 3.5 = ${ans.text}.`,
      };
    }
    if (variant === 1) {
      const pNum = ri(1, 5);
      const den = 6;
      const f = frac(den, pNum);
      return {
        id: `ev:geom:${pNum}/${den}`,
        category,
        prompt: `You roll a fair 6-sided die repeatedly until rolling ≤ ${pNum}. What is the expected number of rolls?`,
        answerText: f.text,
        numericValue: f.val,
        explanation: `Geometric distribution with p = ${pNum}/6 has mean 1/p = 6/${pNum} = ${f.text}.`,
      };
    }
    const n = ri(4, 12);
    return {
      id: `ev:fixed-pts:${n}`,
      category,
      prompt: `If ${n} labeled letters are placed randomly into ${n} matching envelopes, what is the expected number of letters in their own envelope?`,
      answerText: "1",
      numericValue: 1,
      explanation: `Each of the ${n} indicator variables has probability 1/${n}, so E[matches] = ${n} × (1/${n}) = 1.`,
    };
  }

  if (category === "bayes") {
    const variant = ri(0, 1);
    if (variant === 0) {
      const r1 = ri(2, 4);
      const b1 = ri(2, 4);
      const f = frac(r1, r1 + b1);
      return {
        id: `bayes:two-draws:${r1}:${b1}`,
        category,
        prompt: `An urn has ${r1} red and ${b1} blue balls. You draw two without replacement. What is P(2nd is red | 1st is blue)? (Wait: enter P as a fraction like a/b)`,
        answerText: frac(r1, r1 + b1 - 1).text,
        numericValue: frac(r1, r1 + b1 - 1).val,
        explanation: `After removing 1 blue ball, ${r1} red and ${r1 + b1 - 1} total remain, so P = ${r1}/${r1 + b1 - 1} (${frac(r1, r1 + b1 - 1).text}, unlike unconditional ${f.text}).`,
      };
    }
    // Fair vs two-headed coin posterior given k heads.
    const k = ri(2, 4);
    const num = 1 << k;
    const den = num + 1;
    const ans = frac(num, den);
    return {
      id: `bayes:two-headed:${k}`,
      category,
      prompt: `Bag has 1 fair coin and 1 two-headed coin. You pick one at random and flip ${k} Heads in a row. Probability it's the two-headed coin? (fraction a/b)`,
      answerText: ans.text,
      numericValue: ans.val,
      explanation: `Bayes: P(2H | ${k}H) = 1 / (1 + (1/2)^${k}) = ${num}/${den}.`,
    };
  }

  if (category === "combinatorics") {
    const n = ri(5, 9);
    const k = ri(2, 3);
    const val = nCk(n, k);
    return {
      id: `comb:choose:${n}:${k}`,
      category,
      prompt: `How many ways can you choose ${k} unordered items from ${n} distinct items?`,
      answerText: String(val),
      numericValue: val,
      explanation: `C(${n}, ${k}) = ${val}.`,
    };
  }

  // kelly / variance
  const variant = ri(0, 1);
  if (variant === 0) {
    // Even-money bet (1:1 odds), win probability p in {0.55, 0.60, 0.65, 0.70, 0.75}
    const pPct = [55, 60, 65, 70, 75][ri(0, 4)]!;
    const ans = frac(2 * pPct - 100, 100);
    return {
      id: `kelly:even:${pPct}`,
      category,
      prompt: `You have a 1:1 even-money bet that wins ${pPct}% of the time. Optimal full-Kelly bet fraction f*? (decimal or fraction)`,
      answerText: ans.val.toFixed(2),
      numericValue: ans.val,
      explanation: `For 1:1 odds (b = 1), f* = p − q = ${pPct}% − ${100 - pPct}% = ${ans.val.toFixed(2)}.`,
    };
  }
  const a = ri(2, 5);
  const v = ri(2, 6);
  const ans = a * a * v;
  return {
    id: `var:scale:${a}:${v}`,
    category,
    prompt: `If Var(X) = ${v}, what is Var(${a}X + 7)?`,
    answerText: String(ans),
    numericValue: ans,
    explanation: `Shifting by +7 adds 0 to variance; scaling by ${a} multiplies variance by ${a}² = ${a * a}. Answer: ${a * a} × ${v} = ${ans}.`,
  };
}
