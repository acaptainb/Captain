/**
 * Daily Mix (IDEA C-03): a ~25-minute session mixing short blocks from
 * different environments, so starting needs no decision. Interleaving
 * different kinds of practice is one of the better-supported study effects.
 *
 * Pure: the plan is a function of (seed, available activities, due count).
 * Every block can be skipped without penalty.
 */
import { mulberry32 } from "../random";

export interface MixActivity {
  /** Route target: a module id, or "recall" for the review queue. */
  target: string;
  label: string;
  minutes: number;
}

export interface DailyMix {
  seed: number;
  blocks: MixActivity[];
  totalMinutes: number;
}

/** Candidate blocks; only those whose module exists are used. */
export const MIX_CANDIDATES: readonly MixActivity[] = [
  { target: "math-gym", label: "One 2-minute Zetamac round", minutes: 3 },
  { target: "math-gym", label: "One hex/bitwise or quant probability round", minutes: 3 },
  { target: "programming-academy", label: "Solve one Open-R1 Codeforces problem", minutes: 10 },
  { target: "putnam-academy", label: "Ten minutes on one proof", minutes: 10 },
  { target: "reader", label: "Read one section", minutes: 8 },
  { target: "cognitive-training", label: "One N-back or Stroop game", minutes: 4 },
  { target: "chess-strategy", label: "Solve one tactical puzzle or study", minutes: 5 },
  { target: "systems-lab", label: "Step one assembly or cache trace", minutes: 5 },
  { target: "quantum-studio", label: "Build or trace one quantum circuit", minutes: 5 },
  { target: "physics-lab", label: "Run an RLC AC/step experiment", minutes: 6 },
];

export function buildDailyMix(seed: number, availableTargets: ReadonlySet<string>, recallDue: number, budgetMin = 25): DailyMix {
  const rng = mulberry32(seed);
  const blocks: MixActivity[] = [];
  let used = 0;
  // Reviews first when anything is due: short, and they protect what was already learned.
  if (recallDue > 0) {
    const minutes = Math.min(8, Math.max(2, Math.ceil(recallDue / 6)));
    blocks.push({ target: "recall", label: `Review ${Math.min(recallDue, 50)} due ${recallDue === 1 ? "card" : "cards"}`, minutes });
    used += minutes;
  }
  // Shuffle candidates deterministically, then take one per environment until the budget is used.
  const pool = MIX_CANDIDATES.filter((c) => availableTargets.has(c.target));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  const usedTargets = new Set<string>();
  for (const c of pool) {
    if (usedTargets.has(c.target) || used + c.minutes > budgetMin) continue;
    blocks.push(c);
    usedTargets.add(c.target);
    used += c.minutes;
  }
  return { seed, blocks, totalMinutes: used };
}

/** Today's seed: the same mix all day, a new one tomorrow. */
export function seedForDay(dayKey: string): number {
  let h = 2166136261;
  for (const ch of dayKey) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
